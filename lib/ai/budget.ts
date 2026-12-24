import "server-only";
import { and, eq, gte, sql } from "drizzle-orm";
import { revalidateTag, unstable_cache } from "next/cache";
import { db, schema } from "../db";
import { DEFAULT_LIMITS, type Limits } from "../defaults";
import { HttpError } from "../http";
import { notify } from "../telegram";

import { tzOffsetMs } from "../tz";

// Mốc ngày/tháng tính theo múi giờ APP_TIMEZONE
function periodStarts(now = new Date()) {
  const TZ_OFFSET_MS = tzOffsetMs(now);
  const local = new Date(now.getTime() + TZ_OFFSET_MS);
  const day = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate()) - TZ_OFFSET_MS;
  const month = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), 1) - TZ_OFFSET_MS;
  const dayKey = local.toISOString().slice(0, 10);
  return { day: new Date(day), month: new Date(month), dayKey, monthKey: dayKey.slice(0, 7) };
}

/** Mốc đầu ngày hiện tại theo APP_TIMEZONE. */
export const dayStart = () => periodStarts().day;

export async function getLimits(): Promise<Limits> {
  const [row] = await db.select().from(schema.settings).where(eq(schema.settings.key, "limits"));
  return { ...DEFAULT_LIMITS, ...((row?.value as Partial<Limits>) ?? {}) };
}

export async function saveLimits(l: Limits) {
  await db
    .insert(schema.settings)
    .values({ key: "limits", value: l })
    .onConflictDoUpdate({ target: schema.settings.key, set: { value: l, updatedAt: new Date() } });
  bust(TAG_LIMITS);
}

/* ---------- Bản lưu tạm để hiển thị (Nav, thanh trạng thái, Tổng quan) ----------
 * Không cộng lại chi phí ở mỗi lần chuyển trang: giữ tối đa 60 giây, ghi log dùng AI hoặc đổi giới hạn thì làm mới ngay.
 * Chặn chi phí (assertBudget) vẫn đọc số thật, không qua bản lưu tạm. */
const TAG_USAGE = "usage", TAG_LIMITS = "limits";
function bust(tag: string) {
  try { revalidateTag(tag); } catch { /* ngoài request (script): bỏ qua */ }
}
export const cachedSpending = unstable_cache(() => spending(), ["spending"], { revalidate: 60, tags: [TAG_USAGE] });
export const cachedLimits = unstable_cache(() => getLimits(), ["limits"], { revalidate: 60, tags: [TAG_LIMITS] });

async function spentSince(from: Date, userId?: string) {
  const [r] = await db
    .select({ usd: sql<number>`coalesce(sum(${schema.usageLogs.costUsd}), 0)` })
    .from(schema.usageLogs)
    .where(userId ? and(gte(schema.usageLogs.createdAt, from), eq(schema.usageLogs.userId, userId)) : gte(schema.usageLogs.createdAt, from));
  return Number(r?.usd ?? 0);
}

export async function spending() {
  const p = periodStarts();
  const [month, day] = await Promise.all([spentSince(p.month), spentSince(p.day)]);
  return { month, day, dayKey: p.dayKey, monthKey: p.monthKey };
}

/** Gọi TRƯỚC mỗi lần gọi Claude. Ném lỗi 402 nếu đã chạm giới hạn. */
export async function assertBudget(model: string) {
  const limits = await getLimits();
  if (!limits.allowedModels.includes(model)) throw new HttpError(400, "Model này đang bị tắt trong Cài đặt chung");
  const overridden = limits.overrideUntil && new Date(limits.overrideUntil).getTime() > Date.now();
  if (overridden) return limits;
  const s = await spending();
  if (limits.monthlyUsd != null && s.month >= limits.monthlyUsd)
    throw new HttpError(402, "Đã chạm giới hạn tháng (${limit}). Chủ workspace có thể mở tạm trong Cài đặt chung.", "budget_month", { limit: limits.monthlyUsd });
  if (limits.dailyUsd != null && s.day >= limits.dailyUsd)
    throw new HttpError(402, "Đã chạm giới hạn ngày (${limit}).", "budget_day", { limit: limits.dailyUsd });
  return limits;
}

export async function priceOf(model: string) {
  const [p] = await db.select().from(schema.modelPrices).where(eq(schema.modelPrices.model, model));
  return p ?? { inputPerMTok: 0, outputPerMTok: 0, verified: false };
}

/** Gọi SAU khi có số token thật: ghi log, gửi cảnh báo khi vượt ngưỡng (một lần mỗi kỳ). */
export async function recordUsage(input: {
  userId: string | null;
  area: string;
  feature: string;
  model: string;
  inputTokens: number;
  outputTokens: number;
  /** Chạy qua máy tại nhà (gói subscription) thì không tính tiền API: truyền 0. */
  costUsd?: number;
}) {
  const p = await priceOf(input.model);
  const costUsd = input.costUsd ?? (input.inputTokens * p.inputPerMTok + input.outputTokens * p.outputPerMTok) / 1_000_000;
  const { costUsd: _ignored, ...row } = input;
  await db.insert(schema.usageLogs).values({ ...row, costUsd });
  bust(TAG_USAGE);
  await maybeWarn();
  return costUsd;
}

async function maybeWarn() {
  const limits = await getLimits();
  const s = await spending();
  const checks: [string, number | null, number, string][] = [
    ["month", limits.monthlyUsd, s.month, s.monthKey],
    ["day", limits.dailyUsd, s.day, s.dayKey],
  ];
  for (const [kind, limit, spent, period] of checks) {
    if (limit == null || limit <= 0) continue;
    const pct = (spent / limit) * 100;
    const level = pct >= 100 ? 100 : pct >= limits.warnPct ? limits.warnPct : 0;
    if (!level) continue;
    const key = `alert:${kind}:${period}:${level}`;
    const inserted = await db.insert(schema.settings).values({ key, value: true }).onConflictDoNothing().returning();
    if (!inserted.length) continue;
    const label = kind === "month" ? "tháng" : "ngày";
    await notify(
      "owner",
      level >= 100
        ? `⛔ <b>Đã chạm giới hạn chi phí ${label}</b>: $${spent.toFixed(2)} / $${limit}. AILAB tạm chặn gọi Claude.`
        : `⚠️ <b>Chi phí ${label} đã ${Math.round(pct)}%</b>: $${spent.toFixed(2)} / $${limit}.`
    );
  }
}
