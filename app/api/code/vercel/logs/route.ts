import { requireAuth } from "@/lib/auth/session";
import { HttpError, route } from "@/lib/http";
import { buildLogs } from "@/lib/vercel";

export const GET = route(async (req) => {
  await requireAuth({ owner: true });
  const id = new URL(req.url).searchParams.get("id");
  if (!id || id.length > 100) throw new HttpError(400, "Thiếu id lần deploy");
  return { lines: await buildLogs(id) };
});
