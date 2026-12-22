import { eq } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { audit } from "@/lib/audit";
import { createSession } from "@/lib/auth/session";
import { useRecoveryCode } from "@/lib/auth/totp";
import { rateLimit } from "@/lib/auth/ratelimit";
import { body, clientInfo, HttpError, route, str } from "@/lib/http";
import { esc, notify } from "@/lib/telegram";

// Quên mật khẩu: đăng nhập bằng email + mã khôi phục. Chủ vẫn phải nhập 2FA sau bước này.
export const POST = route(async (req) => {
  const { ip } = await clientInfo();
  await rateLimit(`recovery:${ip}`, 5, 900);
  const b = await body<{ email?: string; code?: string }>(req);
  const email = str(b.email, "email", 200).toLowerCase();
  const code = str(b.code, "mã khôi phục", 20);
  const [user] = await db.select().from(schema.users).where(eq(schema.users.email, email));
  if (!user || user.status !== "active" || !(await useRecoveryCode(user.id, code))) {
    throw new HttpError(400, "Email hoặc mã khôi phục không đúng");
  }
  await createSession(user, !user.totpEnabled);
  await audit(user.id, "auth.recovery_code_used");
  await notify("owner", `⚠️ <b>Mã khôi phục vừa được dùng</b>\nTài khoản: ${esc(user.email)}\nIP: ${esc(ip)}`);
  return { next: user.totpEnabled ? "2fa" : "/settings?tab=security" };
});
