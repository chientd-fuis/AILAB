import { NextResponse } from "next/server";
import { pendingSignal, workerAuthorized } from "@/lib/ai/worker";

/**
 * Máy tại nhà hỏi "có việc không?" vài giây một lần.
 * Đọc từ bộ nhớ đệm, chỉ chạm database khi hàng đợi thay đổi (để Neon được ngủ).
 */
export async function GET(req: Request) {
  if (!(await workerAuthorized(req))) return NextResponse.json({ error: "Sai token máy tại nhà" }, { status: 401 });
  return NextResponse.json(await pendingSignal(), { headers: { "Cache-Control": "no-store" } });
}
