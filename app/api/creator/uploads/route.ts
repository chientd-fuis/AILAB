import { requireAuth } from "@/lib/auth/session";
import { rateLimit } from "@/lib/auth/ratelimit";
import { createUploadSession } from "@/lib/drive";
import { body, route, str } from "@/lib/http";

// Bước 1 của upload: xin phiên upload. Trình duyệt sẽ PUT file thẳng lên uploadUrl.
export const POST = route(async (req) => {
  const { user } = await requireAuth();
  await rateLimit(`upload:${user.id}`, 60, 3600);
  const b = await body<{ name?: string; mimeType?: string; size?: number }>(req);
  return createUploadSession(str(b.name, "tên file", 200), str(b.mimeType, "loại file", 100), Number(b.size));
});
