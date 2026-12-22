import { destroyCurrentSession, getAuth } from "@/lib/auth/session";
import { audit } from "@/lib/audit";
import { route } from "@/lib/http";

export const POST = route(async () => {
  const a = await getAuth();
  await destroyCurrentSession();
  if (a) await audit(a.user.id, "auth.logout");
  return { ok: true };
});
