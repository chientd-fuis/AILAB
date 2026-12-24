import { and, eq } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import { db, schema } from "@/lib/db";
import { audit } from "@/lib/audit";
import { requireAuth } from "@/lib/auth/session";
import { bumpSkill } from "@/lib/creator/ai";
import { body, HttpError, route } from "@/lib/http";

type Ctx = { params: Promise<{ id: string }> };
const MAX_LESSONS = 20;

// Duyệt bài học đề xuất: accept (có thể sửa chữ) hoặc reject. Không bài học nào tự vào skill.
export const PATCH = route<Ctx>(async (req, { params }) => {
  const { user } = await requireAuth({ owner: true });
  const skillId = (await params).id;
  const b = await body<{ lessonId?: string; action?: string; text?: string }>(req);
  const [l] = await db
    .select()
    .from(schema.skillLessons)
    .where(and(eq(schema.skillLessons.id, String(b.lessonId)), eq(schema.skillLessons.skillId, skillId), eq(schema.skillLessons.status, "pending")));
  if (!l) throw new HttpError(404, "Không tìm thấy bài học chờ duyệt");
  if (b.action === "reject") {
    await db.update(schema.skillLessons).set({ status: "rejected", decidedAt: new Date() }).where(eq(schema.skillLessons.id, l.id));
    return { ok: true };
  }
  if (b.action !== "accept") throw new HttpError(400, "action phải là accept hoặc reject");
  const [s] = await db.select().from(schema.aiSkills).where(eq(schema.aiSkills.id, skillId));
  if (!s) throw new HttpError(404, "Không tìm thấy skill");
  if (s.lessons.length >= MAX_LESSONS) throw new HttpError(400, "Skill đã có {n} bài học. Xoá hoặc gộp bớt trước khi thêm.", undefined, { n: MAX_LESSONS });
  const text = (typeof b.text === "string" && b.text.trim() ? b.text : l.text).trim().slice(0, 300);
  const lessons = [...s.lessons, { id: randomUUID(), text, evidence: l.evidence, addedAt: new Date().toISOString() }];
  const version = await bumpSkill(skillId, { lessons }, `Thêm bài học: ${text.slice(0, 80)}`, user.id);
  await db.update(schema.skillLessons).set({ status: "accepted", decidedAt: new Date() }).where(eq(schema.skillLessons.id, l.id));
  await audit(user.id, "creator.lesson_accepted", { skillId, version });
  return { ok: true, version };
});

// Xoá một bài học đang có trong skill → phiên bản mới.
export const DELETE = route<Ctx>(async (req, { params }) => {
  const { user } = await requireAuth({ owner: true });
  const skillId = (await params).id;
  const lessonId = new URL(req.url).searchParams.get("lessonId");
  const [s] = await db.select().from(schema.aiSkills).where(eq(schema.aiSkills.id, skillId));
  if (!s) throw new HttpError(404, "Không tìm thấy skill");
  const target = s.lessons.find((x) => x.id === lessonId);
  if (!target) throw new HttpError(404, "Không tìm thấy bài học");
  const version = await bumpSkill(skillId, { lessons: s.lessons.filter((x) => x.id !== lessonId) }, `Bỏ bài học: ${target.text.slice(0, 80)}`, user.id);
  return { ok: true, version };
});
