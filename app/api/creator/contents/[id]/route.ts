import { and, asc, desc, eq } from "drizzle-orm";
import { aiMode } from "@/lib/ai/worker";
import { decrypt } from "@/lib/crypto";
import { fbDelete } from "@/lib/publish/facebook";
import { cancelTick } from "@/lib/publish/qstash";
import { db, schema } from "@/lib/db";
import { audit } from "@/lib/audit";
import { requireAuth } from "@/lib/auth/session";
import { aiQuotaLeft, getContent, LOCKED } from "@/lib/creator/access";
import { body, route } from "@/lib/http";

type Ctx = { params: Promise<{ id: string }> };

export const GET = route<Ctx>(async (_req, { params }) => {
  const { user } = await requireAuth();
  const c = await getContent((await params).id);
  const [tpl] = c.templateId ? await db.select().from(schema.creatorTemplates).where(eq(schema.creatorTemplates.id, c.templateId)) : [];
  const u = schema.users;
  const [versions, assets, reviews, comments, [requester]] = await Promise.all([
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
  ]);
  const owner = user.role === "owner";
  const locked = LOCKED.includes(c.status);
  const quota = await aiQuotaLeft(user);
  // Chạy AI bằng gói Claude của chủ (máy tại nhà) mà không có API key → thành viên không dùng AI.
  const memberAiBlocked = !owner && (await aiMode()) === "worker" && !process.env.ANTHROPIC_API_KEY;
  return {
    content: { ...c, requester: requester?.name ?? null },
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
});

export const PATCH = route<Ctx>(async (req, { params }) => {
  const { user } = await requireAuth({ owner: true });
  const c = await getContent((await params).id);
  const b = await body<{ title?: string; campaign?: string; brief?: string }>(req);
  await db
    .update(schema.contents)
    .set({
      ...(typeof b.title === "string" && b.title.trim() ? { title: b.title.trim().slice(0, 160) } : {}),
      ...(typeof b.campaign === "string" ? { campaign: b.campaign.trim().slice(0, 80) || null } : {}),
      ...(typeof b.brief === "string" ? { brief: b.brief.slice(0, 4000) } : {}),
      updatedAt: new Date(),
    })
    .where(eq(schema.contents.id, c.id));
  await audit(user.id, "creator.content_updated", { contentId: c.id });
  return { ok: true };
});

export const DELETE = route<Ctx>(async (_req, { params }) => {
  const { user } = await requireAuth({ owner: true });
  const c = await getContent((await params).id);
  // Huỷ các bài đang hẹn giờ trên Facebook / QStash trước khi xoá
  const pubs = await db.select().from(schema.publications).where(and(eq(schema.publications.contentId, c.id), eq(schema.publications.status, "scheduled")));
  for (const p of pubs) {
    await cancelTick(p.qstashId);
    if (p.platform === "facebook" && p.nativeSchedule && p.externalId && p.accountId) {
      const [acc] = await db.select().from(schema.platformAccounts).where(eq(schema.platformAccounts.id, p.accountId));
      if (acc?.tokenEnc) await fbDelete(decrypt(acc.tokenEnc), p.externalId).catch(() => {});
    }
  }
  await db.delete(schema.contents).where(eq(schema.contents.id, c.id));
  await audit(user.id, "creator.content_deleted", { contentId: c.id, title: c.title });
  return { ok: true };
});
