import "server-only";
import { revalidateTag, unstable_cache } from "next/cache";
import { and, count, eq, lt, sql } from "drizzle-orm";
import { db, schema } from "../db";
import { safeEqual, sha256 } from "../crypto";
import { appUrl, HttpError } from "../http";
import { createHmac } from "node:crypto";
import { recordUsage } from "./budget";

/**
 * Chế độ "máy chạy AI tại nhà": AILAB xếp việc vào hàng đợi, máy Windows của chủ
 * (Claude Code đăng nhập bằng gói Pro/Max) nhận việc, chạy `claude -p`, gửi kết quả về.
 *
 * Để Neon (database) được ngủ khi rảnh, máy tại nhà hỏi "có việc không?" qua một
 * endpoint dùng bộ nhớ đệm của Next (unstable_cache): chỉ chạm database khi hàng đợi thay đổi.
 */

export type AiMode = "api" | "worker";
type WorkerCfg = { tokenHash: string; name: string; createdAt: string } | null;
type Block = { type: "text"; text: string } | { type: "image"; source: unknown };
type Msg = { role: "user" | "assistant"; content: string | Block[] };

const J = schema.aiJobs;
const TAG_JOBS = "ai-jobs";
const TAG_CFG = "worker-config";
/** Máy tại nhà phải nhận việc trong khoảng này, không thì coi như đang tắt. */
const CLAIM_TIMEOUT_MS = Number(process.env.WORKER_CLAIM_TIMEOUT_MS || 60_000);
/** Tổng thời gian chờ tối đa trong một request (Vercel cho tối đa 300 giây). */
const TOTAL_TIMEOUT_MS = Number(process.env.WORKER_TOTAL_TIMEOUT_MS || 280_000);

async function getSetting<T>(key: string): Promise<T | null> {
  const [r] = await db.select().from(schema.settings).where(eq(schema.settings.key, key));
  return (r?.value as T) ?? null;
}
async function setSetting(key: string, value: unknown) {
  await db
    .insert(schema.settings)
    .values({ key, value })
    .onConflictDoUpdate({ target: schema.settings.key, set: { value, updatedAt: new Date() } });
}

export async function aiMode(): Promise<AiMode> {
  return ((await getSetting<{ mode: AiMode }>("ai:mode"))?.mode ?? "api") === "worker" ? "worker" : "api";
}
export async function setAiMode(mode: AiMode) {
  await setSetting("ai:mode", { mode });
}

/* ---------- Token của máy tại nhà ---------- */

const cachedCfg = unstable_cache(async (): Promise<WorkerCfg> => getSetting<WorkerCfg>("worker:config"), ["worker-config"], { tags: [TAG_CFG] });
export const workerConfig = () => getSetting<WorkerCfg>("worker:config");

export async function createWorkerToken(name: string) {
  const token = `ailabw_${Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString("base64url")}`;
  await setSetting("worker:config", { tokenHash: sha256(token), name, createdAt: new Date().toISOString() });
  revalidateTag(TAG_CFG);
  return token;
}
export async function revokeWorkerToken() {
  await db.delete(schema.settings).where(eq(schema.settings.key, "worker:config"));
  revalidateTag(TAG_CFG);
}

/** Kiểm tra header Authorization: Bearer <token> của máy tại nhà (không chạm DB khi đã có cache). */
export async function workerAuthorized(req: Request): Promise<boolean> {
  const m = (req.headers.get("authorization") || "").match(/^Bearer (ailabw_[A-Za-z0-9_-]{43})$/);
  if (!m) return false;
  const cfg = await cachedCfg();
  return !!cfg?.tokenHash && safeEqual(sha256(m[1]), cfg.tokenHash);
}

/* ---------- Tín hiệu "có việc" ---------- */

const cachedPending = unstable_cache(
  async () => {
    const [r] = await db.select({ n: count() }).from(J).where(eq(J.status, "queued"));
    return { pending: Number(r.n) };
  },
  ["ai-jobs-pending"],
  { tags: [TAG_JOBS] }
);
export const pendingSignal = () => cachedPending();
const touchQueue = () => {
  try { revalidateTag(TAG_JOBS); } catch {}
};

