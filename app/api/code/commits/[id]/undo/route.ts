import { and, eq, isNull } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { audit } from "@/lib/audit";
import { requireStepUp } from "@/lib/auth/session";
import { getRepoRow } from "@/lib/code/repo";
import { deleteFile, putFile, readFile } from "@/lib/github";
import { body, HttpError, route } from "@/lib/http";
import { esc, notify } from "@/lib/telegram";

/**
 * Hoàn tác: tạo commit mới đưa file về nội dung trước commit đó
 * (hoặc xoá file nếu commit đó tạo file mới). Không viết lại lịch sử git.
 */
export const POST = route<{ params: Promise<{ id: string }> }>(async (req, { params }) => {
  const { user } = await requireStepUp({ owner: true });
  const id = (await params).id;
  if (!/^[0-9a-f-]{36}$/i.test(id)) throw new HttpError(404, "Không tìm thấy commit");
  const [c] = await db.select().from(schema.codeCommits).where(eq(schema.codeCommits.id, id));
  if (!c) throw new HttpError(404, "Không tìm thấy commit");
  if (c.kind !== "ai") throw new HttpError(400, "Chỉ hoàn tác được commit sửa code, không hoàn tác một lần hoàn tác");
  if (c.undoneBy) throw new HttpError(409, "Commit này đã được hoàn tác");
  if (!c.parentSha) throw new HttpError(400, "Không biết trạng thái trước commit này");
  const r = await getRepoRow(c.repoId);
  if (r.protected) throw new HttpError(409, "Nhánh {branch} đang bật bảo vệ nên không commit được.", "protected", { branch: r.defaultBranch });
  const b = await body(req);

  const now = await readFile(r.fullName, c.path, c.branch);
  // File đã bị sửa tiếp sau commit này → hỏi lại trước khi ghi đè.
  if ((now?.sha ?? null) !== c.blobShaAfter && !b.force)
    throw new HttpError(409, "File đã thay đổi sau commit này. Hoàn tác sẽ ghi đè cả những thay đổi sau đó.", "changed_since");

  const message = `Hoàn tác: ${c.message}`.slice(0, 120) + `\n\nĐưa ${c.path} về trước commit ${c.sha.slice(0, 7)}.\nTạo bởi AILAB`;
  let res;
  if (c.created) {
    if (!now) throw new HttpError(409, "File đã bị xoá rồi");
    res = await deleteFile(r.fullName, { path: c.path, message, branch: c.branch, sha: now.sha });
  } else {
    const before = await readFile(r.fullName, c.path, c.parentSha);
    if (!before) throw new HttpError(409, "Không đọc được nội dung cũ của file");
    if (now?.content === before.content) throw new HttpError(409, "File đã giống bản trước rồi, không cần hoàn tác");
    res = await putFile(r.fullName, { path: c.path, content: before.content, message, branch: c.branch, sha: now?.sha ?? null });
  }
  const [u] = await db
    .insert(schema.codeCommits)
    .values({
      repoId: r.id, kind: "undo", path: c.path, branch: c.branch, sha: res.commitSha, parentSha: res.parentSha,
      blobShaAfter: res.blobSha, message: `Hoàn tác: ${c.message}`.slice(0, 120), undoOf: c.id, htmlUrl: res.htmlUrl, userId: user.id,
    })
    .returning();
  await db.update(schema.codeCommits).set({ undoneBy: u.id }).where(and(eq(schema.codeCommits.id, c.id), isNull(schema.codeCommits.undoneBy)));
  await audit(user.id, "code.undone", { repo: r.fullName, path: c.path, of: c.sha, sha: res.commitSha });
  await notify("owner", `↩️ <b>Hoàn tác trên ${esc(r.fullName)}</b>\n${esc(c.message)}\n<code>${esc(c.path)}</code>`);
  return { commit: u };
});
