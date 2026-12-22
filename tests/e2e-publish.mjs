// Kiểm thử end-to-end GĐ4 (đăng bài) — DB mới, server bật AI_MOCK=1 DRIVE_MOCK=1 PUBLISH_MOCK=1, CRON_SECRET đặt sẵn.
// Chạy: BASE=http://localhost:3000 OWNER_EMAIL=... OWNER_PASSWORD=... CRON_SECRET=... PUBLISH_MOCK_DIR=... node tests/e2e-publish.mjs
import { readFileSync } from "node:fs";
import path from "node:path";
import { addMember, BASE, check, result, setupOwner } from "./harness.mjs";

const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");
const MP4 = Buffer.concat([Buffer.from([0, 0, 0, 0x18]), Buffer.from("ftypmp42"), Buffer.alloc(2048, 7)]);
const mockState = () => JSON.parse(readFileSync(path.resolve(process.env.PUBLISH_MOCK_DIR, "state.json"), "utf8"));
const iso = (ms) => new Date(Date.now() + ms).toISOString();
const H = 3600e3;

async function upload(c, name, mimeType, bytes, contentId) {
  let r = await c.req("POST", "/api/creator/uploads", { name, mimeType, size: bytes.length });
  const put = await c.raw("PUT", r.data.uploadUrl, bytes, mimeType);
  r = await c.req("POST", "/api/creator/assets", { driveFileId: put.data.id, contentId });
  return r.data.asset;
}
/** Đi theo chuyển hướng OAuth (giả lập) tới khi về trang Cài đặt. */
async function oauth(c, p) {
  let r = await c.req("GET", `/api/platforms/${p}/connect`);
  let loc = r.headers.get("location");
  for (let i = 0; i < 3 && loc && loc.includes("/api/"); i++) {
    r = await c.req("GET", loc.replace(BASE, ""));
    loc = r.headers.get("location");
  }
  return loc ?? "";
}
async function approvedContent(o, tpl, topic) {
  const inputs = Object.fromEntries(tpl.fields.map((f) => [f.key, f.type === "select" ? f.options[0] : topic]));
  let r = await o.req("POST", "/api/creator/contents", { templateId: tpl.id, inputs });
  const id = r.data.content.id;
  await o.req("POST", `/api/creator/contents/${id}/generate`, { variants: 1 });
  await o.req("POST", `/api/creator/contents/${id}/submit`, {});
  await o.req("POST", `/api/creator/contents/${id}/review`, { decision: "approved" });
  return id;
}

