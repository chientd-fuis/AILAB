import { and, desc, eq, inArray } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { requireAuth } from "@/lib/auth/session";
import { deleteFile, verifyFile } from "@/lib/drive";
import { body, HttpError, route, str } from "@/lib/http";

const pub = (a: typeof schema.assets.$inferSelect) => ({
  id: a.id, name: a.name, mimeType: a.mimeType, size: a.size, contentId: a.contentId, createdAt: a.createdAt, url: `/api/creator/assets/${a.id}/file`,
});

export const GET = route(async (req) => {
  await requireAuth();
  const contentId = new URL(req.url).searchParams.get("contentId");
  const rows = await db
    .select()
    .from(schema.assets)
    .where(contentId ? eq(schema.assets.contentId, contentId) : undefined)
    .orderBy(desc(schema.assets.createdAt))
    .limit(200);
  return { assets: rows.map(pub) };
});

// Bước 2 của upload: báo file đã lên Drive xong → kiểm tra rồi lưu.
export const POST = route(async (req) => {
  const { user } = await requireAuth();
  const b = await body<{ driveFileId?: string; contentId?: string }>(req);
  const f = await verifyFile(str(b.driveFileId, "driveFileId", 200));
  const [exists] = await db.select().from(schema.assets).where(eq(schema.assets.driveFileId, f.id));
  if (exists) return { asset: pub(exists) };
  const [a] = await db
    .insert(schema.assets)
    .values({ driveFileId: f.id, name: f.name, mimeType: f.mimeType, size: f.size, contentId: b.contentId ?? null, uploadedBy: user.id })
    .returning();
  return { asset: pub(a) };
});

// Gắn nhiều file vào một bài
export const PATCH = route(async (req) => {
  await requireAuth();
  const b = await body<{ ids?: string[]; contentId?: string }>(req);
  if (!Array.isArray(b.ids) || !b.contentId) throw new HttpError(400, "Thiếu ids hoặc contentId");
  await db.update(schema.assets).set({ contentId: b.contentId }).where(inArray(schema.assets.id, b.ids.slice(0, 50)));
  return { ok: true };
});

export const DELETE = route(async (req) => {
  const { user } = await requireAuth();
  const id = new URL(req.url).searchParams.get("id");
  if (!id) throw new HttpError(400, "Thiếu id");
  const [a] = await db.select().from(schema.assets).where(eq(schema.assets.id, id));
  if (!a) throw new HttpError(404, "Không tìm thấy");
  if (user.role !== "owner" && a.uploadedBy !== user.id) throw new HttpError(403, "Chỉ người upload hoặc chủ workspace được xoá");
  await deleteFile(a.driveFileId).catch(() => {});
  await db.delete(schema.assets).where(and(eq(schema.assets.id, id)));
  return { ok: true };
});
