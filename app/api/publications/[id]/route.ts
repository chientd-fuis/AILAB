import { eq } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { audit } from "@/lib/audit";
import { requireAuth } from "@/lib/auth/session";
import { decrypt } from "@/lib/crypto";
import { body, HttpError, route } from "@/lib/http";
import { assertCanSchedule, getPub } from "@/lib/publish/access";
import { fbDelete } from "@/lib/publish/facebook";
import { cancelTick, enqueueTick } from "@/lib/publish/qstash";
import { runDue, submitFacebook, syncContentStatus } from "@/lib/publish/runner";

type Ctx = { params: Promise<{ id: string }> };
const P = schema.publications;

/**
 * action: "cancel" | "retry" | "done" | "reschedule"
 * - cancel: huỷ bài chưa đăng (Facebook hẹn giờ thì xoá luôn bài hẹn trên Facebook)
 * - retry: thử lại bài lỗi ngay bây giờ
 * - done: đánh dấu đã đăng tay (TikTok), kèm link nếu có
 * - reschedule: đổi giờ (huỷ bài hẹn cũ, tạo lại)
 */
export const POST = route<Ctx>(async (req, { params }) => {
  const { user } = await requireAuth();
  assertCanSchedule(user);
  const p = await getPub((await params).id);
  const b = await body(req);
  let out = p;

  if (b.action === "cancel") {
    if (!["scheduled", "due", "failed", "sent"].includes(p.status)) throw new HttpError(409, "Bài này không huỷ được nữa");
    if (p.platform === "facebook" && p.nativeSchedule && p.externalId && p.status === "scheduled") {
      const [acc] = p.accountId ? await db.select().from(schema.platformAccounts).where(eq(schema.platformAccounts.id, p.accountId)) : [];
      if (acc?.tokenEnc) await fbDelete(decrypt(acc.tokenEnc), p.externalId);
    }
    await cancelTick(p.qstashId);
    [out] = await db.update(P).set({ status: "canceled", updatedAt: new Date() }).where(eq(P.id, p.id)).returning();
  } else if (b.action === "retry") {
    if (p.status !== "failed") throw new HttpError(409, "Chỉ thử lại bài bị lỗi");
    const [r] = await db.update(P).set({ status: "scheduled", scheduledAt: new Date(), nativeSchedule: false, externalId: null, error: null, updatedAt: new Date() }).where(eq(P.id, p.id)).returning();
    out = r.platform === "facebook" ? await submitFacebook(r) : await runDue(r);
  } else if (b.action === "done") {
    if (!["due", "sent", "failed", "scheduled"].includes(p.status) || p.platform !== "tiktok") throw new HttpError(409, "Chỉ đánh dấu được bài TikTok chưa đăng");
    const link = typeof b.permalink === "string" && /^https:\/\/(www\.|vm\.|vt\.)?tiktok\.com\//.test(b.permalink.trim()) ? b.permalink.trim() : null;
    if (b.permalink && !link) throw new HttpError(400, "Link phải là link tiktok.com");
    [out] = await db.update(P).set({ status: "published", permalink: link, publishedAt: new Date(), publishedBy: user.id, updatedAt: new Date() }).where(eq(P.id, p.id)).returning();
  } else if (b.action === "reschedule") {
    if (p.status !== "scheduled") throw new HttpError(409, "Chỉ đổi giờ bài đang hẹn");
    const when = new Date(String(b.when));
    if (Number.isNaN(when.getTime()) || when.getTime() < Date.now() + 60_000) throw new HttpError(400, "Giờ hẹn phải sau hiện tại ít nhất 1 phút");
    if (p.platform === "facebook" && p.nativeSchedule && p.externalId) {
      const [acc] = p.accountId ? await db.select().from(schema.platformAccounts).where(eq(schema.platformAccounts.id, p.accountId)) : [];
      if (acc?.tokenEnc) await fbDelete(decrypt(acc.tokenEnc), p.externalId);
    }
    await cancelTick(p.qstashId);
    const [r] = await db.update(P).set({ scheduledAt: when, nativeSchedule: false, externalId: null, qstashId: null, updatedAt: new Date() }).where(eq(P.id, p.id)).returning();
    out = r.platform === "facebook" ? await submitFacebook(r) : r;
    if (out.status === "scheduled") {
      const qid = await enqueueTick(new Date(when.getTime() + (out.nativeSchedule ? 120_000 : 0)));
      if (qid) [out] = await db.update(P).set({ qstashId: qid }).where(eq(P.id, p.id)).returning();
    }
  } else throw new HttpError(400, "action không hợp lệ");

  await syncContentStatus(p.contentId);
  await audit(user.id, `publish.${b.action}`, { publication: p.id, platform: p.platform });
  return { publication: out };
});
