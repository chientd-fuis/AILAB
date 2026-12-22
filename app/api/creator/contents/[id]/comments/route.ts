import { db, schema } from "@/lib/db";
import { requireAuth } from "@/lib/auth/session";
import { getContent } from "@/lib/creator/access";
import { body, route, str } from "@/lib/http";

export const POST = route<{ params: Promise<{ id: string }> }>(async (req, { params }) => {
  const { user } = await requireAuth();
  const c = await getContent((await params).id);
  const b = await body<{ body?: string }>(req);
  const [row] = await db
    .insert(schema.contentComments)
    .values({ contentId: c.id, userId: user.id, body: str(b.body, "bình luận", 2000) })
    .returning();
  return { comment: { ...row, name: user.name } };
});
