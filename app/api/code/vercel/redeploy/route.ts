import { audit } from "@/lib/audit";
import { requireStepUp } from "@/lib/auth/session";
import { rateLimit } from "@/lib/auth/ratelimit";
import { body, route, str } from "@/lib/http";
import { redeploy } from "@/lib/vercel";

export const POST = route(async (req) => {
  const { user } = await requireStepUp({ owner: true });
  await rateLimit(`redeploy:${user.id}`, 20, 3600);
  const b = await body(req);
  const r = await redeploy(str(b.deploymentId, "lần deploy", 100));
  await audit(user.id, "code.redeploy", { from: b.deploymentId, to: r.id });
  return r;
});
