import { and, eq, max } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import type { MemberPerms } from "@/lib/db/schema";
import { audit } from "@/lib/audit";
import { requireAuth, requireStepUp, revokeOtherSessions } from "@/lib/auth/session";
import { randomToken } from "@/lib/crypto";
import { hashPassword } from "@/lib/password";
import { body, HttpError, route } from "@/lib/http";

export const GET = route(async () => {
  await requireAuth({ owner: true });
  const users = await db
    .select({
      id: schema.users.id,
      name: schema.users.name,
      email: schema.users.email,
      role: schema.users.role,
      status: schema.users.status,
      perms: schema.users.perms,
      totpEnabled: schema.users.totpEnabled,
      createdAt: schema.users.createdAt,
    })
    .from(schema.users)
    .orderBy(schema.users.createdAt);
  const seen = await db
    .select({ userId: schema.sessions.userId, last: max(schema.sessions.lastSeenAt) })
    .from(schema.sessions)
    .groupBy(schema.sessions.userId);
  return {
    members: users.map((u) => ({
      ...u,
      lastSeenAt: seen.find((s) => s.userId === u.id)?.last ?? null,
    })),
  };
});

function cleanPerms(p: unknown): MemberPerms {
  const o = (p ?? {}) as Record<string, unknown>;
  const quota = Number(o.aiDailyQuota ?? 0);
  return {
    canSchedule: o.canSchedule === true,
    canUseAi: o.canUseAi === true,
    aiDailyQuota: Number.isFinite(quota) ? Math.max(0, Math.min(500, Math.round(quota))) : 0,
  };
}

export const PATCH = route(async (req) => {
  const { user: me } = await requireStepUp({ owner: true });
  const b = await body<{ id?: string; status?: string; perms?: unknown }>(req);
  if (!b.id) throw new HttpError(400, "Thiếu id");
  const [target] = await db.select().from(schema.users).where(eq(schema.users.id, b.id));
  if (!target) throw new HttpError(404, "Không tìm thấy thành viên");
  if (target.role === "owner") throw new HttpError(400, "Không sửa được tài khoản chủ ở đây");

  const patch: Partial<typeof schema.users.$inferInsert> = {};
  if (b.status === "active" || b.status === "locked") patch.status = b.status;
  if (b.perms !== undefined) patch.perms = cleanPerms(b.perms);
  if (!Object.keys(patch).length) throw new HttpError(400, "Không có gì để cập nhật");

  await db.update(schema.users).set(patch).where(and(eq(schema.users.id, target.id), eq(schema.users.role, "member")));
  if (patch.status === "locked") await revokeOtherSessions(target.id);
  await audit(me.id, "member.updated", { target: target.id, ...patch });
  return { ok: true };
});

// Thành viên quên mật khẩu: chủ cấp mật khẩu mới (chỉ trả về một lần), các phiên cũ bị đăng xuất.
export const POST = route(async (req) => {
  const { user: me } = await requireStepUp({ owner: true });
  const b = await body<{ action?: string; id?: string }>(req);
  if (b.action !== "reset-password" || !b.id) throw new HttpError(400, "action không hợp lệ");
  const [target] = await db.select().from(schema.users).where(eq(schema.users.id, b.id));
  if (!target || target.role === "owner") throw new HttpError(400, "Không cấp lại được mật khẩu cho tài khoản này");
  const password = randomToken(12);
  await db.update(schema.users).set({ passwordHash: await hashPassword(password) }).where(eq(schema.users.id, target.id));
  await revokeOtherSessions(target.id);
  await audit(me.id, "member.password_reset", { target: target.id });
  return { password };
});

export const DELETE = route(async (req) => {
  const { user: me } = await requireStepUp({ owner: true });
  const id = new URL(req.url).searchParams.get("id");
  if (!id) throw new HttpError(400, "Thiếu id");
  const [target] = await db.select().from(schema.users).where(eq(schema.users.id, id));
  if (!target || target.role === "owner") throw new HttpError(400, "Không xoá được tài khoản này");
  await db.delete(schema.users).where(eq(schema.users.id, id));
  await audit(me.id, "member.deleted", { target: id, email: target.email });
  return { ok: true };
});
