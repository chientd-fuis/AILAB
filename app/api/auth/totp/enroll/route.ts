import { getAuth } from "@/lib/auth/session";
import { startTotpEnroll } from "@/lib/auth/totp";
import { HttpError, route } from "@/lib/http";

// Bắt đầu bật 2FA (cho phép cả phiên đang chờ 2FA của chủ mới setup).
export const POST = route(async () => {
  const a = await getAuth();
  if (!a) throw new HttpError(401, "Chưa đăng nhập");
  if (a.user.totpEnabled) throw new HttpError(400, "2FA đã bật");
  if (!a.session.mfa && a.user.role !== "owner") throw new HttpError(401, "Cần đăng nhập đầy đủ");
  return startTotpEnroll(a.user);
});
