import { eq } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { HttpError, route } from "@/lib/http";
import { audit } from "@/lib/audit";
import { createSession } from "@/lib/auth/session";
import { localNoPasskey } from "@/lib/auth/local";
import { DEFAULT_OWNER_NAME } from "@/lib/defaults";

export const dynamic = "force-dynamic";

// Trang đăng nhập hỏi xem có bật chế độ chạy thử không cần mật khẩu không.
export const GET = route(async () => ({ enabled: localNoPasskey() }));

// Đăng nhập thẳng vào tài khoản chủ (tạo nếu chưa có). Chỉ khi chạy local.
export const POST = route(async () => {
  if (!localNoPasskey()) throw new HttpError(404, "Không có");
  const email = (process.env.OWNER_EMAIL || "owner@ailab.local").toLowerCase();
  let [user] = await db.select().from(schema.users).where(eq(schema.users.role, "owner")).limit(1);
  if (!user) {
    [user] = await db.insert(schema.users).values({ email, name: DEFAULT_OWNER_NAME, role: "owner" }).returning();
    await audit(user.id, "auth.setup_owner", { local: true });
  }
  await createSession(user, true);
  await audit(user.id, "auth.local_login");
  return { next: "/" };
});
