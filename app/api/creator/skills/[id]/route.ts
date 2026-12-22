import { and, desc, eq, sql } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { audit } from "@/lib/audit";
import { requireAuth } from "@/lib/auth/session";
import { bumpSkill } from "@/lib/creator/ai";
import { isModel } from "@/lib/defaults";
import { body, HttpError, route } from "@/lib/http";

type Ctx = { params: Promise<{ id: string }> };

export const GET = route<Ctx>(async (_req, { params }) => {
  await requireAuth({ owner: true });
  const id = (await params).id;
  const [s] = await db.select().from(schema.aiSkills).where(eq(schema.aiSkills.id, id));
  if (!s) throw new HttpError(404, "Không tìm thấy skill");
  const e = schema.editSignals;
  const [versions, lessons, byVersion, [unused]] = await Promise.all([
    db
      .select({ version: schema.aiSkillVersions.version, note: schema.aiSkillVersions.note, createdAt: schema.aiSkillVersions.createdAt, lessons: schema.aiSkillVersions.lessons })
      .from(schema.aiSkillVersions).where(eq(schema.aiSkillVersions.skillId, id)).orderBy(desc(schema.aiSkillVersions.version)).limit(30),
    db.select().from(schema.skillLessons).where(and(eq(schema.skillLessons.skillId, id), eq(schema.skillLessons.status, "pending"))).orderBy(desc(schema.skillLessons.createdAt)),
    db
      .select({ version: e.skillVersion, total: sql<number>`count(*)`, first: sql<number>`sum(case when ${e.firstPass} then 1 else 0 end)` })
      .from(e).where(eq(e.skillId, id)).groupBy(e.skillVersion),
    db.select({ n: sql<number>`count(*)` }).from(e).where(and(s.slug === "brand-voice" ? undefined : eq(e.skillId, id), eq(e.usedForLessons, false))),
  ]);
  return {
    skill: s,
    versions: versions.map((v) => {
      const st = byVersion.find((x) => x.version === v.version);
      return { version: v.version, note: v.note, createdAt: v.createdAt, lessons: v.lessons.length, reviewed: Number(st?.total ?? 0), firstPassRate: st && Number(st.total) ? Number(st.first) / Number(st.total) : null };
    }),
    pendingLessons: lessons,
    unusedSignals: Number(unused?.n ?? 0),
  };
});

// Sửa hướng dẫn / mô tả / model → tạo phiên bản mới.
export const PUT = route<Ctx>(async (req, { params }) => {
  const { user } = await requireAuth({ owner: true });
  const id = (await params).id;
  const b = await body<{ instructions?: string; description?: string; model?: string | null; note?: string }>(req);
  if (typeof b.instructions === "string" && !b.instructions.trim()) throw new HttpError(400, "Hướng dẫn không được để trống");
  const version = await bumpSkill(
    id,
    {
      instructions: typeof b.instructions === "string" ? b.instructions.slice(0, 20000) : undefined,
      description: typeof b.description === "string" ? b.description.slice(0, 300) : undefined,
      model: b.model === null ? null : isModel(b.model) ? b.model : undefined,
    },
    typeof b.note === "string" && b.note.trim() ? b.note.trim().slice(0, 200) : "Sửa hướng dẫn",
    user.id
  );
  await audit(user.id, "creator.skill_updated", { id, version });
  return { version };
});
