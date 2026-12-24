import { and, asc, count, eq, gte, sql } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { cachedLimits, cachedSpending, dayStart } from "@/lib/ai/budget";
import { aiMock } from "@/lib/ai/claude";
import { aiMode, workerSeen } from "@/lib/ai/worker";
import { requireAuth } from "@/lib/auth/session";
import { route } from "@/lib/http";
import { TZ } from "@/lib/tz";

/** Số liệu cho thanh trạng thái cuối trang (chỉ chủ workspace). */
export const GET = route(async () => {
  await requireAuth({ owner: true });
  const u = schema.usageLogs, P = schema.publications;
  const since = dayStart();
  const [s, limits, mode, seen, areas, [last], [drafts], [review], [next], [failed]] = await Promise.all([
    cachedSpending(), cachedLimits(), aiMode(), workerSeen(),
    db.select({
      area: u.area, calls: count(), usd: sql<number>`coalesce(sum(${u.costUsd}),0)`,
      input: sql<number>`coalesce(sum(${u.inputTokens}),0)`, output: sql<number>`coalesce(sum(${u.outputTokens}),0)`,
    }).from(u).where(gte(u.createdAt, since)).groupBy(u.area),
    db.select({ model: u.model, at: u.createdAt }).from(u).orderBy(sql`${u.id} desc`).limit(1),
    db.select({ n: count() }).from(schema.codeEdits).where(eq(schema.codeEdits.status, "draft")),
    db.select({ n: count() }).from(schema.contents).where(eq(schema.contents.status, "in_review")),
    db.select({ at: P.scheduledAt, platform: P.platform }).from(P).where(and(eq(P.status, "scheduled"), gte(P.scheduledAt, new Date()))).orderBy(asc(P.scheduledAt)).limit(1),
    db.select({ n: count() }).from(P).where(eq(P.status, "failed")),
  ]);
  const byArea = areas.map((a) => ({ area: a.area, calls: Number(a.calls), usd: Number(a.usd), input: Number(a.input), output: Number(a.output) }));
  const sum = (k: "calls" | "input" | "output") => byArea.reduce((t, a) => t + a[k], 0);
  return {
    ai: { mode: aiMock() ? "mock" : mode, seenAt: seen?.at ?? null, host: seen?.host ?? null, hasKey: !!process.env.ANTHROPIC_API_KEY, lastModel: last?.model ?? null },
    today: { usd: s.day, limit: limits.dailyUsd, calls: sum("calls"), input: sum("input"), output: sum("output"), byArea },
    month: { usd: s.month, limit: limits.monthlyUsd },
    warnPct: limits.warnPct,
    overrideUntil: limits.overrideUntil && new Date(limits.overrideUntil) > new Date() ? limits.overrideUntil : null,
    drafts: Number(drafts.n), review: Number(review.n), failed: Number(failed.n), next: next ?? null,
    version: process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7) ?? null, tz: TZ,
  };
});
