import { eq } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { audit } from "@/lib/audit";
import { requireAuth, requireStepUp, revokeOtherSessions } from "@/lib/auth/session";
import { rateLimit } from "@/lib/auth/ratelimit";
import { hashPassword, passwordProblem, verifyPassword } from "@/lib/password";
import { body, HttpError, route } from "@/lib/http";

// Đổi mật khẩu của chính mình. Đã bật 2FA: xác nhận bằng mã 2FA (nên vẫn đổi được sau khi
// đăng nhập bằng mã khôi phục). Chưa bật 2FA: phải nhập mật khẩu hiện tại.
export const POST = route(async (req) => {
  const { user, session } = await requireAuth();
  const b = await body<{ current?: string; password?: string }>(req);
  const bad = passwordProblem(b.password);
  if (bad) throw new HttpError(400, bad);
  if (user.totpEnabled) await requireStepUp();
  else {
    await rateLimit(`password:${user.id}`, 8, 900);
    if (!(await verifyPassword(b.current, user.passwordHash))) throw new HttpError(400, "Mật khẩu hiện tại không đúng");
  }
  await db.update(schema.users).set({ passwordHash: await hashPassword(b.password!) }).where(eq(schema.users.id, user.id));
  await revokeOtherSessions(user.id, session.id);
  await audit(user.id, "auth.password_changed");
  return { ok: true };
});