async function main() {
  const o = await setupOwner();
  const { c: linh, id: linhId } = await addMember(o, "Linh", "linh@example.com");

  console.log("1. Kết nối Facebook Fanpage và TikTok (giả lập)");
  let r = await o.req("GET", "/api/platforms");
  check("chưa có tài khoản, giả lập bật", r.data.accounts.length === 0 && r.data.config.mock && r.data.config.cron, r.data);
  r = await linh.req("GET", "/api/platforms/facebook/connect");
  check("thành viên không kết nối được", (r.headers.get("location") ?? "").includes("/login"), r.headers.get("location"));
  let loc = await oauth(o, "facebook");
  check("kết nối Facebook → 2 Fanpage", loc.includes("fb=ok") && loc.includes("n=2"), loc);
  loc = await oauth(o, "tiktok");
  check("kết nối TikTok", loc.includes("tt=ok"), loc);
  loc = await oauth(o, "facebook");
  check("kết nối lại không tạo trùng", loc.includes("n=2"));
  r = await o.req("GET", "/api/platforms");
  check("3 tài khoản, không lộ token", r.data.accounts.length === 3 && !JSON.stringify(r.data).includes("mock-page-token"), r.data);
  const [page1, page2] = r.data.accounts.filter((a) => a.platform === "facebook");
  const tiktok = r.data.accounts.find((a) => a.platform === "tiktok");
  r = await o.req("GET", `/api/creator/templates`);
  const fbTpl = r.data.templates.find((t) => t.platform === "Facebook");
  const ttTpl = r.data.templates.find((t) => t.platform === "TikTok");

  console.log("2. Chuẩn bị bài đã duyệt + media");
  const cid = await approvedContent(o, fbTpl, "Khai trương");
  const img = await upload(linh, "anh.png", "image/png", PNG, cid);
  const vid = await upload(linh, "clip.mp4", "video/mp4", MP4, cid);
  check("tải ảnh + video sau khi duyệt", !!img?.id && !!vid?.id);
  r = await o.req("GET", `/api/creator/contents/${cid}/publications`);
  check("có caption gợi ý không còn ký hiệu Markdown", r.status === 200 && r.data.suggestedCaption.length > 5 && !r.data.suggestedCaption.includes("##") && r.data.can.schedule, r.data);
  const caption = r.data.suggestedCaption;
  r = await linh.req("GET", `/api/creator/contents/${cid}/publications`);
  check("thành viên mặc định không lập lịch được", r.data.can.schedule === false);
  r = await linh.req("POST", `/api/creator/contents/${cid}/publications`, { targets: [{ accountId: page1.id, platform: "facebook" }], caption, when: iso(2 * H) });
  check("thành viên gọi lên lịch bị chặn", r.status === 403);
  const draft = await o.req("POST", "/api/creator/contents", { templateId: fbTpl.id, inputs: Object.fromEntries(fbTpl.fields.map((f) => [f.key, f.type === "select" ? f.options[0] : "x"])) });
  r = await o.req("POST", `/api/creator/contents/${draft.data.content.id}/publications`, { targets: [{ accountId: page1.id, platform: "facebook" }], caption: "x", when: "now" });
  check("bài chưa duyệt không đăng được", r.status === 409, r.data);

  console.log("3. Kiểm tra đầu vào");
  r = await o.req("POST", `/api/creator/contents/${cid}/publications`, { targets: [{ accountId: page1.id, platform: "facebook" }], caption, when: iso(-H) });
  check("giờ trong quá khứ bị từ chối", r.status === 400);
  r = await o.req("POST", `/api/creator/contents/${cid}/publications`, { targets: [{ accountId: page1.id, platform: "facebook" }], caption, when: iso(40 * 24 * H) });
  check("Facebook hẹn quá 30 ngày bị từ chối", r.status === 400, r.data);
  r = await o.req("POST", `/api/creator/contents/${cid}/publications`, { targets: [{ accountId: tiktok.id, platform: "tiktok", mode: "inbox" }], caption, assetIds: [img.id], when: "now" });
  check("gửi TikTok không có video bị từ chối", r.status === 400, r.data);
  r = await o.req("POST", `/api/creator/contents/${cid}/publications`, { targets: [{ accountId: tiktok.id, platform: "tiktok", mode: "manual" }], caption: "a".repeat(2300), when: iso(H) });
  check("caption TikTok quá 2.200 ký tự bị từ chối", r.status === 400, r.data);
  r = await o.req("POST", `/api/creator/contents/${cid}/publications`, { targets: [{ accountId: page1.id, platform: "facebook" }], caption, assetIds: ["00000000-0000-0000-0000-000000000000"], when: "now" });
  check("file không thuộc bài bị từ chối", r.status === 400);

  console.log("4. Facebook: hẹn giờ (Facebook tự đăng) và đăng ngay");
  r = await o.req("POST", `/api/creator/contents/${cid}/publications`, { targets: [{ accountId: page1.id, platform: "facebook" }], caption, assetIds: [img.id], when: iso(2 * H) });
  const fbSched = r.data.publications?.[0];
  check("hẹn giờ trên Facebook (native)", r.status === 200 && fbSched.status === "scheduled" && fbSched.nativeSchedule && fbSched.externalId, r.data);
  let st = mockState();
  const fbPost = st.fb.find((p) => p.id === fbSched.externalId);
  check("Facebook nhận bài ảnh có giờ hẹn", fbPost?.kind === "photo" && fbPost.scheduledAt > Date.now() && fbPost.message === caption, fbPost);
  r = await o.req("GET", `/api/creator/contents/${cid}`);
  check("content chuyển sang Đã lên lịch", r.data.content.status === "scheduled", r.data.content.status);
  r = await o.req("POST", `/api/creator/contents/${cid}/publications`, { targets: [{ accountId: page2.id, platform: "facebook" }], caption, when: "now" });
  check("đăng ngay lên Page 2", r.data.publications[0].status === "published" && r.data.publications[0].permalink, r.data);

  console.log("5. Link media có chữ ký cho Facebook tải file");
  const mediaUrl = fbPost.media[0];
  const m1 = await fetch(mediaUrl);
  check("tải được ảnh không cần đăng nhập", m1.status === 200 && Buffer.compare(Buffer.from(await m1.arrayBuffer()), PNG) === 0, m1.status);
  const m2 = await fetch(mediaUrl.slice(0, -3) + "abc");
  check("sửa chữ ký → bị chặn", m2.status === 403);

  console.log("6. TikTok: gửi bản nháp vào hộp thư và nhắc đăng tay");
  r = await o.req("POST", `/api/creator/contents/${cid}/publications`, { targets: [{ accountId: tiktok.id, platform: "tiktok", mode: "inbox" }], caption, assetIds: [vid.id], when: "now" });
  const ttInbox = r.data.publications?.[0];
  check("gửi video vào hộp thư TikTok", ttInbox?.status === "sent" && ttInbox.externalId, r.data);
  check("TikTok nhận đúng kích thước video", mockState().tt.some((t) => t.publishId === ttInbox.externalId && t.size === MP4.length));
  r = await o.req("POST", `/api/creator/contents/${cid}/publications`, { targets: [{ accountId: null, platform: "tiktok", mode: "manual" }], caption, assetIds: [vid.id], when: iso(H) });
  const ttManual = r.data.publications?.[0];
  check("nhắc đăng tay TikTok (không cần tài khoản)", ttManual?.status === "scheduled" && ttManual.mode === "manual", r.data);
  r = await linh.req("GET", "/api/publications");
  check("lịch: thành viên xem được, có việc chờ TikTok", r.status === 200 && r.data.items.length >= 4 && r.data.todo.some((t) => t.id === ttInbox.id), r.data);

  console.log("7. Đến giờ");
  r = await linh.req("GET", "/api/publish/tick");
  check("thành viên không gọi tick được", r.status === 401);
  const anon = await fetch(`${BASE}/api/publish/tick`);
  check("không xác thực → 401", anon.status === 401);
  const cron = await fetch(`${BASE}/api/publish/tick`, { headers: { Authorization: `Bearer ${process.env.CRON_SECRET}` } });
  check("Vercel Cron gọi tick được", cron.status === 200);
  r = await o.req("GET", `/api/publish/tick?now=${iso(3 * H)}`);
  check("tick lúc +3 giờ", r.status === 200 && r.data.due >= 2, r.data);
  r = await o.req("GET", `/api/creator/contents/${cid}/publications`);
  const byId = (id) => r.data.publications.find((p) => p.id === id);
  check("bài Facebook hẹn giờ → Đã đăng, có link", byId(fbSched.id).status === "published" && byId(fbSched.id).permalink, byId(fbSched.id));
  check("TikTok đăng tay → Cần đăng tay", byId(ttManual.id).status === "due", byId(ttManual.id));

  console.log("8. Đánh dấu đã đăng TikTok");
  r = await o.req("POST", `/api/publications/${ttManual.id}`, { action: "done", permalink: "https://evil.example/x" });
  check("link không phải tiktok.com bị từ chối", r.status === 400);
  r = await o.req("POST", `/api/publications/${ttManual.id}`, { action: "done", permalink: "https://www.tiktok.com/@chien/video/123" });
  check("đánh dấu đã đăng kèm link", r.status === 200 && r.data.publication.status === "published" && r.data.publication.permalink.includes("tiktok.com"), r.data);
  r = await o.req("POST", `/api/publications/${ttInbox.id}`, { action: "done" });
  check("bản nháp hộp thư → đã đăng", r.data.publication.status === "published");
  r = await o.req("GET", `/api/creator/contents/${cid}`);
  check("mọi nơi đã đăng → content Đã đăng", r.data.content.status === "published", r.data.content.status);

  console.log("9. Huỷ, đổi giờ, lỗi và thử lại");
  const c2 = await approvedContent(o, fbTpl, "Ưu đãi");
  r = await o.req("POST", `/api/creator/contents/${c2}/publications`, { targets: [{ accountId: page1.id, platform: "facebook" }], caption: "Ưu đãi cuối năm", when: iso(2 * H) });
  const p2 = r.data.publications[0];
  r = await o.req("POST", `/api/publications/${p2.id}`, { action: "reschedule", when: iso(5 * H) });
  check("đổi giờ: tạo lại bài hẹn mới", r.status === 200 && r.data.publication.externalId && r.data.publication.externalId !== p2.externalId, r.data);
  st = mockState();
  check("bài hẹn cũ trên Facebook đã bị xoá", st.fb.find((p) => p.id === p2.externalId).deleted === true);
  const p2b = r.data.publication;
  r = await o.req("POST", `/api/publications/${p2.id}`, { action: "cancel" });
  check("huỷ bài hẹn", r.data.publication.status === "canceled");
  check("bài hẹn trên Facebook bị xoá theo", mockState().fb.find((p) => p.id === p2b.externalId).deleted === true);
  r = await o.req("GET", `/api/creator/contents/${c2}`);
  check("huỷ hết → content về Đã duyệt", r.data.content.status === "approved", r.data.content.status);
  r = await o.req("POST", `/api/creator/contents/${c2}/publications`, { targets: [{ accountId: page1.id, platform: "facebook" }], caption: "Lỗi thử [fb-fail]", when: "now" });
  const pf = r.data.publications[0];
  check("Facebook từ chối → trạng thái Lỗi, có lý do", r.data.failed === 1 && pf.status === "failed" && pf.error.includes("từ chối"), r.data);
  r = await o.req("POST", `/api/publications/${pf.id}`, { action: "retry" });
  check("thử lại vẫn lỗi → ghi số lần thử", r.data.publication.status === "failed" && r.data.publication.attempts === 2, r.data);
  r = await o.req("POST", `/api/publications/${pf.id}`, { action: "done" });
  check("không đánh dấu tay bài Facebook", r.status === 409);

  console.log("10. Phân quyền lập lịch cho thành viên");
  await o.req("PATCH", "/api/members", { id: linhId, perms: { canSchedule: true, canUseAi: false, aiDailyQuota: 0 } });
  r = await linh.req("POST", `/api/creator/contents/${c2}/publications`, { targets: [{ accountId: page2.id, platform: "facebook" }], caption: "Linh lên lịch", when: iso(3 * H) });
  check("thành viên được cho phép thì lên lịch được", r.status === 200 && r.data.publications[0].status === "scheduled", r.data);
  r = await linh.req("PATCH", `/api/platforms/${page1.id}`, { active: false });
  check("thành viên không chỉnh tài khoản nền tảng", r.status === 403);

  console.log("11. Tắt / gỡ tài khoản, xoá bài");
  await o.req("PATCH", `/api/platforms/${page2.id}`, { active: false });
  r = await linh.req("GET", "/api/platforms");
  check("tài khoản tắt bị ẩn với thành viên", !r.data.accounts.some((a) => a.id === page2.id) && r.data.config === null, r.data);
  r = await o.req("POST", `/api/creator/contents/${c2}/publications`, { targets: [{ accountId: page2.id, platform: "facebook" }], caption: "x", when: "now" });
  check("không đăng lên tài khoản đang tắt", r.status === 400);
  await o.req("PATCH", `/api/platforms/${page2.id}`, { active: true });
  r = await o.req("DELETE", `/api/platforms/${page2.id}`);
  check("gỡ Page 2 → huỷ bài chưa đăng của Page đó", r.status === 200 && r.data.canceled === 1, r.data);
  const c3 = await approvedContent(o, ttTpl, "Xoá thử");
  r = await o.req("POST", `/api/creator/contents/${c3}/publications`, { targets: [{ accountId: page1.id, platform: "facebook" }], caption: "Sẽ xoá", when: iso(2 * H) });
  const ext3 = r.data.publications[0].externalId;
  r = await o.req("DELETE", `/api/creator/contents/${c3}`);
  check("xoá content → xoá luôn bài hẹn trên Facebook", r.status === 200 && mockState().fb.find((p) => p.id === ext3).deleted === true);

  console.log("12. Trang giao diện");
  for (const [c, p] of [[o, "/creator/calendar"], [linh, "/creator/calendar"], [o, `/creator/${cid}`], [o, "/settings?tab=connect"]]) {
    r = await c.req("GET", p);
    check(`mở ${p}`, r.status === 200, r.status);
  }
  r = await o.req("GET", "/api/audit");
  check("nhật ký có kết nối và lên lịch", JSON.stringify(r.data).includes("platform.connected") && JSON.stringify(r.data).includes("publish.scheduled"));

  if (process.env.DUMP_COOKIES) (await import("node:fs")).writeFileSync(process.env.DUMP_COOKIES, JSON.stringify({ owner: o.cookies, member: linh.cookies, cid, c2 }));
  console.log(`\nKết quả: ${result.pass} đạt, ${result.fail} lỗi`);
  process.exit(result.fail ? 1 : 0);
}
main().catch((e) => { console.error(e); process.exit(1); });
