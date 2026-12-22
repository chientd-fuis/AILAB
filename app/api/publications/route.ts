import { and, asc, eq, gte, lt, ne } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { requireAuth } from "@/lib/auth/session";
import { HttpError, route } from "@/lib/http";
import { lazyTick } from "@/lib/publish/runner";

/** Lịch đăng: các lần đăng trong khoảng [from, to). Mọi thành viên xem được. */
export const GET = route(async (req) => {
  await requireAuth();
  await lazyTick();
  const u = new URL(req.url);
  const from = new Date(u.searchParams.get("from") || Date.now() - 7 * 86400e3);
  const to = new Date(u.searchParams.get("to") || Date.now() + 35 * 86400e3);
  if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime()) || to.getTime() - from.getTime() > 100 * 86400e3) throw new HttpError(400, "Khoảng thời gian không hợp lệ");
  const P = schema.publications, C = schema.contents, A = schema.platformAccounts;
  const rows = await db
    .select({
      id: P.id, contentId: P.contentId, platform: P.platform, mode: P.mode, status: P.status, scheduledAt: P.scheduledAt,
      publishedAt: P.publishedAt, permalink: P.permalink, error: P.error, title: C.title, accountName: A.name,
    })
    .from(P)
    .innerJoin(C, eq(C.id, P.contentId))
    .leftJoin(A, eq(A.id, P.accountId))
    .where(and(gte(P.scheduledAt, from), lt(P.scheduledAt, to), ne(P.status, "canceled")))
    .orderBy(asc(P.scheduledAt));
  const due = await db
    .select({ id: P.id, contentId: P.contentId, title: C.title, scheduledAt: P.scheduledAt, status: P.status, platform: P.platform })
    .from(P)
    .innerJoin(C, eq(C.id, P.contentId))
    .where(and(eq(P.platform, "tiktok"), eq(P.status, "due")))
    .orderBy(asc(P.scheduledAt));
  const sent = await db
    .select({ id: P.id, contentId: P.contentId, title: C.title, scheduledAt: P.scheduledAt, status: P.status, platform: P.platform })
    .from(P)
    .innerJoin(C, eq(C.id, P.contentId))
    .where(eq(P.status, "sent"))
    .orderBy(asc(P.scheduledAt));
  return { items: rows, todo: [...due, ...sent] };
});
