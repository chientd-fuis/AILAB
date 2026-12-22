import "server-only";
import { and, eq, inArray, lt, lte, ne } from "drizzle-orm";
import { db, schema } from "../db";
import { decrypt, encrypt } from "../crypto";
import { appUrl, HttpError } from "../http";
import { esc, notify } from "../telegram";
import { openFile } from "../drive";
import { fbCheck, fbPublish, FbError, FB_MIN_SCHEDULE_MS, type FbMedia } from "./facebook";
import { ttRefresh, ttStatus, ttUploadToInbox, TtError } from "./tiktok";
import { signMedia } from "./media";

type Pub = typeof schema.publications.$inferSelect;
type Account = typeof schema.platformAccounts.$inferSelect;
const P = schema.publications;
const ACTIVE = ["scheduled", "publishing", "due", "sent"] as const;

export const contentLink = (contentId: string) => `${appUrl()}/creator/${contentId}`;

async function account(id: string | null): Promise<Account> {
  if (!id) throw new HttpError(409, "Tài khoản nền tảng đã bị gỡ");
  const [a] = await db.select().from(schema.platformAccounts).where(eq(schema.platformAccounts.id, id));
  if (!a) throw new HttpError(409, "Tài khoản nền tảng đã bị gỡ");
  return a;
}

/** Token dùng được; TikTok tự làm mới khi sắp hết hạn (token TikTok sống 24 giờ). */
export async function tokenOf(a: Account): Promise<string> {
  if (!a.tokenEnc) throw new HttpError(409, "Tài khoản chưa có token, hãy kết nối lại");
  if (a.platform === "tiktok" && a.expiresAt && a.expiresAt.getTime() < Date.now() + 5 * 60e3) {
    if (!a.refreshEnc) throw new TtError("Token TikTok hết hạn, hãy kết nối lại", true);
    const t = await ttRefresh(decrypt(a.refreshEnc));
    await db
      .update(schema.platformAccounts)
      .set({ tokenEnc: encrypt(t.accessToken), refreshEnc: encrypt(t.refreshToken), expiresAt: t.expiresAt, refreshExpiresAt: t.refreshExpiresAt, updatedAt: new Date() })
      .where(eq(schema.platformAccounts.id, a.id));
    return t.accessToken;
  }
  return decrypt(a.tokenEnc);
}

async function markAccountError(a: Account, msg: string) {
  await db.update(schema.platformAccounts).set({ status: "error", lastError: msg, updatedAt: new Date() }).where(eq(schema.platformAccounts.id, a.id));
  await notify("owner", `⚠️ <b>${a.platform === "facebook" ? "Facebook" : "TikTok"} · ${esc(a.name)}</b> mất kết nối.\n${esc(msg)}`);
}

async function assetsOf(ids: string[]) {
  if (!ids.length) return [];
  const rows = await db.select().from(schema.assets).where(inArray(schema.assets.id, ids));
  return ids.map((id) => rows.find((r) => r.id === id)).filter(Boolean) as (typeof schema.assets.$inferSelect)[];
}

async function fbMedia(ids: string[]): Promise<FbMedia[]> {
  return (await assetsOf(ids)).map((a) => ({ url: signMedia(a.id, 6 * 3600), mimeType: a.mimeType }));
}

async function update(id: string, set: Partial<Pub>) {
  const [u] = await db.update(P).set({ ...set, updatedAt: new Date() }).where(eq(P.id, id)).returning();
  return u;
}

async function fail(p: Pub, e: unknown, acc?: Account) {
  const msg = e instanceof Error ? e.message : String(e);
  if (acc && ((e instanceof FbError && e.tokenInvalid) || (e instanceof TtError && e.tokenInvalid))) await markAccountError(acc, msg);
  const u = await update(p.id, { status: "failed", error: msg.slice(0, 500), attempts: p.attempts + 1 });
  await notify("owner", `❌ <b>Đăng bài lỗi</b> (${p.platform})\n${esc(msg)}\n${contentLink(p.contentId)}`);
  return u;
}

