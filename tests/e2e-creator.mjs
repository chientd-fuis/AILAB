// Kiểm thử end-to-end GĐ2 (AI Creator) — chạy trên DB mới, server bật AI_MOCK=1 DRIVE_MOCK=1.
// Chạy: BASE=http://localhost:3000 OWNER_EMAIL=... OWNER_PASSWORD=... node tests/e2e-creator.mjs
import { addMember, BASE, check, result, setupOwner } from "./harness.mjs";

const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");

async function upload(c, name, mimeType, bytes) {
  let r = await c.req("POST", "/api/creator/uploads", { name, mimeType, size: bytes.length });
  if (r.status !== 200) return r;
  const put = await c.raw("PUT", r.data.uploadUrl, bytes, mimeType);
  if (put.status !== 200) return put;
  return c.req("POST", "/api/creator/assets", { driveFileId: put.data.id });
}

async function main() {
  const owner = await setupOwner();
  const { c: linh, id: linhId } = await addMember(owner, "Linh", "linh@example.com");
  check("chuẩn bị: chủ + thành viên", !!linhId);

  console.log("1. Mẫu và skill có sẵn");
  let r = await linh.req("GET", "/api/creator/templates");
  check("thành viên thấy 3 mẫu mặc định", r.status === 200 && r.data.templates.length === 3, r.data);
  check("thành viên không thấy prompt của mẫu", r.data.templates.every((t) => t.prompt === undefined), r.data.templates[0]);
  const tiktok = r.data.templates.find((t) => t.platform === "TikTok");
  r = await owner.req("GET", "/api/creator/skills");
  check("có 4 skill mặc định (3 Creator + 1 Code), bản v1", r.status === 200 && r.data.skills.length === 4 && r.data.skills.every((s) => s.version === 1), r.data);
  const videoSkill = r.data.skills.find((s) => s.slug === "video-script");
  r = await linh.req("GET", "/api/creator/skills");
  check("thành viên không xem được skill", r.status === 403);

  console.log("2. Thành viên tải ảnh lên (Drive giả lập)");
  r = await upload(linh, "san-pham.png", "image/png", PNG);
  check("tải ảnh lên và ghi nhận", r.status === 200 && r.data.asset?.id, r.data);
  const assetId = r.data.asset.id;
  r = await linh.req("POST", "/api/creator/uploads", { name: "virus.exe", mimeType: "application/x-msdownload", size: 100 });
  check("chặn loại file lạ", r.status === 400, r.data);
  r = await linh.req("POST", "/api/creator/uploads", { name: "to.png", mimeType: "image/png", size: 30 * 1024 * 1024 });
  check("chặn ảnh quá 25MB", r.status === 400, r.data);
  r = await linh.req("POST", "/api/creator/assets", { driveFileId: "khong-ton-tai" });
  check("không ghi nhận file không có thật", r.status >= 400, r.data);

  console.log("3. Thành viên tạo yêu cầu");
  r = await linh.req("POST", "/api/creator/contents", { templateId: tiktok.id, inputs: {} });
  check("thiếu ô bắt buộc bị từ chối", r.status === 400, r.data);
  const inputs = Object.fromEntries(tiktok.fields.map((f) => [f.key, f.type === "select" ? f.options[0] : f.type === "number" ? "30" : "Bánh chưng Tết"]));
  r = await linh.req("POST", "/api/creator/contents", { templateId: tiktok.id, inputs, assetIds: [assetId] });
  check("tạo yêu cầu, trạng thái chờ", r.status === 200 && r.data.content.status === "pending", r.data);
  const cid = r.data.content.id;
  r = await linh.req("GET", `/api/creator/contents/${cid}`);
  check("ảnh gắn vào yêu cầu", r.status === 200 && r.data.assets.length === 1, r.data);
  check("thành viên không được tạo bằng AI", r.data.can.generate === false && r.data.can.aiEdit === false, r.data.can);
  const file = await linh.raw("GET", `${BASE}${r.data.assets[0].url}`, undefined, "image/png", { "Content-Type": "" });
  check("xem lại ảnh qua proxy", file.status === 200 && Buffer.compare(Buffer.from(file.data), PNG) === 0, file.status);
  r = await linh.req("POST", `/api/creator/contents/${cid}/generate`, { variants: 3 });
  check("thành viên gọi generate bị chặn", r.status === 403, r.data);

  console.log("4. Chủ tạo 3 phương án bằng AI");
  r = await owner.req("POST", `/api/creator/contents/${cid}/generate`, { variants: 3 });
  check("tạo 3 phương án", r.status === 200 && r.data.versions.length === 3, r.data);
  check("phương án có cấu trúc kịch bản", r.data.versions[0].body.includes("## Kịch bản"), r.data.versions[0]?.body);
  check("ghi đúng skill và phiên bản", r.data.versions.every((v) => v.skillId === videoSkill.id && v.skillVersion === 1), r.data.versions[0]);
  const [v1, v2] = r.data.versions;
  r = await owner.req("PATCH", `/api/creator/contents/${cid}/versions`, { versionId: v2.id });
  check("chọn phương án 2", r.status === 200);
  r = await owner.req("POST", `/api/creator/contents/${cid}/versions`, { parentId: v2.id, body: v2.body + "\n\nCTA: Đặt ngay hôm nay." });
  check("sửa tay tạo bản mới", r.status === 200 && r.data.version.source === "manual" && r.data.version.parentId === v2.id, r.data);
  const manual = r.data.version;
  r = await owner.req("GET", "/api/usage");
  check("chi phí AI được ghi nhận", r.status === 200, r.data);

  console.log("5. Gửi duyệt, thành viên yêu cầu sửa");
  r = await owner.req("POST", `/api/creator/contents/${cid}/submit`, {});
  check("gửi duyệt", r.status === 200);
  r = await linh.req("POST", `/api/creator/contents/${cid}/review`, { decision: "changes_requested" });
  check("yêu cầu sửa phải có góp ý", r.status === 400, r.data);
  r = await linh.req("POST", `/api/creator/contents/${cid}/review`, { decision: "changes_requested", comment: "Hook dài quá, rút gọn" });
  check("thành viên yêu cầu sửa", r.status === 200 && r.data.status === "changes_requested", r.data);
  r = await linh.req("POST", `/api/creator/contents/${cid}/review`, { decision: "approved" });
  check("không duyệt được khi đã trả về", r.status >= 400 && r.status < 500, r.data);

  console.log("6. Quyền sửa bằng AI cho thành viên (hạn mức)");
  r = await owner.req("PATCH", "/api/members", { id: linhId, perms: { canUseAi: true, aiDailyQuota: 1 } });
  check("bật sửa AI, hạn mức 1 lượt/ngày", r.status === 200, r.data);
  r = await linh.req("GET", `/api/creator/contents/${cid}`);
  check("thành viên thấy còn 1 lượt", r.data.can.aiEdit === true && r.data.can.aiQuotaLeft === 1, r.data.can);
  r = await linh.req("POST", `/api/creator/contents/${cid}/ai-edit`, { instruction: "Rút gọn hook còn 1 câu" });
  check("thành viên sửa bằng AI", r.status === 200 && r.data.version.source === "ai_edit" && r.data.version.parentId === manual.id, r.data);
  r = await linh.req("POST", `/api/creator/contents/${cid}/ai-edit`, { instruction: "Thêm emoji" });
  check("hết lượt thì bị chặn", r.status === 429 || r.status === 403, r.data);
  r = await linh.req("POST", `/api/creator/contents/${cid}/versions`, { parentId: manual.id, body: "x" });
  check("thành viên không sửa tay được", r.status === 403, r.data);

  console.log("7. Duyệt và bài học");
  r = await owner.req("POST", `/api/creator/contents/${cid}/submit`, {});
  check("gửi duyệt lại", r.status === 200);
  r = await linh.req("POST", `/api/creator/contents/${cid}/comments`, { body: "Ổn rồi nhé" });
  check("bình luận", r.status === 200 && r.data.comment.name === "Linh", r.data);
  r = await linh.req("POST", `/api/creator/contents/${cid}/review`, { decision: "approved" });
  check("thành viên duyệt bài", r.status === 200 && r.data.status === "approved", r.data);
  r = await owner.req("POST", `/api/creator/contents/${cid}/generate`, { variants: 1 });
  check("bài đã duyệt bị khoá", r.status >= 400 && r.status < 500, r.data);
  r = await owner.req("GET", `/api/creator/skills/${videoSkill.id}`);
  check("ghi 1 tín hiệu chỉnh sửa", r.data.unusedSignals === 1, r.data.unusedSignals);
  r = await owner.req("POST", `/api/creator/skills/${videoSkill.id}/extract`, {});
  check("chưa đủ 3 bài thì chưa rút bài học", r.status === 400 && /Cần thêm 2 bài/.test(r.data.error), r.data);

  // Thêm 2 bài duyệt ngay lần đầu (chủ tự duyệt)
  for (const topic of ["Mứt Tết", "Giỏ quà"]) {
    r = await owner.req("POST", "/api/creator/contents", { templateId: tiktok.id, inputs: { ...inputs, [tiktok.fields[0].key]: topic } });
    const id = r.data.content.id;
    await owner.req("POST", `/api/creator/contents/${id}/generate`, { variants: 1 });
    await owner.req("POST", `/api/creator/contents/${id}/submit`, {});
    r = await owner.req("POST", `/api/creator/contents/${id}/review`, { decision: "approved" });
  }
  check("thêm 2 bài duyệt ngay", r.status === 200 && r.data.status === "approved", r.data);
  r = await owner.req("GET", "/api/creator/skills");
  const vs = r.data.skills.find((s) => s.id === videoSkill.id);
  check("tỉ lệ duyệt ngay = 2/3", Math.abs(vs.firstPassRate - 2 / 3) < 0.01, vs);
  r = await owner.req("GET", `/api/creator/skills/${videoSkill.id}`);
  check("bài duyệt ngay vào ví dụ mẫu", r.data.skill.examples.length === 2, r.data.skill.examples);
  r = await owner.req("POST", `/api/creator/skills/${videoSkill.id}/extract`, {});
  check("Claude đề xuất bài học từ 3 bài", r.status === 200 && r.data.created === 2 && r.data.signals === 3, r.data);
  r = await owner.req("GET", `/api/creator/skills/${videoSkill.id}`);
  check("bài học chờ duyệt, chưa vào skill", r.data.pendingLessons.length === 2 && r.data.skill.lessons.length === 0 && r.data.unusedSignals === 0, r.data);
  const [l1, l2] = r.data.pendingLessons;
  r = await owner.req("PATCH", `/api/creator/skills/${videoSkill.id}/lessons`, { lessonId: l1.id, action: "accept", text: "Hook dưới 8 chữ" });
  check("giữ bài học → skill lên v2", r.status === 200 && r.data.version === 2, r.data);
  r = await owner.req("PATCH", `/api/creator/skills/${videoSkill.id}/lessons`, { lessonId: l2.id, action: "reject" });
  check("bỏ bài học", r.status === 200);
  r = await owner.req("GET", `/api/creator/skills/${videoSkill.id}`);
  check("skill có bài học đã sửa", r.data.skill.lessons.length === 1 && r.data.skill.lessons[0].text === "Hook dưới 8 chữ" && r.data.versions.length === 2, r.data.skill);

  console.log("8. Phiên bản skill");
  r = await owner.req("PUT", `/api/creator/skills/${videoSkill.id}`, { instructions: "Viết kịch bản thật ngắn.", note: "Thử bản ngắn" });
  check("sửa hướng dẫn → v3", r.status === 200 && r.data.version === 3, r.data);
  r = await owner.req("PUT", `/api/creator/skills/${videoSkill.id}`, { instructions: "   " });
  check("không cho hướng dẫn rỗng", r.status === 400);
  r = await owner.req("POST", `/api/creator/skills/${videoSkill.id}/rollback`, { version: 1 });
  check("quay lại nội dung v1 → v4", r.status === 200 && r.data.version === 4, r.data);
  r = await owner.req("GET", `/api/creator/skills/${videoSkill.id}`);
  check("quay lại xoá bài học của v2", r.data.skill.lessons.length === 0 && !r.data.skill.instructions.startsWith("Viết kịch bản thật ngắn"), r.data.skill);
  r = await linh.req("POST", `/api/creator/skills/${videoSkill.id}/rollback`, { version: 2 });
  check("thành viên không quay lại được", r.status === 403);

  console.log("9. Quản lý mẫu");
  const tpl = { name: "Thread Threads", kind: "social_post", platform: "Facebook", description: "", fields: [{ key: "topic", label: "Chủ đề", type: "text", required: true }], prompt: "Viết bài {{platform}} về {{topic}}", model: "claude-haiku-5-5", skillId: null, skillVersion: null, active: true };
  r = await owner.req("POST", "/api/creator/templates", { ...tpl, fields: [{ key: "Bad Key!", label: "x", type: "text" }] });
  check("mã ô sai định dạng bị từ chối", r.status === 400, r.data);
  r = await owner.req("POST", "/api/creator/templates", { ...tpl, fields: [{ key: "platform", label: "x", type: "text" }] });
  check("không dùng mã 'platform' cho ô", r.status === 400, r.data);
  r = await owner.req("POST", "/api/creator/templates", tpl);
  check("tạo mẫu mới", r.status === 200 && r.data.template.id, r.data);
  const tid = r.data.template.id;
  r = await owner.req("POST", `/api/creator/templates/${tid}/test`, { inputs: { topic: "Khai trương" } });
  check("chạy thử mẫu", r.status === 200 && r.data.text.length > 10, r.data);
  r = await linh.req("POST", "/api/creator/templates", tpl);
  check("thành viên không tạo được mẫu", r.status === 403);
  r = await owner.req("PUT", `/api/creator/templates/${tid}`, { ...tpl, active: false });
  check("ẩn mẫu", r.status === 200 && r.data.template.active === false, r.data);
  r = await linh.req("GET", "/api/creator/templates");
  check("thành viên không thấy mẫu ẩn", !r.data.templates.some((t) => t.id === tid));
  r = await owner.req("DELETE", `/api/creator/templates/${tid}`);
  check("xoá hẳn mẫu chưa dùng", r.status === 200 && r.data.hidden === false, r.data);
  r = await owner.req("DELETE", `/api/creator/templates/${tiktok.id}`);
  check("mẫu đã dùng chỉ bị ẩn", r.status === 200 && r.data.hidden === true, r.data);

  console.log("10. Thư viện và quyền xoá");
  r = await linh.req("GET", "/api/creator/contents?status=approved");
  check("thành viên thấy mọi bài", r.status === 200 && r.data.contents.length === 3, r.data);
  r = await linh.req("GET", "/api/creator/contents?q=" + encodeURIComponent("Mứt"));
  check("tìm theo tiêu đề", r.data.contents.length === 1, r.data);
  r = await linh.req("DELETE", `/api/creator/contents/${cid}`);
  check("thành viên không xoá được bài", r.status === 403);
  r = await owner.req("GET", "/api/settings/drive");
  check("trạng thái Drive (giả lập)", r.status === 200 && r.data.mode === "mock", r.data);
  r = await linh.req("DELETE", `/api/creator/assets?id=${assetId}`);
  check("người tải lên xoá được ảnh", r.status === 200, r.data);
  r = await owner.req("GET", "/api/audit");
  check("nhật ký có hoạt động Creator", r.status === 200 && JSON.stringify(r.data).includes("creator."), Object.keys(r.data));

  console.log("11. Trang giao diện");
  for (const p of ["/creator", `/creator/${cid}`, "/creator/new", "/creator/templates", "/creator/skills"]) {
    r = await owner.req("GET", p);
    check(`chủ mở ${p}`, r.status === 200, r.status);
  }
  r = await linh.req("GET", "/creator/skills");
  check("thành viên mở /creator/skills bị chuyển hướng", r.status === 307 || r.status === 302 || (r.status === 200 && !String(r.data).includes("Lịch sử phiên bản")), r.status);

  if (process.env.DUMP_COOKIES) (await import("node:fs")).writeFileSync(process.env.DUMP_COOKIES, JSON.stringify({ owner: owner.cookies, member: linh.cookies, cid }));
  console.log(`\nKết quả: ${result.pass} đạt, ${result.fail} lỗi`);
  process.exit(result.fail ? 1 : 0);
}
main().catch((e) => { console.error(e); process.exit(1); });
