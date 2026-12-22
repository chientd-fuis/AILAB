import { and, eq, gt, isNull } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import { db, schema } from "@/lib/db";
import { audit } from "@/lib/audit";
import { createSession } from "@/lib/auth/session";
import { rateLimit } from "@/lib/auth/ratelimit";
import { hashPassword, passwordProblem } from "@/lib/password";
import { sha256 } from "@/lib/crypto";
import { body, clientInfo, HttpError, route, str } from "@/lib/http";
import { esc, notify } from "@/lib/telegram";

async function openInvite(token: unknown) {
  if (typeof token !== "string" || token.length < 20) throw new HttpError(400, "Link mời không hợp lệ");
  const [inv] = await db
    .select()
    .from(schema.invites)
    .where(
      and(
        eq(schema.invites.tokenHash, sha256(token)),
        isNull(schema.invites.usedAt),
        isNull(schema.invites.revokedAt),
        gt(schema.invites.expiresAt, new Date())
      )
    );
  if (!inv) throw new HttpError(410, "Link mời đã hết hạn hoặc đã được dùng");
  return inv;
}

export const POST = route(async (req) => {
  const { ip } = await clientInfo();
  await rateLimit(`invite:${ip}`, 15, 900);
  const b = await body<{ action?: string; token?: string; name?: string; email?: string; password?: string }>(req);

  if (b.action === "check") {
    const inv = await openInvite(b.token);
    return { ok: true, note: inv.note, expiresAt: inv.expiresAt };
  }

  if (b.action === "join") {
    const inv = await openInvite(b.token);
    const name = str(b.name, "tên", 60);
    const email = str(b.email, "email", 200).toLowerCase();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new HttpError(400, "Email không hợp lệ");
    const bad = passwordProblem(b.password);
    if (bad) throw new HttpError(400, bad);
    const [exists] = await db.select({ id: schema.users.id }).from(schema.users).where(eq(schema.users.email, email));
    if (exists) throw new HttpError(409, "Email này đã có tài khoản");
    const id = randomUUID();
    const passwordHash = await hashPassword(b.password!);
    // Đánh dấu link và tạo tài khoản cùng lúc: hai người không dùng chung một link, lỗi thì link vẫn còn dùng được
    const user = await db.transaction(async (tx) => {
      const [claimed] = await tx
        .update(schema.invites)
        .set({ usedAt: new Date(), usedBy: id })
        .where(and(eq(schema.invites.id, inv.id), isNull(schema.invites.usedAt), isNull(schema.invites.revokedAt)))
        .returning();
      if (!claimed) throw new HttpError(410, "Link mời vừa được người khác dùng");
      const [u] = await tx
        .insert(schema.users)
        .values({ id, email, name, passwordHash, role: "member", perms: { canSchedule: false, canUseAi: false, aiDailyQuota: 0 } })
        .returning();
      return u;
    });
    await createSession(user, true);
    await audit(user.id, "member.joined", { inviteId: inv.id });
    await notify("group", `👋 <b>${esc(user.name)}</b> vừa tham gia workspace AILAB.`);
    return { next: "/creator" };
  }

  throw new HttpError(400, "action không hợp lệ");
});