/** Giành quyền xử lý 1 bài (tránh 2 tiến trình cùng đăng). */
async function claim(p: Pub, from: Pub["status"][]): Promise<Pub | null> {
  const [u] = await db
    .update(P)
    .set({ status: "publishing", updatedAt: new Date() })
    .where(and(eq(P.id, p.id), inArray(P.status, from)))
    .returning();
  return u ?? null;
}

/**
 * Gửi bài Facebook ngay khi tạo:
 * - Hẹn giờ ≥ 10 phút → nhờ Facebook tự đăng đúng giờ (nativeSchedule).
 * - Đăng ngay → đăng luôn.
 * - Hẹn giờ < 10 phút → để AILAB tự đăng khi đến giờ.
 */
export async function submitFacebook(p: Pub, now = new Date()): Promise<Pub> {
  const acc = await account(p.accountId);
  const delta = p.scheduledAt.getTime() - now.getTime();
  const immediate = delta <= 30_000;
  if (!immediate && delta < FB_MIN_SCHEDULE_MS) return p; // runner lo
  const c = await claim(p, ["scheduled", "failed"]);
  if (!c) return p;
  try {
    const r = await fbPublish(acc.externalId, await tokenOf(acc), { caption: c.caption, media: await fbMedia(c.assetIds), scheduledAt: immediate ? null : c.scheduledAt });
    if (r.native)
      return update(c.id, { status: "scheduled", nativeSchedule: true, externalId: r.externalId, error: null, attempts: c.attempts + 1 });
    const u = await update(c.id, { status: "published", externalId: r.externalId, permalink: r.permalink, publishedAt: new Date(), error: null, attempts: c.attempts + 1 });
    await notify("group", `✅ <b>Đã đăng lên Facebook · ${esc(acc.name)}</b>\n${r.permalink ?? ""}`);
    return u;
  } catch (e) {
    return fail(c, e, acc);
  }
}

/** Xử lý 1 bài đã đến giờ. */
export async function runDue(p: Pub, now = new Date()): Promise<Pub> {
  if (p.platform === "facebook") {
    if (p.nativeSchedule && p.externalId) {
      const acc = await account(p.accountId);
      try {
        const r = await fbCheck(await tokenOf(acc), p.externalId, now.getTime());
        if (r.gone) return update(p.id, { status: "failed", error: "Bài hẹn giờ không còn trên Facebook (có thể đã bị xoá)." });
        if (r.published) {
          const u = await update(p.id, { status: "published", permalink: r.permalink, publishedAt: p.scheduledAt });
          await notify("group", `✅ <b>Facebook · ${esc(acc.name)}</b> đã đăng bài hẹn giờ.\n${r.permalink ?? ""}`);
          return u;
        }
        if (now.getTime() - p.scheduledAt.getTime() > 6 * 3600e3) return update(p.id, { status: "failed", error: "Quá 6 giờ mà Facebook vẫn chưa đăng bài hẹn giờ." });
        return p;
      } catch (e) {
        return fail(p, e, acc);
      }
    }
    return submitFacebook(p, now);
  }

  // TikTok
  if (p.mode === "manual") {
    const [u] = await db.update(P).set({ status: "due", updatedAt: new Date() }).where(and(eq(P.id, p.id), eq(P.status, "scheduled"))).returning();
    if (u) await notify("group", `⏰ <b>Đến giờ đăng TikTok</b> (đăng tay)\nTải video và copy caption tại: ${contentLink(p.contentId)}\n\n<b>Caption:</b>\n${esc(p.caption.slice(0, 1500))}`);
    return u ?? p;
  }
  const acc = await account(p.accountId);
  const c = await claim(p, ["scheduled", "failed"]);
  if (!c) return p;
  try {
    const [video] = (await assetsOf(c.assetIds)).filter((a) => a.mimeType.startsWith("video/"));
    if (!video) throw new HttpError(400, "Bài TikTok cần một video");
    const token = await tokenOf(acc);
    const publishId = await ttUploadToInbox(token, video.size, video.mimeType, async (start, end) => {
      const res = await openFile(video.driveFileId, video.mimeType, `bytes=${start}-${end}`);
      if (!res.ok) throw new HttpError(502, "Không đọc được video trên Drive");
      return Buffer.from(await res.arrayBuffer());
    });
    const u = await update(c.id, { status: "sent", externalId: publishId, error: null, attempts: c.attempts + 1 });
    await notify("group", `📥 <b>Đã gửi video vào hộp thư TikTok · ${esc(acc.name)}</b>\nMở app TikTok → thông báo hộp thư → hoàn tất đăng.\n\n<b>Caption để dán:</b>\n${esc(c.caption.slice(0, 1500))}`);
    return u;
  } catch (e) {
    return fail(c, e, acc);
  }
}

