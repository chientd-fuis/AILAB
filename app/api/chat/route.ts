import { and, asc, eq } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { requireAuth } from "@/lib/auth/session";
import { streamClaude } from "@/lib/ai/claude";
import { chatSystem, getBusiness } from "@/lib/creator/business";
import { body, HttpError, route, str } from "@/lib/http";

export const runtime = "nodejs";
export const maxDuration = 300;

// Gửi một tin nhắn trong cuộc chat (chỉ chủ workspace).
export const POST = route(async (req) => {
  const { user } = await requireAuth({ owner: true });
  const b = await body<{ conversationId?: string; content?: string }>(req);
  const content = str(b.content, "nội dung", 100_000);
  if (!b.conversationId) throw new HttpError(400, "Thiếu conversationId");

  const [conv] = await db
    .select()
    .from(schema.conversations)
    .where(and(eq(schema.conversations.id, b.conversationId), eq(schema.conversations.userId, user.id)));
  if (!conv) throw new HttpError(404, "Không tìm thấy cuộc chat");

  await db.insert(schema.messages).values({ conversationId: conv.id, role: "user", content });
  const history = await db
    .select({ role: schema.messages.role, content: schema.messages.content })
    .from(schema.messages)
    .where(eq(schema.messages.conversationId, conv.id))
    .orderBy(asc(schema.messages.id));

  const isFirst = history.length === 1;
  return streamClaude({
    userId: user.id,
    area: "chat",
    feature: "chat",
    model: conv.model,
    system: chatSystem(await getBusiness(conv.businessId), conv.system),
    messages: history.slice(-40),
    onDone: async (r) => {
      await db.insert(schema.messages).values({
        conversationId: conv.id,
        role: "assistant",
        content: r.text,
        inputTokens: r.inputTokens,
        outputTokens: r.outputTokens,
        costUsd: r.costUsd,
      });
      await db
        .update(schema.conversations)
        .set({ updatedAt: new Date(), ...(isFirst ? { title: content.slice(0, 60) } : {}) })
        .where(eq(schema.conversations.id, conv.id));
    },
  });
});
