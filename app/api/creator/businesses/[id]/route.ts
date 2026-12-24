import { count, eq } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { audit } from "@/lib/audit";
import { requireAuth } from "@/lib/auth/session";
import { cleanBusiness, getBusiness, setDefaultBusiness } from "@/lib/creator/business";
import { body, HttpError, route } from "@/lib/http";

type Ctx = { params: Promise<{ id: string }> };

export const GET = route<Ctx>(async (_req, { params }) => {
  await requireAuth({ owner: true });
  const b = await getBusiness((await params).id);
  if (!b) throw new HttpError(404, "Không tìm thấy business");
  return { business: b };
});

export const PATCH = route<Ctx>(async (req, { params }) => {
  const { user } = await requireAuth({ owner: true });
  const id = (await params).id;
  const cur = await getBusiness(id);
  if (!cur) throw new HttpError(404, "Không tìm thấy business");
  const { isDefault, ...data } = cleanBusiness(await body(req), true);
  if (data.archived && (isDefault || (cur.isDefault && isDefault !== false))) throw new HttpError(400, "Đặt business khác làm mặc định trước khi lưu trữ business này");
  const [b] = await db.update(schema.businesses).set({ ...data, updatedAt: new Date() }).where(eq(schema.businesses.id, id)).returning();
  if (isDefault) await setDefaultBusiness(id);
  await audit(user.id, "creator.business_updated", { id, fields: Object.keys(data).concat(isDefault ? ["isDefault"] : []) });
  return { business: { ...b, isDefault: isDefault || b.isDefault } };
});

// Business đã có bài thì chỉ lưu trữ (bài vẫn còn); chưa có bài thì xoá hẳn.
export const DELETE = route<Ctx>(async (_req, { params }) => {
  const { user } = await requireAuth({ owner: true });
  const id = (await params).id;
  const cur = await getBusiness(id);
  if (!cur) throw new HttpError(404, "Không tìm thấy business");
  if (cur.isDefault) throw new HttpError(400, "Đặt business khác làm mặc định trước khi xoá business này");
  const [{ n }] = await db.select({ n: count() }).from(schema.contents).where(eq(schema.contents.businessId, id));
  if (Number(n) > 0) await db.update(schema.businesses).set({ archived: true, updatedAt: new Date() }).where(eq(schema.businesses.id, id));
  else await db.delete(schema.businesses).where(eq(schema.businesses.id, id));
  await audit(user.id, "creator.business_deleted", { id, archived: Number(n) > 0 });
  return { ok: true, archived: Number(n) > 0 };
});
