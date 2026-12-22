import { eq } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { audit } from "@/lib/audit";
import { createSession, purgeExpired } from "@/lib/auth/session";
import { rateLimit, resetRateLimit } from "@/lib/auth/ratelimit";
import { verifyPassword } from "@/lib/password";
import { body, clientInfo, HttpError, route, str } from "@/lib/http";

export const POST = route(async (req) => {
  const { ip } = await clientInfo();
  await rateLimit(`login:${ip}`, 20, 900);
  const b = await body<{ email?: string; password?: string }>(req);
  const email = str(b.email, "email", 200).toLowerCase();
  const key = `login-email:${email}`;
  await rateLimit(key, 10, 900);
  await purgeExpired();

  const [user] = await db.select().from(schema.users).where(eq(schema.users.email, email));
  if (!(await verifyPassword(b.password, user?.passwordHash)) || !user) {
    if (user) await audit(user.id, "auth.login_failed");
    throw new HttpError(400, "Email hoặc mật khẩu không đúng");
  }
  if (user.status !== "active") throw new HttpError(403, "Tài khoản đang bị khoá");
  await resetRateLimit(key);

  // Chủ workspace luôn phải qua 2FA. Thành viên qua 2FA nếu đã tự bật.
  const needs2fa = user.totpEnabled;
  const ownerMustEnroll = user.role === "owner" && !user.totpEnabled;
  await createSession(user, !needs2fa && !ownerMustEnroll);
  if (!needs2fa && !ownerMustEnroll) await audit(user.id, "auth.login");
  return { next: needs2fa ? "2fa" : ownerMustEnroll ? "/setup/2fa" : "/creator" };
});
