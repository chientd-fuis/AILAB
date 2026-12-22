import { eq } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { audit } from "@/lib/audit";
import { requireAuth } from "@/lib/auth/session";
import { getContent } from "@/lib/creator/access";
import { HttpError, route } from "@/lib/http";
import { esc, notify } from "@/lib/telegram";

/** Lần ngược parentId tới bản do AI viết gốc. */
async function aiRoot(versionId: number) {
  let id: number | null = versionId;
  for (let i = 0; id && i < 50; i++) {
    const [v] = await db.select().from(schema.contentVersions).where(eq(schema.contentVersions.id, id));
    if (!v) return null;
    if (v.source === "ai") return v.id;
    id = v.parentId;
  }
  return null;
}

// Chủ gửi bản đang chọn cho thành viên duyệt.
export const POST = route<{ params: Promise<{ id: string }> }>(async (_req, { params }) => {
  const { user } = await requireAuth({ owner: true });
  const c = await getContent((await params).id);
  if (!["drafting", "changes_requested"].includes(c.status)) throw new HttpError(400, "Bài không ở trạng thái gửi duyệt được");
  if (!c.currentVersionId) throw new HttpError(400, "Chưa có phiên bản nào");
  const root = await aiRoot(c.currentVersionId);
  await db
    .update(schema.contents)
    .set({ status: "in_review", aiVersionId: root ?? c.aiVersionId, updatedAt: new Date() })
    .where(eq(schema.contents.id, c.id));
  await audit(user.id, "creator.submitted", { contentId: c.id });
  await notify("group", `👀 <b>Chờ duyệt</b>: ${esc(c.title)} (${esc(c.platform)})`);
  return { ok: true };
});