/**
 * Next chỉ xoá cache khi request kết thúc, mà request gửi việc còn đang chờ kết quả.
 * Nên gọi một request ngắn riêng (/api/worker/kick) để xoá cache "có việc" ngay lập tức.
 */
export const kickSecret = () => createHmac("sha256", "ailab-worker-kick").update(process.env.ENCRYPTION_KEY || "").digest("base64url");
export const revalidateJobs = () => revalidateTag(TAG_JOBS);
async function kick() {
  try {
    await fetch(`${appUrl()}/api/worker/kick`, { method: "POST", headers: { "x-ailab-kick": kickSecret() }, signal: AbortSignal.timeout(5000), cache: "no-store" });
  } catch (e) {
    console.error("worker kick", e);
  }
}

/* ---------- Phía máy tại nhà ---------- */

export async function markSeen(info: { host?: string; version?: string; claude?: string } = {}) {
  const prev = (await getSetting<Record<string, unknown>>("worker:seen")) ?? {};
  await setSetting("worker:seen", { ...prev, ...Object.fromEntries(Object.entries(info).filter(([, v]) => v)), at: new Date().toISOString() });
}

export async function claimJobs(worker: string, max: number) {
  // Việc chờ quá lâu (người dùng đã bỏ đi) thì huỷ, không chạy nữa.
  await db.update(J).set({ status: "canceled", error: "Hết thời gian chờ" }).where(and(eq(J.status, "queued"), lt(J.createdAt, new Date(Date.now() - TOTAL_TIMEOUT_MS))));
  const rows = await db.execute(sql`
    UPDATE ai_jobs SET status = 'running', claimed_at = now(), worker = ${worker}
    WHERE id IN (SELECT id FROM ai_jobs WHERE status = 'queued' ORDER BY created_at LIMIT ${Math.max(1, Math.min(max, 5))} FOR UPDATE SKIP LOCKED)
    RETURNING id, model, system, prompt, max_tokens, feature`);
  const list = ((rows as any).rows ?? rows) as { id: string; model: string; system: string | null; prompt: string; max_tokens: number; feature: string }[];
  touchQueue();
  await markSeen({ host: worker });
  return list.map((r) => ({ id: r.id, model: r.model, system: r.system, prompt: r.prompt, maxTokens: r.max_tokens, feature: r.feature }));
}

export async function finishJob(id: string, r: { text?: string; error?: string; inputTokens?: number; outputTokens?: number; durationMs?: number }) {
  const ok = typeof r.text === "string" && !r.error;
  const [u] = await db
    .update(J)
    .set({
      status: ok ? "done" : "failed",
      result: ok ? r.text!.slice(0, 1_000_000) : null,
      error: ok ? null : String(r.error || "Lỗi không rõ").slice(0, 2000),
      inputTokens: Math.max(0, Math.round(r.inputTokens ?? 0)),
      outputTokens: Math.max(0, Math.round(r.outputTokens ?? 0)),
      durationMs: r.durationMs ? Math.round(r.durationMs) : null,
      finishedAt: new Date(),
    })
    .where(and(eq(J.id, id), eq(J.status, "running")))
    .returning({ id: J.id });
  await markSeen();
  return !!u;
}

/* ---------- Phía AILAB: gửi việc và chờ ---------- */

