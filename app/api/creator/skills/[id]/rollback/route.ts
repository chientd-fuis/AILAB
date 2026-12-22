import { and, eq } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { audit } from "@/lib/audit";
import { requireAuth } from "@/lib/auth/session";
import { bumpSkill } from "@/lib/creator/ai";
import { body, HttpError, route } from "@/lib/http";

// Quay lại nội dung của một phiên bản cũ (tạo phiên bản mới, không xoá lịch sử).
export const POST = route<{ params: Promise<{ id: string }> }>(async (req, { params }) => {
  const { user } = await requireAuth({ owner: true });
  const skillId = (await params).id;
  const b = await body<{ version?: number }>(req);
  const [v] = await db
    .select()
    .from(schema.aiSkillVersions)
    .where(and(eq(schema.aiSkillVersions.skillId, skillId), eq(schema.aiSkillVersions.version, Number(b.version))));
  if (!v) throw new HttpError(404, "Không tìm thấy phiên bản");
  const version = await bumpSkill(skillId, { instructions: v.instructions, lessons: v.lessons, examples: v.examples }, `Quay lại phiên bản ${v.version}`, user.id);
  await audit(user.id, "creator.skill_rollback", { skillId, to: v.version, version });
  return { version };
});
