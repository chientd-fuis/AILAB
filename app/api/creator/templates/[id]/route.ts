import { count, eq } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { audit } from "@/lib/audit";
import { requireAuth } from "@/lib/auth/session";
import { cleanTemplate } from "@/lib/creator/templates";
import { body, HttpError, route } from "@/lib/http";

type Ctx = { params: Promise<{ id: string }> };

export const PUT = route<Ctx>(async (req, { params }) => {
  const { user } = await requireAuth({ owner: true });
  const id = (await params).id;
  const data = cleanTemplate(await body(req));
  const [t] = await db.update(schema.creatorTemplates).set({ ...data, updatedAt: new Date() }).where(eq(schema.creatorTemplates.id, id)).returning();
  if (!t) throw new HttpError(404, "Không tìm thấy mẫu");
  await audit(user.id, "creator.template_updated", { id });
  return { template: t };
});

// Mẫu đã có bài dùng thì chỉ ẩn; chưa có thì xoá hẳn.
export const DELETE = route<Ctx>(async (_req, { params }) => {
  const { user } = await requireAuth({ owner: true });
  const id = (await params).id;
  const [{ n }] = await db.select({ n: count() }).from(schema.contents).where(eq(schema.contents.templateId, id));
  if (n > 0) await db.update(schema.creatorTemplates).set({ active: false }).where(eq(schema.creatorTemplates.id, id));
  else await db.delete(schema.creatorTemplates).where(eq(schema.creatorTemplates.id, id));
  await audit(user.id, "creator.template_deleted", { id, hidden: n > 0 });
  return { ok: true, hidden: n > 0 };
});
