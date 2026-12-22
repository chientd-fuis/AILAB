import { asc, sql } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { requireAuth } from "@/lib/auth/session";
import { route } from "@/lib/http";

// Danh sách skill kèm tỉ lệ "duyệt ngay lần đầu" của phiên bản hiện tại.
export const GET = route(async () => {
  await requireAuth({ owner: true });
  const skills = await db.select().from(schema.aiSkills).orderBy(asc(schema.aiSkills.createdAt));
  const e = schema.editSignals;
  const stats = await db
    .select({
      skillId: e.skillId,
      version: e.skillVersion,
      total: sql<number>`count(*)`,
      first: sql<number>`sum(case when ${e.firstPass} then 1 else 0 end)`,
    })
    .from(e)
    .groupBy(e.skillId, e.skillVersion);
  const pending = await db
    .select({ skillId: schema.skillLessons.skillId, n: sql<number>`count(*)` })
    .from(schema.skillLessons)
    .where(sql`${schema.skillLessons.status} = 'pending'`)
    .groupBy(schema.skillLessons.skillId);
  return {
    skills: skills.map((s) => {
      const st = stats.filter((x) => x.skillId === s.id);
      const all = st.reduce((a, x) => ({ total: a.total + Number(x.total), first: a.first + Number(x.first) }), { total: 0, first: 0 });
      const cur = st.find((x) => x.version === s.version);
      return {
        id: s.id, slug: s.slug, name: s.name, area: s.area, description: s.description, version: s.version,
        lessons: s.lessons.length, examples: s.examples.length,
        firstPassRate: all.total ? all.first / all.total : null,
        currentVersionRate: cur && Number(cur.total) ? Number(cur.first) / Number(cur.total) : null,
        signals: all.total,
        pendingLessons: Number(pending.find((p) => p.skillId === s.id)?.n ?? 0),
      };
    }),
  };
});
