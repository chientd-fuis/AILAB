import { audit } from "@/lib/audit";
import { getAuth, markMfa } from "@/lib/auth/session";
import { verifyTotp } from "@/lib/auth/totp";
import { rateLimit, resetRateLimit } from "@/lib/auth/ratelimit";
import { body, HttpError, route } from "@/lib/http";

// Dùng cho cả bước 2 khi đăng nhập và "nhập lại mã" trước thao tác nhạy cảm.
export const POST = route(async (req) => {
  const a = await getAuth();
  if (!a) throw new HttpError(401, "Chưa đăng nhập");
  const key = `totp:${a.user.id}`;
  await rateLimit(key, 8, 900);
  const { code } = await body<{ code?: string }>(req);
  if (!verifyTotp(a.user, String(code ?? ""))) {
    await audit(a.user.id, "auth.totp_failed");
    throw new HttpError(400, "Mã 2FA không đúng");
  }
  await resetRateLimit(key);
  await markMfa(a.session.id);
  if (!a.session.mfa) await audit(a.user.id, "auth.login");
  return { ok: true };
});
