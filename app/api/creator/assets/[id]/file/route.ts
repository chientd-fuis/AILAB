import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { db, schema } from "@/lib/db";
import { getAuth } from "@/lib/auth/session";
import { openFile } from "@/lib/drive";

// Xem ảnh/video qua server (file trên Drive không bật chia sẻ công khai).
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const a = await getAuth();
  if (!a?.session.mfa) return new NextResponse("Unauthorized", { status: 401 });
  const [asset] = await db.select().from(schema.assets).where(eq(schema.assets.id, (await params).id));
  if (!asset) return new NextResponse("Not found", { status: 404 });
  try {
    return await openFile(asset.driveFileId, asset.mimeType, req.headers.get("range"));
  } catch {
    return new NextResponse("Không đọc được file", { status: 502 });
  }
}
