import { and, desc, eq, ilike, inArray, isNull, or } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import type { ContentStatus } from "@/lib/db/schema";
import { audit } from "@/lib/audit";
import { requireAuth } from "@/lib/auth/session";
import { validateInputs } from "@/lib/creator/ai";
import { businessForNewContent } from "@/lib/creator/business";
import { body, HttpError, route, str } from "@/lib/http";
import { esc, notify } from "@/lib/telegram";

const STATUSES: ContentStatus[] = ["pending", "drafting", "in_review", "changes_requested", "approved", "scheduled", "published"];

// Thư viện content: thành viên thấy mọi bài.
export const GET = route(async (req) => {
  await requireAuth();
  const sp = new URL(req.url).searchParams;
  const status = sp.get("status") as ContentStatus | null;
  const platform = sp.get("platform");
  const q = sp.get("q")?.trim();
  const business = sp.get("business"); // id, "none" = bài chưa gắn business, trống = tất cả
  const c = schema.contents;
  const where = and(
    status && STATUSES.includes(status) ? eq(c.status, status) : undefined,
    platform ? eq(c.platform, platform) : undefined,
    business === "none" ? isNull(c.businessId) : business ? eq(c.businessId, business) : undefined,
    q ? or(ilike(c.title, `%${q}%`), ilike(c.campaign, `%${q}%`)) : undefined
  );
  const rows = await db
    .select({
      id: c.id, title: c.title, kind: c.kind, platform: c.platform, status: c.status, campaign: c.campaign, businessId: c.businessId,
      updatedAt: c.updatedAt, createdAt: c.createdAt, requester: schema.users.name,
    })
    .from(c)
    .leftJoin(schema.users, eq(schema.users.id, c.requestedBy))
    .where(where)
    .orderBy(desc(c.updatedAt))
    .limit(300);
  return { contents: rows };
});

// Tạo yêu cầu nội dung (thành viên hoặc chủ).
export const POST = route(async (req) => {
  const { user } = await requireAuth();
  const b = await body<{ templateId?: string; businessId?: string; title?: string; inputs?: unknown; brief?: string; campaign?: string; assetIds?: string[] }>(req);
  const [tpl] = await db
    .select()
    .from(schema.creatorTemplates)
    .where(and(eq(schema.creatorTemplates.id, str(b.templateId, "mẫu", 60)), eq(schema.creatorTemplates.active, true)));
  if (!tpl) throw new HttpError(400, "Mẫu không tồn tại hoặc đã ẩn");
  // Mẫu riêng của một business thì bài thuộc business đó; mẫu dùng chung thì theo business người dùng chọn (hoặc mặc định)
  const biz = await businessForNewContent(tpl.businessId ?? b.businessId);
  const inputs = validateInputs(tpl.fields, b.inputs);
  const title = str(b.title || inputs.topic || tpl.name, "tiêu đề", 160);
  const [content] = await db
    .insert(schema.contents)
    .values({
      title,
      templateId: tpl.id,
      businessId: biz?.id ?? null,
      kind: tpl.kind,
      platform: tpl.platform,
      inputs,
      brief: typeof b.brief === "string" ? b.brief.slice(0, 4000) : null,
      campaign: typeof b.campaign === "string" && b.campaign.trim() ? b.campaign.trim().slice(0, 80) : null,
      requestedBy: user.id,
      status: "pending",
    })
    .returning();
  if (Array.isArray(b.assetIds) && b.assetIds.length) {
    await db
      .update(schema.assets)
      .set({ contentId: content.id })
      .where(and(inArray(schema.assets.id, b.assetIds.slice(0, 30)), isNull(schema.assets.contentId)));
  }
  await audit(user.id, "creator.request_created", { contentId: content.id });
  await notify("group", `📝 <b>Yêu cầu mới</b> từ ${esc(user.name)}\n${biz ? `${esc(biz.name)} · ` : ""}${esc(tpl.platform)} · ${esc(title)}`);
  return { content };
});
