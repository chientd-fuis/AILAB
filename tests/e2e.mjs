// Kiểm thử end-to-end GĐ1: đăng nhập, bảo mật, chi phí. Cần database mới đã chạy db:migrate với OWNER_PASSWORD.
// Chạy: BASE=http://localhost:3000 OWNER_EMAIL=... OWNER_PASSWORD=... node tests/e2e.mjs
import { check, Client, MEMBER_PASSWORD, PASSWORD, result, totpCode } from "./harness.mjs";

async function main() {
  const owner = new Client("owner");
  const EMAIL = process.env.OWNER_EMAIL;
  const login = (c, email, password, opt) => c.req("POST", "/api/auth/login", { email, password }, opt);

  console.log("1. Đăng nhập tài khoản chủ tạo sẵn");
  let r = await login(owner, EMAIL, "sai-mat-khau-roi");
  check("mật khẩu sai bị từ chối", r.status === 400 && !Object.keys(owner.cookies).length, r.data);
  const wrongMsg = r.data.error;
  r = await login(owner, "khong-co@example.com", PASSWORD);
  check("email lạ: cùng thông báo, không lộ email", r.status === 400 && r.data.error === wrongMsg, r.data);
  r = await login(owner, EMAIL, undefined);
  check("thiếu mật khẩu bị từ chối", r.status === 400, r.data);
  r = await login(owner, EMAIL, PASSWORD, { origin: "https://evil.example" });
  check("origin lạ bị chặn (CSRF)", r.status === 403, r.data);
  r = await login(owner, EMAIL.toUpperCase(), PASSWORD);
  check("đăng nhập đúng → bắt bật 2FA", r.status === 200 && r.data.next === "/setup/2fa", r.data);
  r = await owner.req("GET", "/api/members");
  check("chưa bật 2FA thì chưa vào được API", r.status === 401 && r.data.code === "mfa_required", r.data);

  console.log("2. Bật 2FA");
  r = await owner.req("POST", "/api/auth/totp/enroll", {});
  check("nhận QR + secret", r.status === 200 && r.data.qr?.startsWith("data:image/png") && r.data.secret, r.data);
  const secret = r.data.secret;
  r = await owner.req("POST", "/api/auth/totp/confirm", { code: "000000" });
  check("mã sai bị từ chối", r.status === 400);
  r = await owner.req("POST", "/api/auth/totp/confirm", { code: totpCode(secret) });
  check("bật 2FA, nhận 10 mã khôi phục", r.status === 200 && r.data.recoveryCodes?.length === 10, r.data);
  const recovery = r.data.recoveryCodes;
  r = await owner.req("GET", "/api/members");
  check("sau 2FA vào được API", r.status === 200 && r.data.members.length === 1, r.data);

  console.log("3. Đăng xuất, đăng nhập lại bằng mật khẩu + 2FA");
  await owner.req("POST", "/api/auth/logout", {});
  r = await owner.req("GET", "/api/members");
  check("đăng xuất xong mất quyền", r.status === 401);
  r = await login(owner, EMAIL, PASSWORD);
  check("mật khẩu đúng → yêu cầu 2FA", r.status === 200 && r.data.next === "2fa", r.data);
  r = await owner.req("POST", "/api/auth/password", { password: "mat-khau-khac-123" });
  check("chưa qua 2FA thì không đổi được mật khẩu", r.status === 401, r.data);
  r = await owner.req("POST", "/api/auth/totp/verify", { code: totpCode(secret) });
  check("nhập 2FA → đăng nhập đầy đủ", r.status === 200);
  r = await owner.req("GET", "/api/settings/limits");
  check("đọc giới hạn chi phí mặc định", r.status === 200 && r.data.limits.monthlyUsd === 20, r.data);

  console.log("4. Step-up cho thao tác nhạy cảm");
  // Giả lập step-up đã cũ: tạo phiên mới chỉ có mật khẩu + 2FA thì stepUpAt mới → hợp lệ
  r = await owner.req("PUT", "/api/settings/limits", { monthlyUsd: 30, dailyUsd: 2 });
  check("đổi giới hạn ngay sau 2FA được phép", r.status === 200 && r.data.limits.monthlyUsd === 30, r.data);
  r = await owner.req("PUT", "/api/settings/prices", { prices: [{ model: "claude-sonnet-5-5", inputPerMTok: 3, outputPerMTok: 15 }] });
  check("xác nhận bảng giá", r.status === 200 && r.data.prices.find((p) => p.model === "claude-sonnet-5-5").verified === true, r.data);

  console.log("5. Mời thành viên");
  r = await owner.req("POST", "/api/invites", { note: "Linh – thiết kế" });
  check("tạo link mời", r.status === 200 && r.data.url.includes("/invite/"), r.data);
  const invToken = r.data.url.split("/invite/")[1];
  const member = new Client("member");
  r = await member.req("POST", "/api/invites/accept", { action: "check", token: invToken });
  check("kiểm tra link mời", r.status === 200 && r.data.note === "Linh – thiết kế", r.data);
  r = await member.req("POST", "/api/invites/accept", { action: "join", token: invToken, name: "Linh", email: "linh@example.com", password: "ngan" });
  check("mật khẩu ngắn bị từ chối", r.status === 400, r.data);
  r = await member.req("POST", "/api/invites/accept", { action: "join", token: invToken, name: "Linh", email: "linh@example.com", password: MEMBER_PASSWORD });
  check("thành viên tham gia", r.status === 200 && r.data.next === "/creator", r.data);
  r = await member.req("POST", "/api/invites/accept", { action: "check", token: invToken });
  check("link mời chỉ dùng một lần", r.status === 410, r.data);

  console.log("6. Phân quyền");
  r = await member.req("GET", "/api/members");
  check("thành viên không xem được danh sách thành viên", r.status === 403);
  r = await member.req("GET", "/api/conversations");
  check("thành viên không dùng được Chat AI", r.status === 403);
  r = await member.req("PUT", "/api/settings/limits", { monthlyUsd: 9999 });
  check("thành viên không đổi được giới hạn", r.status === 403);
  r = await member.req("POST", "/api/auth/password", { current: "sai", password: "mat-khau-moi-cua-linh" });
  check("đổi mật khẩu cần mật khẩu hiện tại", r.status === 400, r.data);
  r = await member.req("POST", "/api/auth/password", { current: MEMBER_PASSWORD, password: "mat-khau-moi-cua-linh" });
  check("thành viên đổi mật khẩu", r.status === 200, r.data);
  r = await login(new Client("cu"), "linh@example.com", MEMBER_PASSWORD);
  check("mật khẩu cũ hết hiệu lực", r.status === 400, r.data);
  r = await member.req("POST", "/api/members", { action: "reset-password", id: "x" });
  check("thành viên không cấp được mật khẩu", r.status === 403, r.data);
  r = await owner.req("GET", "/api/members");
  const linh = r.data.members.find((m) => m.email === "linh@example.com");
  check("API thành viên không lộ mã băm", !JSON.stringify(r.data).includes("scrypt"));
  r = await owner.req("POST", "/api/members", { action: "reset-password", id: linh.id });
  const temp = r.data.password;
  check("chủ cấp lại mật khẩu", r.status === 200 && temp?.length >= 12);
  r = await member.req("GET", "/api/auth/sessions");
  check("cấp lại mật khẩu thì phiên cũ bị đăng xuất", r.status === 401);
  r = await login(member, "linh@example.com", temp);
  check("đăng nhập bằng mật khẩu mới cấp", r.status === 200 && r.data.next === "/creator", r.data);
  r = await owner.req("PATCH", "/api/members", { id: linh.id, perms: { canUseAi: true, aiDailyQuota: 20 } });
  check("chủ bật quyền AI cho thành viên", r.status === 200);
  r = await owner.req("PATCH", "/api/members", { id: linh.id, status: "locked" });
  check("chủ khoá thành viên", r.status === 200);
  r = await member.req("GET", "/api/auth/sessions");
  check("thành viên bị khoá mất phiên ngay", r.status === 401, r.data);
  r = await login(member, "linh@example.com", temp);
  check("thành viên bị khoá không đăng nhập được", r.status === 403, r.data);

  console.log("7. Chat và giới hạn chi phí");
  r = await owner.req("POST", "/api/conversations", { model: "claude-haiku-5-5" });
  check("tạo cuộc chat", r.status === 200 && r.data.conversation.id);
  const convId = r.data.conversation.id;
  r = await owner.req("PUT", "/api/settings/limits", { dailyUsd: 0 });
  r = await owner.req("POST", "/api/chat", { conversationId: convId, content: "Xin chào" });
  check("chạm giới hạn ngày → chặn gọi Claude (402)", r.status === 402 && r.data.code === "budget_day", r.data);
  r = await owner.req("PUT", "/api/settings/limits", { overrideHours: 1 });
  check("chủ mở tạm giới hạn", r.status === 200 && r.data.limits.overrideUntil);
  r = await owner.req("PUT", "/api/settings/limits", { dailyUsd: 2, overrideHours: 0 });

  console.log("8. Mã khôi phục");
  const lost = new Client("lost");
  r = await lost.req("POST", "/api/auth/recovery", { email: "sai@example.com", code: recovery[0] });
  check("email sai bị từ chối", r.status === 400);
  r = await lost.req("POST", "/api/auth/recovery", { email: process.env.OWNER_EMAIL, code: recovery[0] });
  check("mã khôi phục đúng → vẫn đòi 2FA", r.status === 200 && r.data.next === "2fa", r.data);
  r = await lost.req("POST", "/api/auth/recovery", { email: process.env.OWNER_EMAIL, code: recovery[0] });
  check("mỗi mã chỉ dùng một lần", r.status === 400);

  r = await owner.req("POST", "/api/auth/password", { password: "mat-khau-moi-cua-chu" });
  check("chủ đổi mật khẩu sau 2FA", r.status === 200, r.data);
  r = await lost.req("GET", "/api/auth/sessions");
  check("đổi mật khẩu thì phiên khác bị đăng xuất", r.status === 401 && r.data.code === "unauthenticated", r.data);
  const brute = new Client("brute");
  for (let i = 0; i < 11; i++) r = await login(brute, "nan-nhan@example.com", "doan-mo-mat-khau");
  check("dò mật khẩu bị chặn (429)", r.status === 429, r.data);

  console.log("9. Nhật ký");
  r = await owner.req("GET", "/api/audit");
  const actions = new Set(r.data.logs.map((l) => l.action));
  check("nhật ký ghi các sự kiện chính", ["auth.login_failed", "auth.totp_enabled", "member.joined", "member.updated", "auth.recovery_code_used"].every((a) => actions.has(a)), [...actions]);

  console.log("10. Các trang hiển thị");
  for (const [path, text] of [["/", "CHI PHÍ THÁNG"], ["/settings", "Cài đặt chung"], ["/chat", "Chat"], ["/creator", "Thư viện content"], ["/code", "Quản lý repo"]]) {
    r = await owner.req("GET", path);
    check(`trang ${path} hiển thị cho chủ`, r.status === 200 && String(r.data).includes(text), r.status);
  }
  r = await new Client("anon").req("GET", "/settings");
  check("chưa đăng nhập bị chuyển về /login", r.status === 307 && (r.headers.get("location") || "").endsWith("/login"), r.status);
  r = await owner.req("POST", "/api/chat", { conversationId: convId, content: "Xin chào" });
  check("chat trong ngân sách: stream trả về (lỗi mạng hiện trong nội dung)", r.status === 200 && String(r.data).length > 0, r.data);

  console.log(`\nKết quả: ${result.pass} đạt, ${result.fail} lỗi`);
  process.exit(result.fail ? 1 : 0);
}
main().catch((e) => { console.error(e); process.exit(1); });
