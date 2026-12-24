import { and, desc, eq } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { audit } from "@/lib/audit";
import { requireAuth } from "@/lib/auth/session";
import { getRepoRow, refreshRepo } from "@/lib/code/repo";
import * as gh from "@/lib/github";
import { body, HttpError, route } from "@/lib/http";
import { listProjects } from "@/lib/vercel";
import { getT } from "@/lib/i18n/server";

type Ctx = { params: Promise<{ id: string }> };

/** Tổng quan repo: làm mới thông tin, commit gần đây, commit do AILAB tạo, bản nháp đang dở. */
export const GET = route<Ctx>(async (_req, { params }) => {
  await requireAuth({ owner: true });
  let r = await getRepoRow((await params).id);
  let warning: string | null = null;
  try {
    r = await refreshRepo(r);
  } catch (e) {
    const { t } = await getT();
    const msg = e instanceof HttpError ? t(e.message, e.vars) : (e as Error).message;
    warning = t("Không làm mới được từ GitHub: {msg}", { msg });
  }
  const [commits, ailab, drafts] = await Promise.all([
    gh.listCommits(r.fullName, r.defaultBranch, 10).catch(() => []),
    db.select().from(schema.codeCommits).where(eq(schema.codeCommits.repoId, r.id)).orderBy(desc(schema.codeCommits.createdAt)).limit(50),
    db
      .select({ id: schema.codeEdits.id, path: schema.codeEdits.path, instruction: schema.codeEdits.instruction, createdAt: schema.codeEdits.createdAt })
      .from(schema.codeEdits)
      .where(and(eq(schema.codeEdits.repoId, r.id), eq(schema.codeEdits.status, "draft")))
      .orderBy(desc(schema.codeEdits.createdAt))
      .limit(10),
  ]);
  return { repo: r, warning, commits, ailabCommits: ailab, drafts };
});

/** Nối / bỏ nối project Vercel thủ công. */
export const PATCH = route<Ctx>(async (req, { params }) => {
  const { user } = await requireAuth({ owner: true });
  const r = await getRepoRow((await params).id);
  const b = await body(req);
  let id: string | null = null, name: string | null = null;
  if (b.vercelProjectId) {
    const p = (await listProjects()).find((x) => x.id === b.vercelProjectId);
    if (!p) throw new HttpError(404, "Không tìm thấy project Vercel");
    id = p.id; name = p.name;
  }
  await db.update(schema.repos).set({ vercelProjectId: id, vercelProjectName: name, updatedAt: new Date() }).where(eq(schema.repos.id, r.id));
  await audit(user.id, "code.repo_linked", { repo: r.fullName, vercel: name });
  return { ok: true, vercelProjectId: id, vercelProjectName: name };
});

/** Gỡ repo khỏi AILAB (không đụng tới repo trên GitHub). */
export const DELETE = route<Ctx>(async (_req, { params }) => {
  const { user } = await requireAuth({ owner: true });
  const r = await getRepoRow((await params).id);
  await db.delete(schema.repos).where(eq(schema.repos.id, r.id));
  await audit(user.id, "code.repo_removed", { repo: r.fullName });
  return { ok: true };
});
