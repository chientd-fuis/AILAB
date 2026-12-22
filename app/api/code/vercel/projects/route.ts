import { requireAuth } from "@/lib/auth/session";
import { route } from "@/lib/http";
import { listDeployments, listProjects, vercelConfigured } from "@/lib/vercel";

/** Mọi project Vercel kèm lần deploy mới nhất. */
export const GET = route(async (req) => {
  await requireAuth({ owner: true });
  if (!vercelConfigured()) return { configured: false, projects: [] };
  const ps = await listProjects();
  if (new URL(req.url).searchParams.get("latest") !== "1") return { configured: true, projects: ps };
  const withLatest = await Promise.all(ps.slice(0, 30).map(async (p) => ({ ...p, latest: (await listDeployments(p.id, 1).catch(() => []))[0] ?? null })));
  return { configured: true, projects: withLatest };
});
