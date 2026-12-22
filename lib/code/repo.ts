import "server-only";
import { eq } from "drizzle-orm";
import { db, schema } from "../db";
import { HttpError } from "../http";
import * as gh from "../github";
import { listProjects, vercelConfigured } from "../vercel";

export type RepoRow = typeof schema.repos.$inferSelect;

export async function getRepoRow(id: string): Promise<RepoRow> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) throw new HttpError(404, "Không tìm thấy repo");
  const [r] = await db.select().from(schema.repos).where(eq(schema.repos.id, id));
  if (!r) throw new HttpError(404, "Không tìm thấy repo");
  return r;
}

/** Đường dẫn file hợp lệ: tương đối, không "..", không ký tự lạ. */
export function cleanPath(v: unknown): string {
  const p = String(v ?? "").trim().replace(/^\/+/, "");
  if (!p || p.length > 300 || p.endsWith("/") || p.split("/").some((s) => !s || s === "." || s === "..") || /[\0\\:*?"<>|]/.test(p))
    throw new HttpError(400, "Đường dẫn file không hợp lệ");
  if (/(^|\/)\.git(\/|$)/.test(p)) throw new HttpError(400, "Không sửa được thư mục .git");
  return p;
}

/** Tìm project Vercel nối với repo này (qua liên kết GitHub của Vercel). */
export async function findVercelProject(fullName: string) {
  if (!vercelConfigured()) return null;
  try {
    const ps = await listProjects();
    return ps.find((p) => p.repo?.toLowerCase() === fullName.toLowerCase()) ?? null;
  } catch {
    return null;
  }
}

/** Làm mới thông tin repo từ GitHub và lưu cache. */
export async function refreshRepo(r: RepoRow): Promise<RepoRow> {
  const info = await gh.getRepo(r.fullName);
  let prot = r.protected;
  try {
    prot = await gh.isProtected(info.fullName, info.defaultBranch);
  } catch {}
  const [u] = await db
    .update(schema.repos)
    .set({
      fullName: info.fullName,
      defaultBranch: info.defaultBranch,
      language: info.language,
      private: info.private,
      protected: prot,
      htmlUrl: info.htmlUrl,
      pushedAt: info.pushedAt ? new Date(info.pushedAt) : null,
      updatedAt: new Date(),
    })
    .where(eq(schema.repos.id, r.id))
    .returning();
  return u;
}
