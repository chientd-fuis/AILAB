import { requireAuth } from "@/lib/auth/session";
import { getRepoRow } from "@/lib/code/repo";
import { route } from "@/lib/http";
import { listDeployments, vercelConfigured } from "@/lib/vercel";

export const GET = route<{ params: Promise<{ id: string }> }>(async (_req, { params }) => {
  await requireAuth({ owner: true });
  const r = await getRepoRow((await params).id);
  if (!vercelConfigured()) return { configured: false, deployments: [] };
  if (!r.vercelProjectId) return { configured: true, linked: false, deployments: [] };
  return { configured: true, linked: true, project: { id: r.vercelProjectId, name: r.vercelProjectName }, deployments: await listDeployments(r.vercelProjectId, 10) };
});
