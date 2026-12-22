import { and, eq } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { audit } from "@/lib/audit";
import { requireAuth } from "@/lib/auth/session";
import { getContent } from "@/lib/creator/access";
import { body, HttpError, route } from "@/lib/http";
import { esc, notify } from "@/lib/telegram";

// Duyệt hoặc yêu cầu sửa. Mỗi bài cần 1 người duyệt.
export const POST = route<{ params: Promise<{ id: string }> }>(async (req, { params }) => {
  const { user } = await requireAuth();
  const c = await getContent((await params).id);
  if (c.status !== "in_review") throw new HttpError(400, "Bài không ở trạng thái chờ duyệt");
  const b = await body<{ decision?: string; comment?: string }>(req);
  const decision = b.decision === "approved" ? "approved" : b.decision === "changes_requested" ? "changes_requested" : null;
  if (!decision) throw new HttpError(400, "decision phải là approved hoặc changes_requested");
  const comment = typeof b.comment === "string" ? b.comment.trim().slice(0, 2000) : "";
  if (decision === "changes_requested" && !comment) throw new HttpError(400, "Hãy ghi góp ý khi yêu cầu sửa");

  // Đổi trạng thái có điều kiện để hai người không cùng duyệt một lúc
  const [updated] = await db
    .update(schema.contents)
    .set({
      status: decision,
      ...(decision === "approved" ? { approvedVersionId: c.currentVersionId } : {}),
      updatedAt: new Date(),
    })
    .where(and(eq(schema.contents.id, c.id), eq(schema.contents.status, "in_review")))
    .returning();
  if (!updated) throw new HttpError(409, "Bài vừa được người khác duyệt");
  await db.insert(schema.reviews).values({ contentId: c.id, versionId: c.currentVersionId, reviewerId: user.id, decision, comment: comment || null });

  if (decision === "approved") await captureSignal(c.id);
  await audit(user.id, `creator.${decision}`, { contentId: c.id });
  await notify(
    "group",
    decision === "approved"
      ? `✅ <b>Đã duyệt</b>: ${esc(c.title)} – bởi ${esc(user.name)}`
      : `✏️ <b>Cần sửa</b>: ${esc(c.title)}\n“${esc(comment.slice(0, 300))}” – ${esc(user.name)}`
  );
  return { ok: true, status: decision };
});

/** Lưu tín hiệu học: bản AI gốc so với bản cuối + mọi góp ý. Bài duyệt ngay lần đầu thành ví dụ mẫu của skill. */
async function captureSignal(contentId: string) {
  const [c] = await db.select().from(schema.contents).where(eq(schema.contents.id, contentId));
  if (!c?.approvedVersionId) return;
  const [final] = await db.select().from(schema.contentVersions).where(eq(schema.contentVersions.id, c.approvedVersionId));
  const [ai] = c.aiVersionId ? await db.select().from(schema.contentVersions).where(eq(schema.contentVersions.id, c.aiVersionId)) : [];
  if (!final) return;
  const revs = await db.select().from(schema.reviews).where(eq(schema.reviews.contentId, contentId));
  const firstPass = !revs.some((r) => r.decision === "changes_requested");
  const feedback = revs.map((r) => r.comment).filter(Boolean).join("\n");
  await db.insert(schema.editSignals).values({
    contentId,
    templateId: c.templateId,
    skillId: final.skillId ?? ai?.skillId ?? null,
    skillVersion: final.skillVersion ?? ai?.skillVersion ?? null,
    aiText: ai?.body ?? final.body,
    finalText: final.body,
    feedback: feedback || null,
    firstPass,
  });
  // Ví dụ mẫu: bài duyệt ngay mà gần như không phải sửa tay
  const skillId = final.skillId ?? ai?.skillId;
  if (firstPass && skillId) {
    const [s] = await db.select().from(schema.aiSkills).where(eq(schema.aiSkills.id, skillId));
    if (s && !s.examples.some((e) => e.contentId === contentId)) {
      const examples = [...s.examples, { contentId, title: c.title, text: final.body.slice(0, 4000) }].slice(-5);
      await db.update(schema.aiSkills).set({ examples, updatedAt: new Date() }).where(eq(schema.aiSkills.id, s.id));
    }
  }
}
