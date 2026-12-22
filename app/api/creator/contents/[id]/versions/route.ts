import { and, eq } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { requireAuth } from "@/lib/auth/session";
import { getContent, LOCKED } from "@/lib/creator/access";
import { body, HttpError, route, str } from "@/lib/http";

type Ctx = { params: Promise<{ id: string }> };

async function version(contentId: string, id: unknown) {
  const [v] = await db
    .select()
    .from(schema.contentVersions)
    .where(and(eq(schema.contentVersions.id, Number(id)), eq(schema.contentVersions.contentId, contentId)));
  if (!v) throw new HttpError(404, "Không tìm thấy phiên bản");
  return v;
}

// Chủ chọn phiên bản đang làm việc.
export const PATCH = route<Ctx>(async (req, { params }) => {
  await requireAuth({ owner: true });
  const c = await getContent((await params).id);
  if (LOCKED.includes(c.status)) throw new HttpError(400, "Bài đã duyệt");
  const b = await body<{ versionId?: number }>(req);
  const v = await version(c.id, b.versionId);
  await db.update(schema.contents).set({ currentVersionId: v.id, updatedAt: new Date() }).where(eq(schema.contents.id, c.id));
  return { ok: true };
});

// Chủ sửa tay → tạo phiên bản mới (giữ lịch sử).
export const POST = route<Ctx>(async (req, { params }) => {
  const { user } = await requireAuth({ owner: true });
  const c = await getContent((await params).id);
  if (LOCKED.includes(c.status)) throw new HttpError(400, "Bài đã duyệt");
  const b = await body<{ parentId?: number; body?: string }>(req);
  const parent = await version(c.id, b.parentId);
  const text = str(b.body, "nội dung", 50_000);
  if (text === parent.body) return { version: parent };
  const [v] = await db
    .insert(schema.contentVersions)
    .values({
      contentId: c.id, round: parent.round, variant: parent.variant, body: text, source: "manual", parentId: parent.id,
      skillId: parent.skillId, skillVersion: parent.skillVersion, createdBy: user.id,
    })
    .returning();
  await db.update(schema.contents).set({ currentVersionId: v.id, updatedAt: new Date() }).where(eq(schema.contents.id, c.id));
  return { version: v };
});
