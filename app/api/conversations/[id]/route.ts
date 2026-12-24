import { and, asc, eq } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { requireAuth } from "@/lib/auth/session";
import { isModel } from "@/lib/defaults";
import { body, HttpError, route } from "@/lib/http";
import { businessForChat } from "@/lib/creator/business";

type Ctx = { params: Promise<{ id: string }> };

async function own(userId: string, id: string) {
  const [c] = await db
    .select()
    .from(schema.conversations)
    .where(and(eq(schema.conversations.id, id), eq(schema.conversations.userId, userId)));
  if (!c) throw new HttpError(404, "Không tìm thấy cuộc chat");
  return c;
}

export const GET = route<Ctx>(async (_req, { params }) => {
  const { user } = await requireAuth({ owner: true });
  const conv = await own(user.id, (await params).id);
  const msgs = await db
    .select()
    .from(schema.messages)
    .where(eq(schema.messages.conversationId, conv.id))
    .orderBy(asc(schema.messages.id));
  return { conversation: conv, messages: msgs };
});

export const PATCH = route<Ctx>(async (req, { params }) => {
  const { user } = await requireAuth({ owner: true });
  const conv = await own(user.id, (await params).id);
  const b = await body<{ model?: string; system?: string; title?: string; businessId?: string | null }>(req);
  // Đổi business giữa chừng: các câu trả lời sau theo prompt của business mới
  const biz = b.businessId === undefined ? undefined : await businessForChat(b.businessId);
  await db
    .update(schema.conversations)
    .set({
      ...(isModel(b.model) ? { model: b.model } : {}),
      ...(typeof b.system === "string" ? { system: b.system.slice(0, 4000) } : {}),
      ...(typeof b.title === "string" && b.title.trim() ? { title: b.title.trim().slice(0, 80) } : {}),
      ...(biz !== undefined ? { businessId: biz?.id ?? null } : {}),
    })
    .where(eq(schema.conversations.id, conv.id));
  return { ok: true };
});

export const DELETE = route<Ctx>(async (_req, { params }) => {
  const { user } = await requireAuth({ owner: true });
  const conv = await own(user.id, (await params).id);
  await db.delete(schema.conversations).where(eq(schema.conversations.id, conv.id));
  return { ok: true };
});
