import { audit } from "@/lib/audit";
import { getLimits, saveLimits, spending } from "@/lib/ai/budget";
import { requireAuth, requireStepUp } from "@/lib/auth/session";
import { MODELS, type Limits } from "@/lib/defaults";
import { body, HttpError, route } from "@/lib/http";

export const GET = route(async () => {
  await requireAuth({ owner: true });
  const [limits, s] = await Promise.all([getLimits(), spending()]);
  return { limits, spending: { month: s.month, day: s.day }, models: MODELS };
});

const money = (v: unknown) => {
  if (v === null || v === "" || v === undefined) return null;
  const n = Number(v);
  if (!Number.isFinite(n) || n < 0 || n > 100000) throw new HttpError(400, "Giới hạn không hợp lệ");
  return Math.round(n * 100) / 100;
};

export const PUT = route(async (req) => {
  const { user } = await requireStepUp({ owner: true });
  const b = await body<Partial<Limits> & { overrideHours?: number }>(req);
  const cur = await getLimits();
  const next: Limits = {
    monthlyUsd: "monthlyUsd" in b ? money(b.monthlyUsd) : cur.monthlyUsd,
    dailyUsd: "dailyUsd" in b ? money(b.dailyUsd) : cur.dailyUsd,
    warnPct: b.warnPct != null ? Math.max(10, Math.min(99, Math.round(Number(b.warnPct)))) : cur.warnPct,
    maxTokensPerCall: b.maxTokensPerCall != null ? Math.max(256, Math.min(64000, Math.round(Number(b.maxTokensPerCall)))) : cur.maxTokensPerCall,
    codeMaxTokens: b.codeMaxTokens != null ? Math.max(1000, Math.min(64000, Math.round(Number(b.codeMaxTokens)))) : cur.codeMaxTokens,
    allowedModels: Array.isArray(b.allowedModels)
      ? b.allowedModels.filter((m) => MODELS.some((x) => x.id === m))
      : cur.allowedModels,
    overrideUntil:
      b.overrideHours != null
        ? Number(b.overrideHours) > 0
          ? new Date(Date.now() + Math.min(72, Number(b.overrideHours)) * 3600 * 1000).toISOString()
          : null
        : cur.overrideUntil ?? null,
  };
  if (!next.allowedModels.length) throw new HttpError(400, "Phải bật ít nhất một model");
  await saveLimits(next);
  await audit(user.id, "settings.limits_updated", next as unknown as Record<string, unknown>);
  return { limits: next };
});
