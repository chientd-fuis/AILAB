import { requireAuth } from "@/lib/auth/session";
import { codeMock } from "@/lib/code/mock";
import { githubConfigured } from "@/lib/github";
import { route } from "@/lib/http";
import { vercelConfigured } from "@/lib/vercel";

export const GET = route(async () => {
  await requireAuth({ owner: true });
  return { github: githubConfigured(), vercel: vercelConfigured(), mock: codeMock() };
});
