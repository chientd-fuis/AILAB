import { requireAuth } from "@/lib/auth/session";
import { getRepoRow } from "@/lib/code/repo";
import { getTree } from "@/lib/github";
import { route } from "@/lib/http";

export const GET = route<{ params: Promise<{ id: string }> }>(async (_req, { params }) => {
  await requireAuth({ owner: true });
  const r = await getRepoRow((await params).id);
  return { branch: r.defaultBranch, ...(await getTree(r.fullName, r.defaultBranch)) };
});
