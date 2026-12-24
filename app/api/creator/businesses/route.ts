import { count } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { audit } from "@/lib/audit";
import { requireAuth } from "@/lib/auth/session";
import { BLANK_BUSINESS_PROMPT, cleanBusiness, listBusinesses, publicBusiness, setDefaultBusiness, slugify } from "@/lib/creator/business";
import { body, route } from "@/lib/http";

// Mọi người thấy tên, màu các business đang dùng; chủ thấy đủ (?all=1 gồm cả business đã lưu trữ).
export const GET = route(async (req) => {
  const { user } = await requireAuth();
  const owner = user.role === "owner";
  const all = owner && new URL(req.url).searchParams.get("all") === "1";
  const rows = await listBusinesses({ archived: all });
  return { businesses: owner ? rows : rows.map(publicBusiness) };
});

export const POST = route(async (req) => {
  const { user } = await requireAuth({ owner: true });
  const data = cleanBusiness(await body(req));
  const [{ n }] = await db.select({ n: count() }).from(schema.businesses);
  // Slug không trùng: thêm số phía sau nếu cần
  const base = slugify(data.name!);
  const taken = new Set((await db.select({ slug: schema.businesses.slug }).from(schema.businesses)).map((r) => r.slug));
  let slug = base;
  for (let i = 2; taken.has(slug); i++) slug = `${base}-${i}`;
  const [b] = await db
    .insert(schema.businesses)
    .values({ ...data, name: data.name!, slug, systemPrompt: data.systemPrompt?.trim() ? data.systemPrompt : BLANK_BUSINESS_PROMPT, isDefault: false, sortOrder: data.sortOrder ?? Number(n) })
    .returning();
  if (data.isDefault || Number(n) === 0) await setDefaultBusiness(b.id);
  await audit(user.id, "creator.business_created", { id: b.id, name: b.name });
  return { business: { ...b, isDefault: data.isDefault || Number(n) === 0 } };
});
