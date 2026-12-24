import { eq, and } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { audit } from "@/lib/audit";
import { requireStepUp } from "@/lib/auth/session";
import { getRepoRow } from "@/lib/code/repo";
import { putFile } from "@/lib/github";
import { body, HttpError, route } from "@/lib/http";
import { esc, notify } from "@/lib/telegram";

/**
 * Commit bản nháp thẳng vào nhánh mặc định.
 * Cần: xác nhận 2FA trong 10 phút gần nhất + gõ đúng tên repo.
 */
export const POST = route<{ params: Promise<{ id: string }> }>(async (req, { params }) => {
  const { user } = await requireStepUp({ owner: true });
  const id = (await params).id;
  if (!/^[0-9a-f-]{36}$/i.test(id)) throw new HttpError(404, "Không tìm thấy bản nháp");
  const [e] = await db.select().from(schema.codeEdits).where(eq(schema.codeEdits.id, id));
  if (!e) throw new HttpError(404, "Không tìm thấy bản nháp");
  if (e.status !== "draft") throw new HttpError(409, "Bản nháp này đã commit hoặc đã bỏ");
  const r = await getRepoRow(e.repoId);
  const b = await body(req);
  const shortName = r.fullName.split("/")[1];
  if (String(b.confirm ?? "").trim() !== shortName) throw new HttpError(400, "Gõ đúng tên repo \"{name}\" để xác nhận", "confirm", { name: shortName });
  if (r.protected) throw new HttpError(409, "Nhánh {branch} đang bật bảo vệ trên GitHub nên không commit thẳng được.", "protected", { branch: r.defaultBranch });
  if (e.original !== null && e.original === e.proposed) throw new HttpError(400, "Không có thay đổi nào để commit");

  const title = (typeof b.message === "string" && b.message.trim() ? b.message.trim() : `AILAB: ${e.instruction.split("\n")[0]}`).slice(0, 120);
  const message = `${title}\n\nYêu cầu: ${e.instruction.slice(0, 1500)}\nFile: ${e.path}\nTạo bởi AILAB (${e.model})`;

  // Khoá bản nháp trước để bấm 2 lần không tạo 2 commit.
  const [locked] = await db
    .update(schema.codeEdits)
    .set({ status: "committed" })
    .where(and(eq(schema.codeEdits.id, e.id), eq(schema.codeEdits.status, "draft")))
    .returning({ id: schema.codeEdits.id });
  if (!locked) throw new HttpError(409, "Bản nháp đang được commit");

  let res;
  try {
    res = await putFile(r.fullName, { path: e.path, content: e.proposed, message, branch: e.branch, sha: e.baseSha });
  } catch (err) {
    await db.update(schema.codeEdits).set({ status: "draft" }).where(eq(schema.codeEdits.id, e.id));
    throw err;
  }
  const [c] = await db
    .insert(schema.codeCommits)
    .values({
      repoId: r.id, editId: e.id, kind: "ai", path: e.path, branch: e.branch, sha: res.commitSha, parentSha: res.parentSha,
      blobShaAfter: res.blobSha, created: e.original === null, message: title, instruction: e.instruction, htmlUrl: res.htmlUrl, userId: user.id,
    })
    .returning();
  await db.update(schema.repos).set({ pushedAt: new Date() }).where(eq(schema.repos.id, r.id));
  await audit(user.id, "code.committed", { repo: r.fullName, path: e.path, sha: res.commitSha });
  await notify("owner", `💾 <b>Commit vào ${esc(r.fullName)}</b> (${esc(e.branch)})\n${esc(title)}\n<code>${esc(e.path)}</code>`);
  return { commit: c };
});
