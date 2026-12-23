import { diffLines } from "diff";
import { eq } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { requireAuth } from "@/lib/auth/session";
import { chatEdits, chatMessages, getChat } from "@/lib/code/chat";
import { isModel } from "@/lib/defaults";
import { body, HttpError, route } from "@/lib/http";

type Ctx = { params: Promise<{ id: string }> };

export const GET = route<Ctx>(async (_req, { params }) => {
  const { user } = await requireAuth({ owner: true });
  const chat = await getChat((await params).id, user.id);
  const messages = await chatMessages(chat.id);
  // Không gửi nội dung file: trình duyệt tải riêng khi mở diff.
  const edits = (await chatEdits(messages)).map((e) => {
    let adds = 0, dels = 0;
    for (const p of diffLines(e.original ?? "", e.proposed)) if (p.added) adds += p.count ?? 0; else if (p.removed) dels += p.count ?? 0;
    return { id: e.id, path: e.path, status: e.status, isNew: e.original === null, adds, dels };
  });
  return { chat, messages: messages.map(({ note, ...m }) => ({ ...m, retry: !!note })), edits };
});

export const PATCH = route<Ctx>(async (req, { params }) => {
  const { user } = await requireAuth({ owner: true });
  const chat = await getChat((await params).id, user.id);
  const b = await body(req);
  if (!isModel(b.model)) throw new HttpError(400, "Model không hợp lệ");
  await db.update(schema.codeChats).set({ model: b.model }).where(eq(schema.codeChats.id, chat.id));
  return { ok: true };
});

/** Xoá cuộc chat. Bản nháp chưa commit vẫn còn ở tab Sửa từng file. */
export const DELETE = route<Ctx>(async (_req, { params }) => {
  const { user } = await requireAuth({ owner: true });
  const chat = await getChat((await params).id, user.id);
  await db.delete(schema.codeChats).where(eq(schema.codeChats.id, chat.id));
  return { ok: true };
});
