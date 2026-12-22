import { NextResponse } from "next/server";
import { safeEqual } from "@/lib/crypto";
import { kickSecret, revalidateJobs } from "@/lib/ai/worker";

/** Nội bộ: xoá cache "có việc" ngay khi có việc AI mới (chỉ server AILAB gọi được). */
export async function POST(req: Request) {
  if (!safeEqual(req.headers.get("x-ailab-kick") || "", kickSecret())) return NextResponse.json({ error: "Không có quyền" }, { status: 401 });
  revalidateJobs();
  return NextResponse.json({ ok: true });
}
