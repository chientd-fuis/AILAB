import { asc, eq, inArray } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { audit } from "@/lib/audit";
import { requireAuth } from "@/lib/auth/session";
import { getContent } from "@/lib/creator/access";
import { body, HttpError, route, rawStr } from "@/lib/http";
import { CAPTION_MAX, extractCaption } from "@/lib/publish/caption";
import { FB_MAX_SCHEDULE_MS } from "@/lib/publish/facebook";
import { assertCanSchedule, canSchedule } from "@/lib/publish/access";
import { enqueueTick } from "@/lib/publish/qstash";
import { lazyTick, runDue, submitFacebook, syncContentStatus } from "@/lib/publish/runner";
import { TT_MAX_BYTES } from "@/lib/publish/tiktok";
import { esc, notify } from "@/lib/telegram";
import { fmtVN } from "@/lib/tz";
import { getT } from "@/lib/i18n/server";

type Ctx = { params: Promise<{ id: string }> };
const P = schema.publications;
const PUBLISHABLE = ["approved", "scheduled", "published"];

export const maxDuration = 300;

/** Các lần đăng của bài + caption gợi ý + tài khoản để chọn. */
export const GET = route<Ctx>(async (_req, { params }) => {
  const { user } = await requireAuth();
  const c = await getContent((await params).id);
  await lazyTick();
  const A = schema.platformAccounts;
  const [pubs, accounts, approved] = await Promise.all([
    db.select().from(P).where(eq(P.contentId, c.id)).orderBy(asc(P.scheduledAt)),
    db.select({ id: A.id, platform: A.platform, name: A.name, status: A.status }).from(A).where(eq(A.active, true)).orderBy(asc(A.platform), asc(A.name)),
    c.approvedVersionId ? db.select({ body: schema.contentVersions.body }).from(schema.contentVersions).where(eq(schema.contentVersions.id, c.approvedVersionId)) : Promise.resolve([]),
  ]);
  const names = new Map(accounts.map((a) => [a.id, a.name]));
  const { t } = await getT();
  return {
    publications: pubs.map((p) => ({ ...p, accountName: p.accountId ? names.get(p.accountId) ?? t("(tài khoản đang tắt)") : p.platform === "tiktok" && p.mode === "manual" ? t("TikTok (đăng tay)") : t("(tài khoản đã gỡ)") })),
    accounts,
    suggestedCaption: approved[0] ? extractCaption(approved[0].body) : "",
    can: { schedule: canSchedule(user) && PUBLISHABLE.includes(c.status) },
  };
});

type Target = { accountId: string | null; platform: "facebook" | "tiktok"; mode: "auto" | "inbox" | "manual" };

/**
 * Lên lịch / đăng ngay lên nhiều tài khoản.
 * body: { targets: [{accountId|null, platform, mode}], caption, assetIds, when: "now" | ISO }
 */
