import "server-only";
import { eq } from "drizzle-orm";
import { db, schema } from "../db";
import { HttpError } from "../http";

/** Lấy và xoá mã trạng thái OAuth (dùng một lần). */
export async function takeChallenge(id: unknown, purpose: string) {
  if (typeof id !== "string") throw new HttpError(400, "Thiếu challengeId");
  const [row] = await db.delete(schema.authChallenges).where(eq(schema.authChallenges.id, id)).returning();
  if (!row || row.purpose !== purpose || row.expiresAt.getTime() < Date.now()) {
    throw new HttpError(400, "Phiên xác thực đã hết hạn, vui lòng thử lại");
  }
  return row;
}
