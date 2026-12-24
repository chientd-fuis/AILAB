import "server-only";
import { asc, desc, eq } from "drizzle-orm";
import { aiMode } from "../ai/worker";
import { db, schema } from "../db";
import type { User } from "../db/schema";
import { aiQuotaLeft, getContent, LOCKED } from "./access";
import { getBusiness, publicBusiness } from "./business";

/** Toàn bộ dữ liệu trang một bài (dùng chung cho API và trang server). */
export async function contentDetail(user: User, id: string) {
  const c = await getContent(id);
  const [tpl] = c.templateId ? await db.select().from(schema.creatorTemplates).where(eq(schema.creatorTemplates.id, c.templateId)) : [];
  const u = schema.users;
  const [versions, assets, reviews, comments, [requester], biz] = await Promise.all([
    db.select().from(schema.contentVersions).where(eq(schema.contentVersions.contentId, c.id)).orderBy(asc(schema.contentVersions.id)),
    db.select().from(schema.assets).where(eq(schema.assets.contentId, c.id)).orderBy(asc(schema.assets.createdAt)),
    db
      .select({ id: schema.reviews.id, decision: schema.reviews.decision, comment: schema.reviews.comment, createdAt: schema.reviews.createdAt, name: u.name })
      .from(schema.reviews).leftJoin(u, eq(u.id, schema.reviews.reviewerId))
      .where(eq(schema.reviews.contentId, c.id)).orderBy(desc(schema.reviews.id)),
    db
      .select({ id: schema.contentComments.id, body: schema.contentComments.body, createdAt: schema.contentComments.createdAt, name: u.name })
      .from(schema.contentComments).leftJoin(u, eq(u.id, schema.contentComments.userId))
      .where(eq(schema.contentComments.contentId, c.id)).orderBy(asc(schema.contentComments.id)),
    c.requestedBy ? db.select({ name: u.name }).from(u).where(eq(u.id, c.requestedBy)) : Promise.resolve([undefined]),
    getBusiness(c.businessId),
  ]);
  const owner = user.role === "owner";
  const locked = LOCKED.includes(c.status);
  const quota = await aiQuotaLeft(user);
  // Chạy AI bằng gói Claude của chủ (máy tại nhà) mà không có API key → thành viên không dùng AI.
  const memberAiBlocked = !owner && (await aiMode()) === "worker" && !process.env.ANTHROPIC_API_KEY;
  return {
    content: { ...c, requester: requester?.name ?? null },
    business: biz ? publicBusiness(biz) : null,
    template: tpl ? { id: tpl.id, name: tpl.name, fields: tpl.fields, model: tpl.model } : null,
    versions,
    assets: assets.map((a) => ({ id: a.id, name: a.name, mimeType: a.mimeType, size: a.size, url: `/api/creator/assets/${a.id}/file` })),
    reviews,
    comments,
    can: {
      generate: owner && !locked,
      editManual: owner && !locked,
      aiEdit: !locked && (owner || ((quota ?? 0) > 0 && !memberAiBlocked)),
      aiQuotaLeft: quota,
      submit: owner && ["drafting", "changes_requested"].includes(c.status) && !!c.currentVersionId,
      review: c.status === "in_review",
      delete: owner,
    },
  };
}

export type ContentDetail = Awaited<ReturnType<typeof contentDetail>>;
