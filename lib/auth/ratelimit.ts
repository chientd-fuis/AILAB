import "server-only";
import { eq, sql } from "drizzle-orm";
import { db, schema } from "../db";
import { HttpError } from "../http";

/** Cửa sổ cố định: tối đa `max` lần trong `windowSec` giây cho mỗi key. */
export async function rateLimit(key: string, max: number, windowSec: number) {
  const now = new Date();
  // Trong sql`` phải truyền chuỗi ISO (Date thô làm PGlite/postgres.js lỗi ERR_INVALID_ARG_TYPE)
  const cutoff = new Date(now.getTime() - windowSec * 1000).toISOString();
  const nowIso = now.toISOString();
  const [row] = await db
    .insert(schema.rateLimits)
    .values({ key, count: 1, windowStart: now })
    .onConflictDoUpdate({
      target: schema.rateLimits.key,
      set: {
        count: sql`case when ${schema.rateLimits.windowStart} < ${cutoff}::timestamptz then 1 else ${schema.rateLimits.count} + 1 end`,
        windowStart: sql`case when ${schema.rateLimits.windowStart} < ${cutoff}::timestamptz then ${nowIso}::timestamptz else ${schema.rateLimits.windowStart} end`,
      },
    })
    .returning();
  if (row.count > max) {
    throw new HttpError(429, "Thử quá nhiều lần, vui lòng đợi vài phút rồi thử lại.", "rate_limited");
  }
}

export async function resetRateLimit(key: string) {
  await db.delete(schema.rateLimits).where(eq(schema.rateLimits.key, key));
}
