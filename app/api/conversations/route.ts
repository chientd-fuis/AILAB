import { desc, eq } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { requireAuth } from "@/lib/auth/session";
import { DEFAULT_MODEL, isModel } from "@/lib/defaults";
import { body, route } from "@/lib/http";
import { businessForChat } from "@/lib/creator/business";

export const GET = route(async () => {
  const { user } = await requireAuth({ owner: true });
  const rows = await db
    .select({ id: schema.conversations.id, title: schema.conversations.title, model: schema.conversations.model, businessId: schema.conversations.businessId, updatedAt: schema.conversations.updatedAt })
    .from(schema.conversations)
    .where(eq(schema.conversations.userId, user.id))
    .orderBy(desc(schema.conversations.updatedAt))
    .limit(100);
  return { conversations: rows };
});

export const POST = route(async (req) => {
  const { user } = await requireAuth({ owner: true });
  const b = await body<{ model?: string; system?: string; businessId?: string | null }>(req);
  const biz = await businessForChat(b.businessId);
  const [conv] = await db
    .insert(schema.conversations)
    .values({
      userId: user.id,
      model: isModel(b.model) ? b.model : DEFAULT_MODEL,
      businessId: biz?.id ?? null,
      system: typeof b.system === "string" ? b.system.slice(0, 4000) : null,
    })
    .returning();
  return { conversation: conv };
});
