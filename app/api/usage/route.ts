import { desc, gte, sql } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { requireAuth } from "@/lib/auth/session";
import { route } from "@/lib/http";
import { TZ } from "@/lib/tz";

// Thống kê 30 ngày: theo ngày, theo model, theo mảng, theo người.
export const GET = route(async () => {
  await requireAuth({ owner: true });
  const since = new Date(Date.now() - 30 * 24 * 3600 * 1000);
  const u = schema.usageLogs;
  const day = sql<string>`to_char((${u.createdAt} at time zone ${sql.raw(`'${TZ.replace(/[^A-Za-z_\/+-]/g, "")}'`)}), 'YYYY-MM-DD')`;
  const sum = sql<number>`coalesce(sum(${u.costUsd}),0)`;
  const tokIn = sql<number>`coalesce(sum(${u.inputTokens}),0)`;
  const tokOut = sql<number>`coalesce(sum(${u.outputTokens}),0)`;
  const [byDay, byModel, byArea, byUser] = await Promise.all([
    db.select({ day, usd: sum, input: tokIn, output: tokOut }).from(u).where(gte(u.createdAt, since)).groupBy(day).orderBy(desc(day)),
    db.select({ model: u.model, usd: sum, calls: sql<number>`count(*)` }).from(u).where(gte(u.createdAt, since)).groupBy(u.model),
    db.select({ area: u.area, usd: sum, calls: sql<number>`count(*)` }).from(u).where(gte(u.createdAt, since)).groupBy(u.area),
    db
      .select({ userId: u.userId, name: schema.users.name, usd: sum, calls: sql<number>`count(*)` })
      .from(u)
      .leftJoin(schema.users, sql`${schema.users.id} = ${u.userId}`)
      .where(gte(u.createdAt, since))
      .groupBy(u.userId, schema.users.name),
  ]);
  const num = <T extends Record<string, unknown>>(rows: T[]) =>
    rows.map((r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, typeof v === "string" && /^-?\d+(\.\d+)?$/.test(v) && k !== "day" ? Number(v) : v])));
  return { byDay: num(byDay), byModel: num(byModel), byArea: num(byArea), byUser: num(byUser) };
});