/** Gộp lịch sử hội thoại thành 1 prompt cho `claude -p`. Ảnh không gửi được qua đường này. */
export function flatten(messages: Msg[]): string {
  const text = (m: Msg) => {
    if (typeof m.content === "string") return m.content;
    const imgs = m.content.filter((b) => b.type === "image").length;
    return m.content.map((b) => (b.type === "text" ? b.text : "")).join("\n") + (imgs ? `\n\n(Có ${imgs} ảnh đính kèm nhưng chế độ máy tại nhà chưa gửi được ảnh.)` : "");
  };
  const msgs = messages.filter((m) => text(m).trim());
  if (msgs.length === 1) return text(msgs[0]);
  const history = msgs.slice(0, -1).map((m) => `[${m.role === "user" ? "Người dùng" : "Claude"}]\n${text(m)}`).join("\n\n");
  return `<lich_su_hoi_thoai>\n${history}\n</lich_su_hoi_thoai>\n\nTin nhắn mới của người dùng (hãy trả lời tin này):\n${text(msgs.at(-1)!)}`;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function runViaWorker(o: { userId: string; area: string; feature: string; model: string; system?: string; messages: Msg[]; maxTokens: number }) {
  if (!(await workerConfig())?.tokenHash) throw new HttpError(409, "Chưa cài máy chạy AI tại nhà. Vào Cài đặt → Kết nối → Máy chạy AI tại nhà.", "worker_missing");
  const [job] = await db
    .insert(J)
    .values({ userId: o.userId, area: o.area, feature: o.feature, model: o.model, system: o.system ?? null, prompt: flatten(o.messages), maxTokens: o.maxTokens })
    .returning({ id: J.id });
  await kick();
  const start = Date.now();
  let wait = 400;
  for (;;) {
    await sleep(wait);
    wait = Math.min(wait + 300, 1500);
    const [j] = await db.select().from(J).where(eq(J.id, job.id));
    if (!j) throw new HttpError(500, "Mất việc AI trong hàng đợi");
    if (j.status === "done") {
      await recordUsage({ userId: o.userId, area: o.area, feature: o.feature, model: o.model, inputTokens: j.inputTokens, outputTokens: j.outputTokens, costUsd: 0 });
      return { text: j.result ?? "", inputTokens: j.inputTokens, outputTokens: j.outputTokens, costUsd: 0, truncated: false };
    }
    if (j.status === "failed") throw new HttpError(502, "Máy tại nhà báo lỗi: {error}", "worker_error", { error: j.error });
    const elapsed = Date.now() - start;
    const late = (j.status === "queued" && elapsed > CLAIM_TIMEOUT_MS) || elapsed > TOTAL_TIMEOUT_MS;
    if (late || j.status === "canceled") {
      await db.update(J).set({ status: "canceled", error: "Hết thời gian chờ" }).where(and(eq(J.id, job.id), sql`${J.status} in ('queued','running')`));
      touchQueue();
      if (j.status === "queued" || j.status === "canceled")
        throw new HttpError(503, "Máy chạy AI tại nhà không phản hồi. Kiểm tra máy đã bật, có mạng và AILAB Worker đang chạy.", "worker_offline");
      throw new HttpError(504, "Máy tại nhà chạy quá lâu, đã huỷ. Thử lại hoặc chia nhỏ yêu cầu.", "worker_timeout");
    }
  }
}

/** Đường đi cho một lần gọi AI: qua API hay qua máy tại nhà. */
export async function routeFor(userId: string): Promise<AiMode> {
  if ((await aiMode()) !== "worker") return "api";
  const [u] = await db.select({ role: schema.users.role }).from(schema.users).where(eq(schema.users.id, userId));
  if (u?.role === "owner") return "worker";
  // Gói subscription là của chủ: không cho người khác dùng chung.
  if (process.env.ANTHROPIC_API_KEY) return "api";
  throw new HttpError(403, "AILAB đang chạy AI bằng gói Claude của chủ workspace, nên thành viên chưa dùng AI được. Chủ có thể đặt thêm API key riêng cho thành viên.", "worker_owner_only");
}

export async function workerStatus() {
  const [cfg, seen, mode] = await Promise.all([workerConfig(), getSetting<{ at: string; host?: string; version?: string; claude?: string }>("worker:seen"), aiMode()]);
  const since = new Date(Date.now() - 7 * 86400e3).toISOString();
  const stats = await db
    .select({ status: J.status, n: count() })
    .from(J)
    .where(sql`${J.createdAt} >= ${since}::timestamptz`)
    .groupBy(J.status);
  const recent = await db
    .select({ id: J.id, status: J.status, feature: J.feature, model: J.model, error: J.error, durationMs: J.durationMs, createdAt: J.createdAt })
    .from(J)
    .orderBy(sql`${J.createdAt} desc`)
    .limit(10);
  return { mode, installed: !!cfg?.tokenHash, name: cfg?.name ?? null, createdAt: cfg?.createdAt ?? null, seen, stats: Object.fromEntries(stats.map((s) => [s.status, Number(s.n)])), recent, apiKeyForMembers: !!process.env.ANTHROPIC_API_KEY };
}

export const workerSeen = () => getSetting<{ at: string; host?: string }>("worker:seen");
