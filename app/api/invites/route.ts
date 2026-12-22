import { and, desc, eq, isNull } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { audit } from "@/lib/audit";
import { requireAuth, requireStepUp } from "@/lib/auth/session";
import { randomToken, sha256 } from "@/lib/crypto";
import { appUrl, body, HttpError, route } from "@/lib/http";

const TTL = 48 * 3600 * 1000;

export const GET = route(async () => {
  await requireAuth({ owner: true });
  const rows = await db.select().from(schema.invites).orderBy(desc(schema.invites.createdAt)).limit(50);
  const now = Date.now();
  return {
    invites: rows.map((r) => ({
      id: r.id,
      note: r.note,
      createdAt: r.createdAt,
      expiresAt: r.expiresAt,
      status: r.usedAt ? "used" : r.revokedAt ? "revoked" : r.expiresAt.getTime() < now ? "expired" : "open",
    })),
  };
});

export const POST = route(async (req) => {
  const { user } = await requireStepUp({ owner: true });
  const b = await body<{ note?: string }>(req);
  const token = randomToken(24);
  await db.insert(schema.invites).values({
    tokenHash: sha256(token),
    note: typeof b.note === "string" ? b.note.slice(0, 120) : null,
    createdBy: user.id,
    expiresAt: new Date(Date.now() + TTL),
  });
  await audit(user.id, "member.invite_created", { note: b.note ?? null });
  // Link chỉ hiện một lần; DB chỉ lưu bản băm.
  return { url: `${appUrl()}/invite/${token}`, expiresInHours: 48 };
});

export const DELETE = route(async (req) => {
  const { user } = await requireStepUp({ owner: true });
  const id = new URL(req.url).searchParams.get("id");
  if (!id) throw new HttpError(400, "Thiếu id");
  await db
    .update(schema.invites)
    .set({ revokedAt: new Date() })
    .where(and(eq(schema.invites.id, id), isNull(schema.invites.usedAt)));
  await audit(user.id, "member.invite_revoked", { id });
  return { ok: true };
});