/** Cập nhật trạng thái content theo các lần đăng của nó. */
export async function syncContentStatus(contentId: string) {
  const [c] = await db.select({ status: schema.contents.status }).from(schema.contents).where(eq(schema.contents.id, contentId));
  if (!c || !["approved", "scheduled", "published"].includes(c.status)) return;
  const pubs = await db.select({ status: P.status }).from(P).where(and(eq(P.contentId, contentId), ne(P.status, "canceled")));
  const active = pubs.some((p) => (ACTIVE as readonly string[]).includes(p.status));
  const published = pubs.some((p) => p.status === "published");
  const next = active ? "scheduled" : published ? "published" : "approved";
  if (next !== c.status) await db.update(schema.contents).set({ status: next, updatedAt: new Date() }).where(eq(schema.contents.id, contentId));
}

/** Chạy mọi việc đến hạn. Gọi từ QStash, cron hằng ngày, và khi có người mở lịch. */
export async function processDue(now = new Date()) {
  const touched = new Set<string>();
  const due = await db.select().from(P).where(and(eq(P.status, "scheduled"), lte(P.scheduledAt, new Date(now.getTime() + 30_000)))).limit(25);
  for (const p of due) {
    await runDue(p, now).catch((e) => console.error("runDue", p.id, e));
    touched.add(p.contentId);
  }
  // TikTok: hỏi trạng thái bản đã gửi vào hộp thư (đã đăng chưa)
  const sent = await db.select().from(P).where(and(eq(P.status, "sent"), lt(P.updatedAt, new Date(now.getTime() - 60_000)))).limit(25);
  for (const p of sent) {
    try {
      const acc = await account(p.accountId);
      const s = await ttStatus(await tokenOf(acc), p.externalId!);
      if (s.status === "PUBLISH_COMPLETE") await update(p.id, { status: "published", publishedAt: new Date() });
      else if (s.status === "FAILED") await update(p.id, { status: "failed", error: `TikTok báo lỗi: ${s.reason ?? "không rõ"}` });
      else await update(p.id, {}); // chạm updatedAt để hỏi lại sau
      touched.add(p.contentId);
    } catch (e) {
      console.error("ttStatus", p.id, e);
    }
  }
  // Bài kẹt ở "đang đăng" quá 10 phút (máy chủ bị ngắt giữa chừng)
  const stuck = await db
    .update(P)
    .set({ status: "failed", error: "Bị gián đoạn khi đang đăng. Bấm Thử lại.", updatedAt: new Date() })
    .where(and(eq(P.status, "publishing"), lt(P.updatedAt, new Date(now.getTime() - 10 * 60_000))))
    .returning({ contentId: P.contentId });
  stuck.forEach((s) => touched.add(s.contentId));
  for (const id of touched) await syncContentStatus(id);
  return { due: due.length, checked: sent.length, stuck: stuck.length };
}

/** Gọi processDue tối đa 1 lần/phút khi có người mở trang (dự phòng khi chưa có QStash). */
export async function lazyTick() {
  try {
    const [row] = await db.select().from(schema.settings).where(eq(schema.settings.key, "publish:lastTick"));
    const last = Number((row?.value as { t?: number } | undefined)?.t ?? 0);
    if (Date.now() - last < 60_000) return;
    await db
      .insert(schema.settings)
      .values({ key: "publish:lastTick", value: { t: Date.now() } })
      .onConflictDoUpdate({ target: schema.settings.key, set: { value: { t: Date.now() }, updatedAt: new Date() } });
    await processDue();
  } catch (e) {
    console.error("lazyTick", e);
  }
}

