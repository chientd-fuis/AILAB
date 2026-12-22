import { requireStepUp } from "@/lib/auth/session";
import { route } from "@/lib/http";

// Chỉ kiểm tra: đã nhập 2FA trong 10 phút gần nhất chưa (dùng trước khi rời trang, ví dụ sang Google).
export const POST = route(async () => {
  await requireStepUp({ owner: true });
  return { ok: true };
});
