import "server-only";
import { eq } from "drizzle-orm";
import { db, schema } from "../db";
import { HttpError } from "../http";
import type { Auth } from "../auth/session";

export const canSchedule = (u: Auth["user"]) => u.role === "owner" || !!u.perms?.canSchedule;
export function assertCanSchedule(u: Auth["user"]) {
  if (!canSchedule(u)) throw new HttpError(403, "Bạn chưa được chủ workspace cho phép lập lịch đăng bài");
}
export async function getPub(id: string) {
  if (!/^[0-9a-f-]{36}$/i.test(id)) throw new HttpError(404, "Không tìm thấy lần đăng");
  const [p] = await db.select().from(schema.publications).where(eq(schema.publications.id, id));
  if (!p) throw new HttpError(404, "Không tìm thấy lần đăng");
  return p;
}
