import { NextResponse } from "next/server";
import { getAuth } from "@/lib/auth/session";
import { safeEqual } from "@/lib/crypto";
import { publishMock } from "@/lib/publish/mock";
import { verifyQstash } from "@/lib/publish/qstash";
import { processDue } from "@/lib/publish/runner";

export const maxDuration = 300;

/**
 * Chạy các bài đến giờ. Ai được gọi:
 * - QStash (header Upstash-Signature hợp lệ),
 * - Vercel Cron (Authorization: Bearer CRON_SECRET),
 * - chế độ giả lập: chủ workspace đã đăng nhập (kèm ?now= để thử giờ khác).
 */
async function handle(req: Request) {
  const raw = req.method === "POST" ? await req.text() : "";
  const auth = req.headers.get("authorization") || "";
  const cron = process.env.CRON_SECRET && safeEqual(auth, `Bearer ${process.env.CRON_SECRET}`);
  const qs = verifyQstash(req.headers.get("upstash-signature"), raw);
  let now = new Date();
  let ok = !!cron || qs;
  if (!ok && publishMock()) {
    const a = await getAuth();
    ok = !!a?.session.mfa && a.user.role === "owner";
    const n = new URL(req.url).searchParams.get("now");
    if (ok && n) now = new Date(n);
  }
  if (!ok) return NextResponse.json({ error: "Không có quyền" }, { status: 401 });
  try {
    return NextResponse.json({ ok: true, ...(await processDue(now)) });
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: "Lỗi máy chủ" }, { status: 500 });
  }
}
export const GET = handle;
export const POST = handle;
