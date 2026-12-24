import { desc, eq } from "drizzle-orm";
import ChatView, { type Conv } from "@/components/chat/ChatView";
import { pageAuth } from "@/lib/auth/session";
import { db, schema } from "@/lib/db";
import { listBusinesses, publicBusiness } from "@/lib/creator/business";

export default async function Page() {
  const { user } = await pageAuth({ owner: true });
  // Danh sách cuộc chat lấy ngay trên server (như GET /api/conversations)
  const C = schema.conversations;
  const [rows, bizs] = await Promise.all([db
    .select({ id: C.id, title: C.title, model: C.model, businessId: C.businessId, updatedAt: C.updatedAt })
    .from(C)
    .where(eq(C.userId, user.id))
    .orderBy(desc(C.updatedAt))
    .limit(100), listBusinesses()]);
  return <ChatView initialConvs={JSON.parse(JSON.stringify(rows)) as Conv[]} initialBizs={bizs.map(publicBusiness)} />;
}
