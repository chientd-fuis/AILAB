import { NextResponse } from "next/server";
import { claimJobs, workerAuthorized } from "@/lib/ai/worker";

/** Nhận tối đa `max` việc đang chờ. */
export async function POST(req: Request) {
  if (!(await workerAuthorized(req))) return NextResponse.json({ error: "Sai token máy tại nhà" }, { status: 401 });
  const b = await req.json().catch(() => ({}));
  const host = typeof b.host === "string" ? b.host.slice(0, 60) : "windows";
  const jobs = await claimJobs(host, Number(b.max) || 1);
  return NextResponse.json({ jobs }, { headers: { "Cache-Control": "no-store" } });
}
