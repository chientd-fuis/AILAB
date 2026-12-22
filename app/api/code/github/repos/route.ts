import { db, schema } from "@/lib/db";
import { requireAuth } from "@/lib/auth/session";
import { listRepos } from "@/lib/github";
import { route } from "@/lib/http";

/** Repo mà token GitHub được cấp quyền, kèm cờ đã thêm vào AILAB chưa. */
export const GET = route(async () => {
  await requireAuth({ owner: true });
  const [all, added] = await Promise.all([listRepos(), db.select({ fullName: schema.repos.fullName }).from(schema.repos)]);
  const set = new Set(added.map((a) => a.fullName.toLowerCase()));
  return { repos: all.map((r) => ({ ...r, added: set.has(r.fullName.toLowerCase()) })) };
});
