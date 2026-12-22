// Kiểm thử end-to-end GĐ3 (Code) — DB mới, server bật AI_MOCK=1 CODE_MOCK=1 (CODE_MOCK_DIR trống).
// Chạy: BASE=http://localhost:3000 OWNER_EMAIL=... OWNER_PASSWORD=... node tests/e2e-code.mjs
import { addMember, check, result, setupOwner } from "./harness.mjs";

async function main() {
  const o = await setupOwner();
  const { c: linh } = await addMember(o, "Linh", "linh@example.com");

  console.log("1. Trạng thái và phân quyền");
  let r = await o.req("GET", "/api/code/status");
  check("chế độ giả lập bật", r.status === 200 && r.data.mock && r.data.github && r.data.vercel, r.data);
  r = await linh.req("GET", "/api/code/repos");
  check("thành viên không vào được mảng Code", r.status === 403);
  r = await o.req("GET", "/api/settings/limits");
  check("giới hạn token sửa code mặc định 32000", r.data.limits.codeMaxTokens === 32000, r.data.limits);

  console.log("2. Thêm repo");
  r = await o.req("GET", "/api/code/github/repos");
  check("liệt kê repo token được cấp", r.status === 200 && r.data.repos.length === 3 && r.data.repos.every((x) => !x.added), r.data);
  r = await o.req("POST", "/api/code/repos", { fullName: "khong hop le" });
  check("tên repo sai định dạng bị từ chối", r.status === 400);
  r = await o.req("POST", "/api/code/repos", { fullName: "chien/khong-co" });
  check("repo không tồn tại → 404", r.status === 404, r.data);
  r = await o.req("POST", "/api/code/repos", { fullName: "chien/ailab-demo" });
  check("thêm repo, tự nối Vercel", r.status === 200 && r.data.repo.defaultBranch === "main" && r.data.repo.vercelProjectId === "prj_demo", r.data);
  const demo = r.data.repo.id;
  r = await o.req("POST", "/api/code/repos", { fullName: "chien/ailab-demo" });
  check("không thêm trùng", r.status === 409);
  r = await o.req("POST", "/api/code/repos", { fullName: "chien/landing" });
  check("nhận ra nhánh master có bảo vệ", r.status === 200 && r.data.repo.defaultBranch === "master" && r.data.repo.protected === true, r.data);
  const landing = r.data.repo.id;
  r = await o.req("GET", "/api/code/github/repos");
  check("đánh dấu repo đã thêm", r.data.repos.filter((x) => x.added).length === 2);

  console.log("3. Đọc cây thư mục và file");
  r = await o.req("GET", `/api/code/repos/${demo}/tree`);
  check("đọc cây thư mục", r.status === 200 && r.data.files.some((f) => f.path === "src/utils/format.ts"), r.data);
  r = await o.req("GET", `/api/code/repos/${demo}/file?path=src/utils/format.ts`);
  check("mở file có nội dung và sha", r.status === 200 && r.data.content.includes("formatPrice") && r.data.sha && r.data.language === "TypeScript", r.data);
  const formatOrig = r.data.content;
  r = await o.req("GET", `/api/code/repos/${demo}/file?path=public/logo.png`);
  check("chặn mở file nhị phân", r.status === 415, r.data);
  r = await o.req("GET", `/api/code/repos/${demo}/file?path=../../etc/passwd`);
  check("chặn đường dẫn '..'", r.status === 400);
  r = await o.req("GET", `/api/code/repos/${demo}/file?path=.git/config`);
  check("chặn thư mục .git", r.status === 400);
  r = await o.req("GET", `/api/code/repos/${demo}/file?path=khong/co.ts`);
  check("file không có → 404", r.status === 404);

  console.log("4. Sửa bằng Claude → diff → commit");
  r = await o.req("POST", `/api/code/repos/${demo}/edit`, { path: "src/utils/format.ts", instruction: "Thêm xử lý số âm" });
  check("Claude tạo bản nháp", r.status === 200 && r.data.edit.status === "draft" && r.data.edit.proposed.includes("sửa bởi AILAB") && r.data.edit.original === formatOrig, r.data);
  check("bản nháp có tóm tắt và chi phí", !!r.data.edit.summary && r.data.edit.costUsd > 0, r.data.edit);
  const e1 = r.data.edit;
  r = await o.req("PATCH", `/api/code/edits/${e1.id}`, { proposed: e1.proposed + "// sửa tay\n" });
  check("sửa tay bản nháp", r.status === 200 && r.data.edit.proposed.endsWith("// sửa tay\n"));
  r = await o.req("GET", `/api/code/repos/${demo}`);
  check("tổng quan hiện bản nháp đang dở", r.data.drafts.length === 1 && r.data.commits.length >= 1, r.data.drafts);
  r = await o.req("POST", `/api/code/edits/${e1.id}/commit`, { message: "Xử lý số âm" });
  check("thiếu xác nhận tên repo bị từ chối", r.status === 400 && r.data.code === "confirm", r.data);
  r = await o.req("POST", `/api/code/edits/${e1.id}/commit`, { message: "Xử lý số âm", confirm: "landing" });
  check("gõ sai tên repo bị từ chối", r.status === 400);
  r = await linh.req("POST", `/api/code/edits/${e1.id}/commit`, { confirm: "ailab-demo" });
  check("thành viên không commit được", r.status === 403);
  r = await o.req("POST", `/api/code/edits/${e1.id}/commit`, { message: "Xử lý số âm", confirm: "ailab-demo" });
  check("commit thẳng vào main", r.status === 200 && r.data.commit.sha && r.data.commit.kind === "ai" && r.data.commit.parentSha, r.data);
  const c1 = r.data.commit;
  r = await o.req("POST", `/api/code/edits/${e1.id}/commit`, { confirm: "ailab-demo" });
  check("không commit một bản nháp hai lần", r.status === 409);
  r = await o.req("GET", `/api/code/repos/${demo}/file?path=src/utils/format.ts`);
  check("file trên GitHub đã đổi", r.data.content.endsWith("// sửa tay\n"), r.data.content);
  r = await o.req("GET", `/api/code/repos/${demo}`);
  check("commit hiện trong lịch sử, có yêu cầu gốc", r.data.ailabCommits[0]?.instruction === "Thêm xử lý số âm" && r.data.commits[0].sha === c1.sha && r.data.drafts.length === 0, r.data.ailabCommits);

  console.log("5. Deploy tự chạy sau commit");
  r = await o.req("GET", `/api/code/repos/${demo}/deploys`);
  check("Vercel có lần deploy cho commit mới", r.status === 200 && r.data.deployments[0].sha === c1.sha && r.data.deployments[0].state === "READY", r.data);
  const dep = r.data.deployments[0];
  r = await o.req("GET", `/api/code/repos/${demo}/actions`);
  check("Actions có lần chạy Deploy cho commit mới", r.data.runs.some((x) => x.sha === c1.sha && x.name === "Deploy"), r.data.runs);
  check("nhận ra workflow chạy tay được", r.data.workflows.find((w) => w.name === "Deploy").dispatchable && !r.data.workflows.find((w) => w.name === "Test").dispatchable, r.data.workflows);
  r = await o.req("POST", `/api/code/repos/${demo}/actions`, { workflowId: 102 });
  check("không chạy tay workflow thiếu workflow_dispatch", r.status === 400, r.data);
  r = await o.req("POST", `/api/code/repos/${demo}/actions`, { workflowId: 101 });
  check("chạy tay workflow Deploy", r.status === 200, r.data);
  r = await o.req("GET", `/api/code/repos/${demo}/actions`);
  check("lần chạy tay xuất hiện", r.data.runs[0].event === "workflow_dispatch" && r.data.runs[0].status === "queued", r.data.runs[0]);
  r = await o.req("POST", "/api/code/vercel/redeploy", { deploymentId: dep.id });
  check("redeploy", r.status === 200 && r.data.id !== dep.id, r.data);
  r = await o.req("GET", `/api/code/vercel/logs?id=${dep.id}`);
  check("xem log build", r.status === 200 && r.data.lines.length > 0, r.data);
  r = await o.req("GET", "/api/code/vercel/projects?latest=1");
  check("danh sách project Vercel kèm deploy mới nhất", r.data.projects[0].latest?.state === "READY", r.data);

  console.log("6. Chống ghi đè khi file đổi giữa chừng");
  r = await o.req("POST", `/api/code/repos/${demo}/edit`, { path: "src/index.ts", instruction: "Bản A" });
  const eA = r.data.edit;
  r = await o.req("POST", `/api/code/repos/${demo}/edit`, { path: "src/index.ts", instruction: "Bản B" });
  const eB = r.data.edit;
  r = await o.req("POST", `/api/code/edits/${eB.id}/commit`, { confirm: "ailab-demo" });
  check("commit bản B", r.status === 200);
  const cB = r.data.commit;
  r = await o.req("POST", `/api/code/edits/${eA.id}/commit`, { confirm: "ailab-demo" });
  check("bản A cũ bị chặn vì file đã đổi", r.status === 409 && r.data.code === "github_conflict", r.data);
  r = await o.req("GET", `/api/code/edits/${eA.id}`);
  check("bản A vẫn là nháp để sửa lại", r.data.edit.status === "draft");
  await o.req("DELETE", `/api/code/edits/${eA.id}`);
  r = await o.req("GET", `/api/code/edits/${eA.id}`);
  check("bỏ nháp", r.data.edit.status === "discarded");

  console.log("7. Hoàn tác");
  r = await o.req("POST", `/api/code/commits/${c1.id}/undo`, {});
  check("hoàn tác commit 1 → file về như cũ", r.status === 200 && r.data.commit.kind === "undo", r.data);
  const u1 = r.data.commit;
  r = await o.req("GET", `/api/code/repos/${demo}/file?path=src/utils/format.ts`);
  check("nội dung giống hệt trước khi sửa", r.data.content === formatOrig);
  r = await o.req("POST", `/api/code/commits/${c1.id}/undo`, {});
  check("không hoàn tác hai lần", r.status === 409);
  r = await o.req("POST", `/api/code/commits/${u1.id}/undo`, {});
  check("không hoàn tác một lần hoàn tác", r.status === 400);
  // File đổi tiếp sau commit → cần xác nhận
  r = await o.req("POST", `/api/code/repos/${demo}/edit`, { path: "src/index.ts", instruction: "Sửa tiếp" });
  await o.req("POST", `/api/code/edits/${r.data.edit.id}/commit`, { confirm: "ailab-demo" });
  r = await o.req("POST", `/api/code/commits/${cB.id}/undo`, {});
  check("file đổi sau commit → hỏi lại", r.status === 409 && r.data.code === "changed_since", r.data);
  r = await o.req("POST", `/api/code/commits/${cB.id}/undo`, { force: true });
  check("xác nhận thì hoàn tác được", r.status === 200, r.data);

  console.log("8. File mới");
  r = await o.req("POST", `/api/code/repos/${demo}/edit`, { path: "src/lib/slug.ts", instruction: "Viết hàm tạo slug" });
  check("Claude viết file mới", r.status === 200 && r.data.edit.original === null && r.data.edit.baseSha === null, r.data);
  r = await o.req("POST", `/api/code/edits/${r.data.edit.id}/commit`, { confirm: "ailab-demo" });
  check("commit file mới", r.status === 200 && r.data.commit.created === true, r.data);
  const cNew = r.data.commit;
  r = await o.req("GET", `/api/code/repos/${demo}/file?path=src/lib/slug.ts`);
  check("file mới có trên GitHub", r.status === 200);
  r = await o.req("POST", `/api/code/commits/${cNew.id}/undo`, {});
  check("hoàn tác file mới = xoá file", r.status === 200, r.data);
  r = await o.req("GET", `/api/code/repos/${demo}/file?path=src/lib/slug.ts`);
  check("file đã bị xoá", r.status === 404);

  console.log("9. Nhánh bảo vệ");
  r = await o.req("POST", `/api/code/repos/${landing}/edit`, { path: "index.html", instruction: "Đổi tiêu đề" });
  check("vẫn sửa nháp được trên repo bảo vệ", r.status === 200);
  r = await o.req("POST", `/api/code/edits/${r.data.edit.id}/commit`, { confirm: "landing" });
  check("không commit thẳng vào nhánh bảo vệ", r.status === 409 && r.data.code === "protected", r.data);

  console.log("10. Dán code, nối Vercel, gỡ repo");
  r = await o.req("POST", "/api/code/paste", { code: "function a(){return 1}", instruction: "đổi sang arrow function", language: "JavaScript" });
  check("chế độ dán code", r.status === 200 && r.data.content.includes("function a") && r.data.summary, r.data);
  r = await o.req("PATCH", `/api/code/repos/${demo}`, { vercelProjectId: null });
  check("bỏ nối Vercel", r.status === 200 && r.data.vercelProjectId === null);
  r = await o.req("GET", `/api/code/repos/${demo}/deploys`);
  check("bỏ nối thì không hiện deploy", r.data.linked === false);
  r = await o.req("PATCH", `/api/code/repos/${demo}`, { vercelProjectId: "prj_demo" });
  check("nối lại thủ công", r.status === 200 && r.data.vercelProjectName === "ailab-demo");
  r = await o.req("GET", "/api/usage");
  check("chi phí mảng Code được ghi", r.status === 200 && JSON.stringify(r.data).includes("code"), Object.keys(r.data));
  r = await o.req("GET", "/api/audit");
  check("nhật ký có commit và hoàn tác", JSON.stringify(r.data).includes("code.committed") && JSON.stringify(r.data).includes("code.undone"));

  console.log("11. Trang giao diện");
  for (const p of ["/code", `/code/${demo}`, "/code/paste"]) {
    r = await o.req("GET", p);
    check(`chủ mở ${p}`, r.status === 200, r.status);
  }
  r = await linh.req("GET", "/code");
  check("thành viên mở /code bị chuyển hướng", r.status === 307 || r.status === 302, r.status);

  r = await o.req("DELETE", `/api/code/repos/${landing}`);
  check("gỡ repo", r.status === 200);
  r = await o.req("GET", `/api/code/repos/${landing}`);
  check("repo đã gỡ không còn", r.status === 404);

  if (process.env.DUMP_COOKIES) (await import("node:fs")).writeFileSync(process.env.DUMP_COOKIES, JSON.stringify({ owner: o.cookies, demo }));
  console.log(`\nKết quả: ${result.pass} đạt, ${result.fail} lỗi`);
  process.exit(result.fail ? 1 : 0);
}
main().catch((e) => { console.error(e); process.exit(1); });
