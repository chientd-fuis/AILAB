import { and, eq } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { audit } from "@/lib/audit";
import { requireAuth } from "@/lib/auth/session";
import { assertCanAiEdit, getContent, LOCKED } from "@/lib/creator/access";
import { buildSystem, getSkill } from "@/lib/creator/ai";
import { getBusiness } from "@/lib/creator/business";
import { completeClaude } from "@/lib/ai/claude";
import { body, HttpError, route, str } from "@/lib/http";

export const runtime = "nodejs";
export const maxDuration = 120;

// Sửa bài bằng AI: chủ không giới hạn; thành viên cần quyền + còn lượt trong ngày.
export const POST = route<{ params: Promise<{ id: string }> }>(async (req, { params }) => {
  const { user } = await requireAuth();
  await assertCanAiEdit(user);
  const c = await getContent((await params).id);
  if (LOCKED.includes(c.status)) throw new HttpError(400, "Bài đã duyệt, không sửa được");
  const b = await body<{ versionId?: number; instruction?: string; selection?: string }>(req);
  const instruction = str(b.instruction, "yêu cầu sửa", 1000);
  const [base] = await db
    .select()
    .from(schema.contentVersions)
    .where(and(eq(schema.contentVersions.id, Number(b.versionId ?? c.currentVersionId)), eq(schema.contentVersions.contentId, c.id)));
  if (!base) throw new HttpError(400, "Không tìm thấy phiên bản để sửa");
  const [tpl] = c.templateId ? await db.select().from(schema.creatorTemplates).where(eq(schema.creatorTemplates.id, c.templateId)) : [];
  const skill = await getSkill(tpl?.skillId ?? null, tpl?.skillVersion);
  const system = await buildSystem(
    skill,
    "Bạn đang chỉnh sửa một bài có sẵn theo yêu cầu. Trả về TOÀN BỘ bài sau khi sửa, giữ nguyên định dạng Markdown và các phần không liên quan. Không thêm lời giải thích.",
    await getBusiness(c.businessId)
  );
  const sel = typeof b.selection === "string" && b.selection.trim() ? `\n\nChỉ sửa đoạn này (giữ nguyên phần còn lại):\n<doan_can_sua>\n${b.selection.slice(0, 3000)}\n</doan_can_sua>` : "";
  const model = tpl?.model ?? "claude-sonnet-5-5";
  const r = await completeClaude({
    userId: user.id,
    area: "creator",
    feature: "ai_edit",
    model,
    system,
    messages: [{ role: "user", content: `<bai_hien_tai>\n${base.body}\n</bai_hien_tai>\n\n<input_thanh_vien>Yêu cầu sửa: ${instruction}</input_thanh_vien>${sel}` }],
    maxTokens: 3000,
  });
  const [v] = await db
    .insert(schema.contentVersions)
    .values({
      contentId: c.id, round: base.round, variant: base.variant, body: r.text.trim(), source: "ai_edit", parentId: base.id,
      model, skillId: base.skillId, skillVersion: base.skillVersion, costUsd: r.costUsd, createdBy: user.id,
    })
    .returning();
  await db.update(schema.contents).set({ currentVersionId: v.id, updatedAt: new Date() }).where(eq(schema.contents.id, c.id));
  await audit(user.id, "creator.ai_edit", { contentId: c.id, versionId: v.id });
  return { version: v };
});
