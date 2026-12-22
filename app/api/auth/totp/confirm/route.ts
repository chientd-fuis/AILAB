import { audit } from "@/lib/audit";
import { getAuth, markMfa } from "@/lib/auth/session";
import { confirmTotpEnroll } from "@/lib/auth/totp";
import { rateLimit } from "@/lib/auth/ratelimit";
import { body, HttpError, route } from "@/lib/http";

export const POST = route(async (req) => {
  const a = await getAuth();
  if (!a) throw new HttpError(401, "Chưa đăng nhập");
  await rateLimit(`totp:${a.user.id}`, 10, 900);
  const { code } = await body<{ code?: string }>(req);
  const codes = await confirmTotpEnroll(a.user, String(code ?? ""));
  if (!codes) throw new HttpError(400, "Mã không đúng, thử lại với mã mới trên ứng dụng");
  await markMfa(a.session.id);
  await audit(a.user.id, "auth.totp_enabled");
  return { recoveryCodes: codes };
});
