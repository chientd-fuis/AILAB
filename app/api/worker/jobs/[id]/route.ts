import { NextResponse } from "next/server";
import { finishJob, workerAuthorized } from "@/lib/ai/worker";

/** Gửi kết quả (text) hoặc lỗi của một việc. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!(await workerAuthorized(req))) return NextResponse.json({ error: "Sai token máy tại nhà" }, { status: 401 });
  const id = (await params).id;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ error: "id sai" }, { status: 400 });
  const b = await req.json().catch(() => ({}));
  const accepted = await finishJob(id, {
    text: typeof b.text === "string" ? b.text : undefined,
    error: typeof b.error === "string" ? b.error : undefined,
    inputTokens: Number(b.inputTokens) || 0,
    outputTokens: Number(b.outputTokens) || 0,
    durationMs: Number(b.durationMs) || 0,
  });
  return NextResponse.json({ accepted });
}
