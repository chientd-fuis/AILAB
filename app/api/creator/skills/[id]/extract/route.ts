import { db, schema } from "@/lib/db";
import { audit } from "@/lib/audit";
import { requireAuth } from "@/lib/auth/session";
import { extractLessons, getSkill } from "@/lib/creator/ai";
import { HttpError, route } from "@/lib/http";
import { notify } from "@/lib/telegram";

export const runtime = "nodejs";
export const maxDuration = 120;

// Claude đọc các chỉnh sửa gần đây và đề xuất bài học (chờ chủ duyệt).
export const POST = route<{ params: Promise<{ id: string }> }>(async (_req, { params }) => {
  const { user } = await requireAuth({ owner: true });
  const skill = await getSkill((await params).id);
  if (!skill) throw new HttpError(404, "Không tìm thấy skill");
  const r = await extractLessons(user.id, skill, "claude-sonnet-5-5");
  if (r.needed > 0) throw new HttpError(400, "Cần thêm {n} bài được duyệt nữa mới đủ dữ liệu rút bài học", undefined, { n: r.needed });
  if (r.lessons.length) {
    await db.insert(schema.skillLessons).values(r.lessons.map((l) => ({ skillId: skill.id, text: l.text, evidence: l.evidence })));
    await notify("owner", `🧠 ${r.lessons.length} bài học mới cho skill “${skill.name}” đang chờ bạn duyệt.`);
  }
  await audit(user.id, "creator.lessons_extracted", { skillId: skill.id, count: r.lessons.length, signals: r.used });
  return { created: r.lessons.length, signals: r.used };
});
