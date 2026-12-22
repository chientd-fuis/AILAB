import "server-only";
import { and, eq, lt, ne } from "drizzle-orm";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { db, schema } from "../db";
import type { Session, User } from "../db/schema";
import { randomToken, sha256 } from "../crypto";
import { clientInfo, HttpError } from "../http";
import { audit } from "../audit";
import { esc, notify } from "../telegram";

const PROD = process.env.NODE_ENV === "production";
export const SESSION_COOKIE = PROD ? "__Host-ailab_s" : "ailab_s";
const ABSOLUTE_MS = 30 * 24 * 3600 * 1000;
const IDLE_MS = { owner: 12 * 3600 * 1000, member: 7 * 24 * 3600 * 1000 };
const STEP_UP_MS = 10 * 60 * 1000;

export type Auth = { session: Session; user: User };

/** Tạo phiên mới và đặt cookie. mfa=false nghĩa là còn chờ nhập mã 2FA. */
export async function createSession(user: User, mfa: boolean) {
  const token = randomToken(32);
  const { ip, userAgent } = await clientInfo();
  const deviceHash = sha256(userAgent).slice(0, 32);
  const now = new Date();
  await db.insert(schema.sessions).values({
    id: sha256(token),
    userId: user.id,
    mfa,
    stepUpAt: mfa ? now : null,
    expiresAt: new Date(now.getTime() + ABSOLUTE_MS),
    ip,
    userAgent: userAgent.slice(0, 400),
    deviceHash,
  });
  (await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: PROD,
    sameSite: "lax", // lax để callback OAuth (Google) vẫn mang cookie; chống CSRF bằng kiểm tra Origin
    path: "/",
    maxAge: ABSOLUTE_MS / 1000,
  });
  await warnIfNewDevice(user, deviceHash, ip, userAgent);
  return token;
}

async function warnIfNewDevice(user: User, deviceHash: string, ip: string, ua: string) {
  const key = `devices:${user.id}`;
  const [row] = await db.select().from(schema.settings).where(eq(schema.settings.key, key));
  const known = (row?.value as string[] | undefined) ?? [];
  if (known.includes(deviceHash)) return;
  await db
    .insert(schema.settings)
    .values({ key, value: [...known, deviceHash].slice(-30) })
    .onConflictDoUpdate({ target: schema.settings.key, set: { value: [...known, deviceHash].slice(-30), updatedAt: new Date() } });
  if (known.length > 0) {
    await notify(
      "owner",
      `🔐 <b>Đăng nhập từ thiết bị mới</b>\nTài khoản: ${esc(user.name)} (${esc(user.email)})\nIP: ${esc(ip)}\nTrình duyệt: ${esc(ua.slice(0, 120))}`
    );
    await audit(user.id, "auth.new_device", { ip });
  }
}

async function readToken() {
  return (await cookies()).get(SESSION_COOKIE)?.value ?? null;
}

/** Phiên hiện tại (kể cả phiên đang chờ 2FA). null nếu không hợp lệ. */
export const getAuth = cache(async (): Promise<Auth | null> => {
  const token = await readToken();
  if (!token) return null;
  const id = sha256(token);
  const [row] = await db
    .select({ session: schema.sessions, user: schema.users })
    .from(schema.sessions)
    .innerJoin(schema.users, eq(schema.sessions.userId, schema.users.id))
    .where(eq(schema.sessions.id, id));
  if (!row) return null;
  const now = Date.now();
  const idle = IDLE_MS[row.user.role] ?? IDLE_MS.member;
  if (row.session.expiresAt.getTime() < now || row.session.lastSeenAt.getTime() + idle < now || row.user.status !== "active") {
    await db.delete(schema.sessions).where(eq(schema.sessions.id, id));
    return null;
  }
  if (now - row.session.lastSeenAt.getTime() > 5 * 60 * 1000) {
    await db.update(schema.sessions).set({ lastSeenAt: new Date() }).where(eq(schema.sessions.id, id));
  }
  return row;
});

/** Dùng trong API: bắt buộc đã đăng nhập đầy đủ (đã qua 2FA nếu cần). */
export async function requireAuth(opts: { owner?: boolean } = {}): Promise<Auth> {
  const a = await getAuth();
  if (!a) throw new HttpError(401, "Chưa đăng nhập", "unauthenticated");
  if (!a.session.mfa) throw new HttpError(401, "Cần nhập mã 2FA", "mfa_required");
  if (opts.owner && a.user.role !== "owner") throw new HttpError(403, "Chỉ chủ workspace được làm việc này");
  return a;
}

/** Thao tác nhạy cảm: phải nhập lại mã 2FA trong 10 phút gần nhất. */
export async function requireStepUp(opts: { owner?: boolean } = {}): Promise<Auth> {
  const a = await requireAuth(opts);
  if (!a.user.totpEnabled) return a; // thành viên chưa bật 2FA: không có gì để hỏi lại
  const t = a.session.stepUpAt?.getTime() ?? 0;
  if (Date.now() - t > STEP_UP_MS) throw new HttpError(403, "Nhập lại mã 2FA để tiếp tục", "step_up");
  return a;
}

/** Dùng trong trang (server component): chuyển hướng thay vì ném lỗi. */
export async function pageAuth(opts: { owner?: boolean } = {}): Promise<Auth> {
  const a = await getAuth();
  if (!a) redirect("/login");
  if (!a.session.mfa) redirect(a.user.totpEnabled ? "/login?step=2fa" : "/setup/2fa");
  if (opts.owner && a.user.role !== "owner") redirect("/creator");
  return a;
}

export async function markMfa(sessionId: string) {
  await db.update(schema.sessions).set({ mfa: true, stepUpAt: new Date() }).where(eq(schema.sessions.id, sessionId));
}

export async function destroyCurrentSession() {
  const token = await readToken();
  if (token) await db.delete(schema.sessions).where(eq(schema.sessions.id, sha256(token)));
  (await cookies()).delete(SESSION_COOKIE);
}

export async function revokeOtherSessions(userId: string, keepId?: string) {
  await db
    .delete(schema.sessions)
    .where(keepId ? and(eq(schema.sessions.userId, userId), ne(schema.sessions.id, keepId)) : eq(schema.sessions.userId, userId));
}

export async function purgeExpired() {
  await db.delete(schema.sessions).where(lt(schema.sessions.expiresAt, new Date()));
  await db.delete(schema.authChallenges).where(lt(schema.authChallenges.expiresAt, new Date()));
}
