import { audit } from "@/lib/audit";
import { requireAuth, requireStepUp } from "@/lib/auth/session";
import { disconnect, driveStatus, quota } from "@/lib/drive";
import { route } from "@/lib/http";

export const GET = route(async () => {
  await requireAuth({ owner: true });
  const s = await driveStatus();
  return { ...s, quota: s.connected ? await quota() : null };
});

export const DELETE = route(async () => {
  const { user } = await requireStepUp({ owner: true });
  await disconnect();
  await audit(user.id, "drive.disconnected");
  return { ok: true };
});
