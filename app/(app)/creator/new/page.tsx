import { asc, eq } from "drizzle-orm";
import NewRequest, { type Tpl } from "@/components/creator/NewRequest";
import { pageAuth } from "@/lib/auth/session";
import { db, schema } from "@/lib/db";
import { listBusinesses, publicBusiness } from "@/lib/creator/business";

// Lấy danh sách mẫu đang bật ngay trên server (như GET /api/creator/templates), không chờ gọi API sau khi tải trang.
export default async function NewRequestPage() {
  await pageAuth();
  const [rows, businesses] = await Promise.all([db
    .select({ id: schema.creatorTemplates.id, name: schema.creatorTemplates.name, kind: schema.creatorTemplates.kind, platform: schema.creatorTemplates.platform, description: schema.creatorTemplates.description, fields: schema.creatorTemplates.fields, businessId: schema.creatorTemplates.businessId })
    .from(schema.creatorTemplates)
    .where(eq(schema.creatorTemplates.active, true))
    .orderBy(asc(schema.creatorTemplates.createdAt)), listBusinesses()]);
  return <NewRequest templates={JSON.parse(JSON.stringify(rows)) as Tpl[]} businesses={businesses.map(publicBusiness)} />;
}
