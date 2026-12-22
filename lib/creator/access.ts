import "server-only";
import { and, count, eq, gte } from "drizzle-orm";
import { db, schema } from "../db";
import type { User } from "../db/schema";
import { dayStart } from "../ai/budget";
import { HttpError } from "../http";

export async function getContent(id: string) {
  const [c] = await db.select().from(schema.contents).where(eq(schema.contents.id, id));
  if (!c) throw new HttpError(404, "Không tìm thấy bài");
  return c;
}

/** Số lượt "sửa bằng AI" còn lại hôm nay. Chủ: không giới hạn (null). */
export async function aiQuotaLeft(user: User): Promise<number | null> {
  if (user.role === "owner") return null;
  if (!user.perms?.canUseAi) return 0;
  const [{ n }] = await db
    .select({ n: count() })
    .from(schema.usageLogs)
    .where(and(eq(schema.usageLogs.userId, user.id), eq(schema.usageLogs.feature, "ai_edit"), gte(schema.usageLogs.createdAt, dayStart())));
  return Math.max(0, (user.perms.aiDailyQuota ?? 0) - n);
}

export async function assertCanAiEdit(user: User) {
  if (user.role === "owner") return;
  if (!user.perms?.canUseAi) throw new HttpError(403, "Bạn chưa được chủ workspace bật quyền sửa bằng AI");
  const left = await aiQuotaLeft(user);
  if (!left) throw new HttpError(429, "Đã hết lượt sửa bằng AI hôm nay", "ai_quota");
}

export const LOCKED: string[] = ["approved", "scheduled", "published"];
