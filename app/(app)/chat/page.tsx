import { desc, eq } from "drizzle-orm";
import ChatView, { type Conv } from "@/components/chat/ChatView";
import { pageAuth } from "@/lib/auth/session";
import { db, schema } from "@/lib/db";

export default async function Page() {
  const { user } = await pageAuth({ owner: true });
  // Danh sách cuộc chat lấy ngay trên server (như GET /api/conversations)
  const C = schema.conversations;
  const rows = await db
    .select({ id: C.id, title: C.title, model: C.model, updatedAt: C.updatedAt })
    .from(C)
    .where(eq(C.userId, user.id))
    .orderBy(desc(C.updatedAt))
    .limit(100);
  return <ChatView initialConvs={JSON.parse(JSON.stringify(rows)) as Conv[]} />;
}
