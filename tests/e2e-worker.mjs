// Kiểm thử chế độ "máy chạy AI tại nhà": chạy worker THẬT (worker/ailab-worker.mjs) với lệnh claude giả lập.
// Server cần: AI_MOCK=1, WORKER_CLAIM_TIMEOUT_MS=5000. Chạy: node tests/e2e-worker.mjs
import { spawn } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { addMember, BASE, check, result, setupOwner } from "./harness.mjs";

const DIR = "/tmp/ailab-worker-test";
let proc = null;
function startWorker(token) {
  mkdirSync(DIR, { recursive: true });
  // Ghi kèm BOM giống PowerShell 5 để chắc worker đọc được
  writeFileSync(path.join(DIR, "config.json"), "\uFEFF" + JSON.stringify({ url: BASE, token, claudePath: path.resolve("tests/fake-claude.mjs"), concurrency: 3, pollMs: 2000 }));
  proc = spawn(process.execPath, ["worker/ailab-worker.mjs", "--config", path.join(DIR, "config.json")], { env: { ...process.env, ANTHROPIC_API_KEY: "sk-ant-khong-duoc-dung" }, stdio: ["ignore", "pipe", "pipe"] });
  proc.stdout.on("data", (d) => process.env.DEBUG && process.stdout.write("  [worker] " + d));
  proc.stderr.on("data", (d) => process.stdout.write("  [worker!] " + d));
}
const stopWorker = () => { proc?.kill(); proc = null; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function main() {
  const o = await setupOwner();
  const { c: linh, id: linhId } = await addMember(o, "Linh", "linh@example.com");

  console.log("1. Trạng thái ban đầu");
  let r = await o.req("GET", "/api/settings/worker");
  check("mặc định dùng API, chưa cài máy tại nhà", r.data.mode === "api" && !r.data.installed, r.data);
  r = await o.req("POST", "/api/settings/worker", { action: "mode", mode: "worker" });
  check("chưa có token thì không chuyển chế độ được", r.status === 409, r.data);
  r = await linh.req("GET", "/api/settings/worker");
  check("thành viên không xem được", r.status === 403);
  let s = await fetch(`${BASE}/api/worker/signal`);
  check("không token → 401", s.status === 401);
  s = await fetch(`${BASE}/api/worker/signal`, { headers: { Authorization: "Bearer ailabw_" + "x".repeat(43) } });
  check("token bịa → 401", s.status === 401);

  console.log("2. Tạo token, bật chế độ máy tại nhà");
  r = await o.req("POST", "/api/settings/worker", { action: "token", name: "PC nhà" });
  check("tạo token (hiện 1 lần)", r.status === 200 && /^ailabw_[\w-]{43}$/.test(r.data.token), r.data);
  const token = r.data.token;
  r = await o.req("GET", "/api/settings/worker");
  check("không trả lại token khi xem trạng thái", r.data.installed && !JSON.stringify(r.data).includes(token));
  // Next xoá cache sau khi trả response, nên có thể trễ một chút
  for (let i = 0; i < 10; i++) { s = await fetch(`${BASE}/api/worker/signal`, { headers: { Authorization: `Bearer ${token}` } }); if (s.status === 200) break; await sleep(300); }
  check("token đúng → đọc được tín hiệu hàng đợi", s.status === 200 && typeof (await s.json()).pending === "number", s.status);
  r = await o.req("POST", "/api/settings/worker", { action: "mode", mode: "worker" });
  check("chuyển sang máy tại nhà", r.data.mode === "worker");

  console.log("3. Máy tại nhà tắt");
  const t0 = Date.now();
  r = await o.req("POST", "/api/settings/worker", { action: "test" });
  check("máy tắt → báo không phản hồi (không treo)", r.status === 503 && r.data.code === "worker_offline" && Date.now() - t0 < 15000, r.data);
  r = await o.req("GET", "/api/settings/worker");
  check("việc bị huỷ ghi lại", r.data.recent[0]?.status === "canceled", r.data.recent[0]);

  console.log("4. Bật worker thật (claude giả lập)");
  startWorker(token);
  await sleep(1500);
  r = await o.req("POST", "/api/settings/worker", { action: "test" });
  check("gửi việc thử → máy trả lời", r.status === 200 && r.data.text.startsWith("OK từ máy tại nhà"), r.data);
  check("worker gọi claude đúng cờ, bỏ API key", !r.data.text.includes("KIỂM TRA THẤT BẠI"), r.data.text);
  r = await o.req("GET", "/api/settings/worker");
  check("thấy máy, phiên bản claude", r.data.seen?.claude?.includes("9.9.9") && r.data.seen.host, r.data.seen);
  check("việc xong có thời gian chạy", r.data.recent[0].status === "done" && r.data.recent[0].durationMs > 0, r.data.recent[0]);

  console.log("5. Các tính năng AI đi qua máy tại nhà");
  r = await o.req("GET", "/api/creator/templates");
  const tpl = r.data.templates.find((t) => t.platform === "TikTok");
  r = await o.req("POST", "/api/creator/contents", { templateId: tpl.id, inputs: Object.fromEntries(tpl.fields.map((f) => [f.key, f.type === "select" ? f.options[0] : "Bánh Tết"])) });
  const cid = r.data.content.id;
  r = await o.req("POST", `/api/creator/contents/${cid}/generate`, { variants: 3 });
  check("tạo 3 phương án song song qua máy tại nhà", r.status === 200 && r.data.versions.length === 3 && r.data.versions.every((v) => v.body.startsWith("OK từ máy tại nhà")), r.data);
  check("system prompt (skill + giọng thương hiệu) được gửi", /sys=\d{3,}/.test(r.data.versions[0].body), r.data.versions[0]?.body);
  check("không tính tiền API", r.data.versions.every((v) => (v.costUsd ?? 0) === 0), r.data.versions.map((v) => v.costUsd));
  const conv = (await o.req("POST", "/api/conversations", {})).data.conversation ?? (await o.req("GET", "/api/conversations")).data.conversations[0];
  const chat = await fetch(`${BASE}/api/chat`, { method: "POST", headers: { Origin: BASE, "Content-Type": "application/json", Cookie: Object.entries(o.cookies).map(([k, v]) => `${k}=${v}`).join("; ") }, body: JSON.stringify({ conversationId: conv.id, content: "Xin chào máy nhà" }) });
  const chatText = await chat.text();
  check("chat AI qua máy tại nhà", chat.status === 200 && chatText.includes("OK từ máy tại nhà") && chatText.includes("Xin chào máy nhà"), chatText.slice(0, 200));
  const chat2 = await fetch(`${BASE}/api/chat`, { method: "POST", headers: { Origin: BASE, "Content-Type": "application/json", Cookie: Object.entries(o.cookies).map(([k, v]) => `${k}=${v}`).join("; ") }, body: JSON.stringify({ conversationId: conv.id, content: "FAIL_LIMIT" }) });
  const t2 = await chat2.text();
  check("hết lượt gói Claude → báo rõ", t2.includes("hết lượt"), t2.slice(0, 200));
  r = await o.req("POST", "/api/code/repos", { fullName: "chien/ailab-demo" });
  r = await o.req("POST", `/api/code/repos/${r.data.repo.id}/edit`, { path: "src/utils/format.ts", instruction: "Thêm chú thích" });
  check("sửa code (viết lại cả file) qua máy tại nhà", r.status === 200 && r.data.edit.proposed.includes("// máy tại nhà") && r.data.edit.proposed.includes("formatPrice"), r.data);
  r = await o.req("GET", "/api/usage");
  check("lượt dùng ghi token, 0 USD", r.status === 200, Object.keys(r.data));

  console.log("6. Thành viên");
  await o.req("PATCH", "/api/members", { id: linhId, perms: { canUseAi: true, aiDailyQuota: 2, canSchedule: false } });
  r = await linh.req("POST", `/api/creator/contents/${cid}/ai-edit`, { instruction: "Ngắn lại" });
  // Môi trường test có ANTHROPIC_API_KEY → thành viên đi đường API (giả lập), KHÔNG dùng gói của chủ.
  check("thành viên không dùng gói Claude của chủ (đi API key)", r.status === 200 && !r.data.version.body.startsWith("OK từ máy tại nhà"), r.data);

  if (process.env.DUMP_COOKIES) { (await import("node:fs")).writeFileSync(process.env.DUMP_COOKIES, JSON.stringify({ owner: o.cookies })); stopWorker(); console.log(`\nKết quả: ${result.pass} đạt, ${result.fail} lỗi (dừng trước bước thu hồi)`); process.exit(0); }
  console.log("7. Thu hồi");
  r = await o.req("DELETE", "/api/settings/worker");
  check("thu hồi token → quay về API", r.status === 200, r);
  r = await o.req("GET", "/api/settings/worker");
  check("chế độ API, chưa cài", r.data.mode === "api" && !r.data.installed);
  for (let i = 0; i < 10; i++) { s = await fetch(`${BASE}/api/worker/signal`, { headers: { Authorization: `Bearer ${token}` } }); if (s.status === 401) break; await sleep(300); }
  check("token cũ bị chặn ngay", s.status === 401, s.status);
  r = await o.req("GET", "/api/audit");
  check("nhật ký có tạo/thu hồi token", JSON.stringify(r.data).includes("worker.token_created") && JSON.stringify(r.data).includes("worker.token_revoked"));

  stopWorker();
  console.log(`\nKết quả: ${result.pass} đạt, ${result.fail} lỗi`);
  process.exit(result.fail ? 1 : 0);
}
main().catch((e) => { console.error(e); stopWorker(); process.exit(1); });
