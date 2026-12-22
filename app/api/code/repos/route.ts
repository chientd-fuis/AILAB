import { asc, desc, eq, sql } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { audit } from "@/lib/audit";
import { requireAuth } from "@/lib/auth/session";
import { findVercelProject } from "@/lib/code/repo";
import * as gh from "@/lib/github";
import { body, HttpError, route, str } from "@/lib/http";

export const GET = route(async () => {
  await requireAuth({ owner: true });
  const rows = await db.select().from(schema.repos).orderBy(desc(schema.repos.pushedAt), asc(schema.repos.fullName));
  const counts = await db
    .select({ repoId: schema.codeCommits.repoId, n: sql<number>`count(*)`, last: sql<string>`max(${schema.codeCommits.createdAt})` })
    .from(schema.codeCommits)
    .groupBy(schema.codeCommits.repoId);
  const m = new Map(counts.map((c) => [c.repoId, c]));
  return { repos: rows.map((r) => ({ ...r, ailabCommits: Number(m.get(r.id)?.n ?? 0), lastAilabCommit: m.get(r.id)?.last ?? null })) };
});

export const POST = route(async (req) => {
  const { user } = await requireAuth({ owner: true });
  const b = await body(req);
  const fullName = str(b.fullName, "repo", 200);
  if (!/^[\w.-]+\/[\w.-]+$/.test(fullName)) throw new HttpError(400, "Tên repo phải có dạng owner/ten-repo");
  const [dup] = await db.select({ id: schema.repos.id }).from(schema.repos).where(sql`lower(${schema.repos.fullName}) = ${fullName.toLowerCase()}`);
  if (dup) throw new HttpError(409, "Repo này đã được thêm");
  const info = await gh.getRepo(fullName);
  let prot = false;
  try { prot = await gh.isProtected(info.fullName, info.defaultBranch); } catch {}
  const vp = await findVercelProject(info.fullName);
  const [row] = await db
    .insert(schema.repos)
    .values({
      fullName: info.fullName, defaultBranch: info.defaultBranch, language: info.language, private: info.private, protected: prot,
      htmlUrl: info.htmlUrl, pushedAt: info.pushedAt ? new Date(info.pushedAt) : null,
      vercelProjectId: vp?.id ?? null, vercelProjectName: vp?.name ?? null, addedBy: user.id,
    })
    .returning();
  await audit(user.id, "code.repo_added", { repo: row.fullName });
  return { repo: row };
});
