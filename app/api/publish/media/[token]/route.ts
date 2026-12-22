import { eq } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { openFile } from "@/lib/drive";
import { verifyMedia } from "@/lib/publish/media";

/** Link có chữ ký, hết hạn sau vài giờ: Facebook/TikTok tải ảnh/video từ đây. Không cần đăng nhập. */
export async function GET(req: Request, { params }: { params: Promise<{ token: string }> }) {
  const id = verifyMedia((await params).token);
  if (!id) return new Response("Link hết hạn hoặc không hợp lệ", { status: 403 });
  const [a] = await db.select().from(schema.assets).where(eq(schema.assets.id, id));
  if (!a) return new Response("Không tìm thấy", { status: 404 });
  const res = await openFile(a.driveFileId, a.mimeType, req.headers.get("range"));
  const h = new Headers(res.headers);
  h.set("Cache-Control", "no-store");
  h.set("Content-Disposition", `inline; filename="${encodeURIComponent(a.name)}"`);
  return new Response(res.body, { status: res.status, headers: h });
}
