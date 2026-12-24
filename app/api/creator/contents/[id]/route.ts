import { and, eq } from "drizzle-orm";
import { decrypt } from "@/lib/crypto";
import { fbDelete } from "@/lib/publish/facebook";
import { cancelTick } from "@/lib/publish/qstash";
import { db, schema } from "@/lib/db";
import { audit } from "@/lib/audit";
import { requireAuth } from "@/lib/auth/session";
import { getContent } from "@/lib/creator/access";
import { contentDetail } from "@/lib/creator/detail";
import { businessForNewContent } from "@/lib/creator/business";
import { body, route } from "@/lib/http";

type Ctx = { params: Promise<{ id: string }> };

export const GET = route<Ctx>(async (_req, { params }) => {
  const { user } = await requireAuth();
  return contentDetail(user, (await params).id);
});

export const PATCH = route<Ctx>(async (req, { params }) => {
  const { user } = await requireAuth({ owner: true });
  const c = await getContent((await params).id);
  const b = await body<{ title?: string; campaign?: string; brief?: string; businessId?: string | null }>(req);
  // Chuyển bài sang business khác ("" hoặc null = bỏ gắn business)
  const biz = b.businessId === undefined ? undefined : b.businessId ? await businessForNewContent(b.businessId) : null;
  await db
    .update(schema.contents)
    .set({
      ...(typeof b.title === "string" && b.title.trim() ? { title: b.title.trim().slice(0, 160) } : {}),
      ...(typeof b.campaign === "string" ? { campaign: b.campaign.trim().slice(0, 80) || null } : {}),
      ...(typeof b.brief === "string" ? { brief: b.brief.slice(0, 4000) } : {}),
      ...(biz !== undefined ? { businessId: biz?.id ?? null } : {}),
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