export const POST = route<Ctx>(async (req, { params }) => {
  const { user } = await requireAuth();
  assertCanSchedule(user);
  const c = await getContent((await params).id);
  if (!PUBLISHABLE.includes(c.status)) throw new HttpError(409, "Bài phải được duyệt trước khi đăng");
  const b = await body(req);
  const caption = rawStr(b.caption, "caption", 60000).trim();
  const targets = (Array.isArray(b.targets) ? b.targets : []).slice(0, 10) as Target[];
  if (!targets.length) throw new HttpError(400, "Chọn ít nhất một nơi đăng");
  const now = new Date();
  const when = b.when === "now" ? now : new Date(String(b.when));
  if (Number.isNaN(when.getTime())) throw new HttpError(400, "Thời gian không hợp lệ");
  if (b.when !== "now" && when.getTime() < now.getTime() + 60_000) throw new HttpError(400, "Giờ hẹn phải sau hiện tại ít nhất 1 phút");

  const assetIds = (Array.isArray(b.assetIds) ? b.assetIds : []).map(String).slice(0, 10);
  const assets = assetIds.length ? await db.select().from(schema.assets).where(inArray(schema.assets.id, assetIds)) : [];
  if (assets.length !== assetIds.length || assets.some((a) => a.contentId !== c.id)) throw new HttpError(400, "Ảnh/video không thuộc bài này");
  const video = assets.find((a) => a.mimeType.startsWith("video/"));

  // Kiểm tra từng nơi đăng trước, rồi mới tạo
  const A = schema.platformAccounts;
  const accIds = targets.map((t) => t.accountId).filter(Boolean) as string[];
  const accs = accIds.length ? await db.select().from(A).where(inArray(A.id, accIds)) : [];
  const plan = targets.map((t) => {
    if (t.platform === "tiktok" && t.mode === "manual" && !t.accountId) return { ...t, acc: null };
    const acc = accs.find((a) => a.id === t.accountId);
    if (!acc || !acc.active) throw new HttpError(400, "Tài khoản không tồn tại hoặc đang tắt");
    if (acc.status === "error") throw new HttpError(409, "{name} đang mất kết nối. Kết nối lại trong Cài đặt → Kết nối.", undefined, { name: acc.name });
    if (acc.platform !== t.platform) throw new HttpError(400, "Sai nền tảng");
    const mode = acc.platform === "facebook" ? "auto" : t.mode === "manual" ? "manual" : "inbox";
    if (acc.platform === "facebook" && when.getTime() - now.getTime() > FB_MAX_SCHEDULE_MS) throw new HttpError(400, "Facebook chỉ cho hẹn giờ tối đa khoảng 30 ngày");
    if (caption.length > CAPTION_MAX[acc.platform]) throw new HttpError(400, "Caption dài quá giới hạn {platform}", undefined, { platform: acc.platform === "tiktok" ? "TikTok (2.200 ký tự)" : "Facebook" });
    if (mode === "inbox" && !video) throw new HttpError(400, "Gửi vào TikTok cần chọn một video");
    if (mode === "inbox" && video && video.size > TT_MAX_BYTES) throw new HttpError(400, "Video quá lớn để gửi qua AILAB, hãy chọn đăng tay cho TikTok");
    return { ...t, mode, acc };
  });

  const created = [];
  for (const t of plan) {
    const [p] = await db
      .insert(P)
      .values({ contentId: c.id, accountId: t.acc?.id ?? null, platform: t.platform, mode: t.mode as Target["mode"], scheduledAt: when, caption, assetIds, createdBy: user.id })
      .returning();
    let out = p;
    if (p.platform === "facebook") out = await submitFacebook(p, now);
    else if (b.when === "now") out = await runDue(p, now);
    // Hẹn gọi tick đúng giờ cho việc AILAB phải tự làm (TikTok, Facebook < 10 phút) và để cập nhật trạng thái bài Facebook hẹn giờ.
    if (out.status === "scheduled") {
      const qid = await enqueueTick(new Date(when.getTime() + (out.nativeSchedule ? 120_000 : 0)));
      if (qid) out = (await db.update(P).set({ qstashId: qid }).where(eq(P.id, p.id)).returning())[0];
    }
    created.push(out);
  }
  await syncContentStatus(c.id);
  await audit(user.id, "publish.scheduled", { contentId: c.id, n: created.length, when: b.when === "now" ? "now" : when.toISOString() });
  if (b.when !== "now")
    await notify("group", `📅 <b>Đã lên lịch</b> “${esc(c.title)}”\n${plan.map((t) => `• ${t.platform === "facebook" ? "Facebook" : "TikTok"}${t.acc ? ` · ${esc(t.acc.name)}` : " (đăng tay)"}`).join("\n")}\nLúc ${fmtVN(when)}`);
  const failed = created.filter((x) => x.status === "failed");
  return { publications: created, failed: failed.length };
});
