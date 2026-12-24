import { and, eq, inArray } from "drizzle-orm";
import { createHash } from "node:crypto";
import { db, schema } from "@/lib/db";
import { audit } from "@/lib/audit";
import { requireStepUp } from "@/lib/auth/session";
import { getRepoRow } from "@/lib/code/repo";
import { putFiles } from "@/lib/github";
import { body, HttpError, route } from "@/lib/http";
import { esc, notify } from "@/lib/telegram";

const blobSha = (s: string) => createHash("sha1").update(`blob ${Buffer.byteLength(s)}\0`).update(s).digest("hex");

/** Commit nhiều bản nháp của cùng một repo trong MỘT commit. Điều kiện giống commit một file: 2FA + gõ tên repo. */
export const POST = route(async (req) => {
  const { user } = await requireStepUp({ owner: true });
  const b = await body(req);
  const ids = Array.isArray(b.ids) ? [...new Set(b.ids.map(String))] : [];
  if (!ids.length || ids.length > 50 || ids.some((i) => !/^[0-9a-f-]{36}$/i.test(i))) throw new HttpError(400, "Danh sách bản nháp không hợp lệ");
  const E = schema.codeEdits;
  const edits = await db.select().from(E).where(inArray(E.id, ids));
  if (edits.length !== ids.length) throw new HttpError(404, "Không tìm thấy bản nháp");
  if (edits.some((e) => e.status !== "draft")) throw new HttpError(409, "Có bản nháp đã commit hoặc đã bỏ. Tải lại trang.");
  if (new Set(edits.map((e) => `${e.repoId}:${e.branch}`)).size > 1) throw new HttpError(400, "Các bản nháp phải cùng một repo và nhánh");
  if (new Set(edits.map((e) => e.path)).size !== edits.length) throw new HttpError(400, "Có hai bản nháp cho cùng một file");
  const r = await getRepoRow(edits[0].repoId);
  const shortName = r.fullName.split("/")[1];
  if (String(b.confirm ?? "").trim() !== shortName) throw new HttpError(400, "Gõ đúng tên repo \"{name}\" để xác nhận", "confirm", { name: shortName });
  if (r.protected) throw new HttpError(409, "Nhánh {branch} đang bật bảo vệ trên GitHub nên không commit thẳng được.", "protected", { branch: r.defaultBranch });

  const ask = edits[0].instruction;
  const title = (typeof b.message === "string" && b.message.trim() ? b.message.trim() : `AILAB: ${ask.split("\n")[0]}`).slice(0, 120);
  const message = `${title}\n\nYêu cầu: ${ask.slice(0, 1500)}\nFile:\n${edits.map((e) => `- ${e.path}`).join("\n")}\nTạo bởi AILAB (${edits[0].model})`;

  // Khoá trước để bấm 2 lần không tạo 2 commit.
  const unlock = (list: string[]) => list.length ? db.update(E).set({ status: "draft" }).where(inArray(E.id, list)) : null;
  const locked = (await db.update(E).set({ status: "committed" }).where(and(inArray(E.id, ids), eq(E.status, "draft"))).returning({ id: E.id })).map((x) => x.id);
  if (locked.length !== ids.length) { await unlock(locked); throw new HttpError(409, "Bản nháp đang được commit"); }

  let res;
  try {
    res = await putFiles(r.fullName, { files: edits.map((e) => ({ path: e.path, content: e.proposed, sha: e.baseSha })), message, branch: edits[0].branch });
  } catch (err) {
    await unlock(ids);
    throw err;
  }
  // Mỗi file một dòng lịch sử (cùng sha), để hoàn tác được từng file.
  const rows = await db
    .insert(schema.codeCommits)
    .values(edits.map((e) => ({
      repoId: r.id, editId: e.id, kind: "ai" as const, path: e.path, branch: e.branch, sha: res.commitSha, parentSha: res.parentSha,
      blobShaAfter: blobSha(e.proposed), created: e.original === null, message: title, instruction: e.instruction, htmlUrl: res.htmlUrl, userId: user.id,
    })))
    .returning();
  await db.update(schema.repos).set({ pushedAt: new Date() }).where(eq(schema.repos.id, r.id));
  await audit(user.id, "code.committed", { repo: r.fullName, files: edits.map((e) => e.path), sha: res.commitSha });
  await notify("owner", `💾 <b>Commit vào ${esc(r.fullName)}</b> (${esc(edits[0].branch)})\n${esc(title)}\n${edits.slice(0, 15).map((e) => `<code>${esc(e.path)}</code>`).join("\n")}`);
  return { commit: { sha: res.commitSha, htmlUrl: res.htmlUrl }, files: rows.length };
});
