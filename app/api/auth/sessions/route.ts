import { and, desc, eq } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { audit } from "@/lib/audit";
import { requireAuth, revokeOtherSessions } from "@/lib/auth/session";
import { regenerateRecoveryCodes } from "@/lib/auth/totp";
import { requireStepUp } from "@/lib/auth/session";
import { body, HttpError, route } from "@/lib/http";

export const GET = route(async () => {
  const { user, session } = await requireAuth();
  const rows = await db
    .select({
      id: schema.sessions.id,
      ip: schema.sessions.ip,
      userAgent: schema.sessions.userAgent,
      createdAt: schema.sessions.createdAt,
      lastSeenAt: schema.sessions.lastSeenAt,
    })
    .from(schema.sessions)
    .where(eq(schema.sessions.userId, user.id))
    .orderBy(desc(schema.sessions.lastSeenAt));
  return {
    sessions: rows.map((r) => ({ ...r, id: r.id.slice(0, 16), current: r.id === session.id })),
    totpEnabled: user.totpEnabled,
  };
});

// action: "revoke-others" | "regen-recovery"
export const POST = route(async (req) => {
  const b = await body<{ action?: string }>(req);
  const { user, session } = await requireStepUp();
  if (b.action === "revoke-others") {
    await revokeOtherSessions(user.id, session.id);
    await audit(user.id, "auth.sessions_revoked");
    return { ok: true };
  }
  if (b.action === "regen-recovery") {
    if (!user.totpEnabled) throw new HttpError(400, "Chưa bật 2FA");
    const codes = await regenerateRecoveryCodes(user.id);
    await audit(user.id, "auth.recovery_regenerated");
    return { recoveryCodes: codes };
  }
  throw new HttpError(400, "action không hợp lệ");
});

export const DELETE = route(async (req) => {
  const { user } = await requireAuth();
  const prefix = new URL(req.url).searchParams.get("id") || "";
  if (prefix.length !== 16) throw new HttpError(400, "id không hợp lệ");
  const rows = await db.select({ id: schema.sessions.id }).from(schema.sessions).where(eq(schema.sessions.userId, user.id));
  const target = rows.find((r) => r.id.startsWith(prefix));
  if (!target) throw new HttpError(404, "Không tìm thấy phiên");
  await db.delete(schema.sessions).where(and(eq(schema.sessions.id, target.id), eq(schema.sessions.userId, user.id)));
  return { ok: true };
});
