import { asc, eq } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { audit } from "@/lib/audit";
import { requireAuth } from "@/lib/auth/session";
import { cleanTemplate } from "@/lib/creator/templates";
import { body, route } from "@/lib/http";

// Mọi người thấy mẫu đang bật; chủ thấy tất cả (?all=1).
export const GET = route(async (req) => {
  const { user } = await requireAuth();
  const all = user.role === "owner" && new URL(req.url).searchParams.get("all") === "1";
  const rows = await db
    .select()
    .from(schema.creatorTemplates)
    .where(all ? undefined : eq(schema.creatorTemplates.active, true))
    .orderBy(asc(schema.creatorTemplates.createdAt));
  return {
    templates: rows.map((t) => (user.role === "owner" ? t : { id: t.id, name: t.name, kind: t.kind, platform: t.platform, description: t.description, fields: t.fields, businessId: t.businessId })),
  };
});

export const POST = route(async (req) => {
  const { user } = await requireAuth({ owner: true });
  const data = cleanTemplate(await body(req));
  const [t] = await db.insert(schema.creatorTemplates).values(data).returning();
  await audit(user.id, "creator.template_created", { id: t.id, name: t.name });
  return { template: t };
});
