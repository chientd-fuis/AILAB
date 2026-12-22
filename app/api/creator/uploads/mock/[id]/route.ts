import { NextResponse } from "next/server";
import { getAuth } from "@/lib/auth/session";
import { isMock, mockReceive } from "@/lib/drive";
import { HttpError } from "@/lib/http";

// Chỉ dùng khi DRIVE_MOCK=1: giả lập điểm nhận file của Google Drive.
export async function PUT(req: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!isMock()) return new NextResponse("Not found", { status: 404 });
  const a = await getAuth();
  if (!a?.session.mfa) return NextResponse.json({ error: "Chưa đăng nhập" }, { status: 401 });
  try {
    const data = Buffer.from(await req.arrayBuffer());
    return NextResponse.json(await mockReceive((await params).id, data));
  } catch (e) {
    const s = e instanceof HttpError ? e.status : 500;
    return NextResponse.json({ error: (e as Error).message }, { status: s });
  }
}
