import { audit } from "@/lib/audit";
import { requireAuth, requireStepUp } from "@/lib/auth/session";
import { completeClaude } from "@/lib/ai/claude";
import { createWorkerToken, revokeWorkerToken, setAiMode, workerConfig, workerStatus } from "@/lib/ai/worker";
import { DEFAULT_MODEL } from "@/lib/defaults";
import { appUrl, body, HttpError, route } from "@/lib/http";

export const maxDuration = 300;

export const GET = route(async () => {
  await requireAuth({ owner: true });
  return { ...(await workerStatus()), appUrl: appUrl() };
});

/**
 * action: "token" (tạo token mới, hiện 1 lần) | "mode" (api | worker) | "test" (gửi 1 việc thử)
 */
export const POST = route(async (req) => {
  const b = await body(req);
  if (b.action === "test") {
    const { user } = await requireAuth({ owner: true });
    const t0 = Date.now();
    const r = await completeClaude({ userId: user.id, area: "system", feature: "worker_test", model: DEFAULT_MODEL, messages: [{ role: "user", content: "Trả lời đúng một từ: OK" }], maxTokens: 50 });
    return { text: r.text, ms: Date.now() - t0 };
  }
  const { user } = await requireStepUp({ owner: true });
  if (b.action === "token") {
    const name = typeof b.name === "string" && b.name.trim() ? b.name.trim().slice(0, 40) : "Máy Windows";
    const token = await createWorkerToken(name);
    await audit(user.id, "worker.token_created", { name });
    return { token, appUrl: appUrl() };
  }
  if (b.action === "mode") {
    const mode = b.mode === "worker" ? "worker" : "api";
    if (mode === "worker" && !(await workerConfig())?.tokenHash) throw new HttpError(409, "Cài máy tại nhà (tạo token) trước khi chuyển chế độ");
    await setAiMode(mode);
    await audit(user.id, "worker.mode", { mode });
    return { mode };
  }
  throw new HttpError(400, "action không hợp lệ");
});

/** Thu hồi token: máy tại nhà cũ không nhận việc được nữa, chế độ quay về API. */
export const DELETE = route(async () => {
  const { user } = await requireStepUp({ owner: true });
  await revokeWorkerToken();
  await setAiMode("api");
  await audit(user.id, "worker.token_revoked", {});
  return { ok: true };
});
