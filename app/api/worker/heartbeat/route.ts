import { NextResponse } from "next/server";
import { markSeen, workerAuthorized } from "@/lib/ai/worker";

/** Máy tại nhà báo "còn sống" lúc khởi động và mỗi 30 phút (không gọi thường xuyên để database được ngủ). */
export async function POST(req: Request) {
  if (!(await workerAuthorized(req))) return NextResponse.json({ error: "Sai token máy tại nhà" }, { status: 401 });
  const b = await req.json().catch(() => ({}));
  const s = (v: unknown) => (typeof v === "string" ? v.slice(0, 80) : undefined);
  await markSeen({ host: s(b.host), version: s(b.version), claude: s(b.claude) });
  return NextResponse.json({ ok: true });
}
