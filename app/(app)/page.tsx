import Link from "next/link";
import { count, desc, eq, gte } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { pageAuth } from "@/lib/auth/session";
import { cachedLimits, cachedSpending } from "@/lib/ai/budget";
import { TZ } from "@/lib/tz";
import OpenChat from "@/components/chat/OpenChat";
import { getT } from "@/lib/i18n/server";

const ACTION_LABEL: Record<string, string> = {
  "auth.login": "Đăng nhập",
  "auth.local_login": "Vào thẳng (chạy thử local)",
  "auth.logout": "Đăng xuất",
  "auth.new_device": "Đăng nhập thiết bị mới",
  "auth.setup_owner": "Tạo tài khoản chủ",
  "auth.totp_enabled": "Đã bật 2FA",
  "auth.totp_failed": "Nhập sai mã 2FA",
  "auth.login_failed": "Nhập sai mật khẩu",
  "auth.password_changed": "Đã đổi mật khẩu",
  "member.password_reset": "Cấp lại mật khẩu thành viên",
  "auth.recovery_code_used": "Đã dùng mã khôi phục",
  "member.invite_created": "Tạo lời mời",
  "member.joined": "Thành viên mới tham gia",
  "member.updated": "Sửa quyền thành viên",
  "creator.request_created": "Yêu cầu nội dung mới",
  "creator.generated": "Tạo bài bằng AI",
  "creator.ai_edit": "Sửa bài bằng AI",
  "creator.submitted": "Đã gửi duyệt",
  "creator.approved": "Duyệt bài",
  "creator.changes_requested": "Yêu cầu sửa bài",
  "creator.lesson_accepted": "Thêm bài học cho skill",
  "drive.connected": "Đã kết nối Google Drive",
  "code.repo_added": "Thêm repo",
  "code.ai_edit": "Sửa code bằng AI",
  "code.committed": "Commit code",
  "code.undone": "Hoàn tác commit",
  "code.redeploy": "Redeploy Vercel",
  "code.workflow_dispatched": "Chạy workflow",
  "platform.connected": "Kết nối nền tảng",
  "publish.scheduled": "Lên lịch đăng bài",
  "publish.cancel": "Huỷ lịch đăng",
  "publish.done": "Đánh dấu đã đăng",
  "settings.limits_updated": "Đổi giới hạn chi phí",
  "settings.prices_updated": "Đổi bảng giá model",
};

export default async function Overview() {
  await pageAuth({ owner: true });
  const { t, locale } = await getT();
  const since = new Date(Date.now() - 7 * 24 * 3600 * 1000);
  const [s, limits, [{ members }], [{ calls }], logs, unverified] = await Promise.all([
    cachedSpending(),
    cachedLimits(),
    db.select({ members: count() }).from(schema.users).where(eq(schema.users.role, "member")),
    db.select({ calls: count() }).from(schema.usageLogs).where(gte(schema.usageLogs.createdAt, since)),
    db
      .select({ action: schema.auditLogs.action, createdAt: schema.auditLogs.createdAt, name: schema.users.name })
      .from(schema.auditLogs)
      .leftJoin(schema.users, eq(schema.users.id, schema.auditLogs.userId))
      .orderBy(desc(schema.auditLogs.id))
      .limit(8),
    db.select({ n: count() }).from(schema.modelPrices).where(eq(schema.modelPrices.verified, false)),
  ]);
  const pct = (v: number, l: number | null) => (l ? Math.min(100, Math.round((v / l) * 100)) : null);

  return (
    <>
      <header className="row between" style={{ alignItems: "flex-end" }}>
        <div className="stack" style={{ gap: 6 }}>
          <span className="eyebrow">{new Date().toLocaleDateString(locale, { weekday: "long", day: "2-digit", month: "2-digit", year: "numeric", timeZone: TZ })}</span>
          <h1>{t("Tổng quan")}</h1>
        </div>
        <div className="row">
          <Link className="btn" href="/settings">{t("Cài đặt")}</Link>
          <OpenChat className="btn primary">{t("Chat với Claude")}</OpenChat>
        </div>
      </header>

      {unverified[0].n > 0 && (
        <div className="notice">{t("Bảng giá model đang là giá ước tính. Vào")} <Link href="/settings">{t("Cài đặt chung → Chi phí")}</Link> {t("để đối chiếu và xác nhận, để thống kê chi phí chính xác.")}</div>
      )}

      <section className="grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))" }} aria-label={t("Chỉ số")}>
        {[
          { k: t("CHI PHÍ THÁNG"), v: `$${s.month.toFixed(2)}`, sub: limits.monthlyUsd != null ? `/ $${limits.monthlyUsd} · ${pct(s.month, limits.monthlyUsd)}%` : t("không giới hạn") },
          { k: t("CHI PHÍ HÔM NAY"), v: `$${s.day.toFixed(2)}`, sub: limits.dailyUsd != null ? `/ $${limits.dailyUsd}` : t("không giới hạn") },
          { k: t("LƯỢT GỌI AI · 7 NGÀY"), v: String(calls), sub: "Chat, AI Creator, Code" },
          { k: t("THÀNH VIÊN"), v: String(members), sub: t("chỉ dùng AI Creator") },
        ].map((c) => (
          <div key={c.k} className="card stat"><span className="k">{c.k}</span><span className="v">{c.v}</span><span className="muted" style={{ fontSize: 13 }}>{c.sub}</span></div>
        ))}
      </section>

      <div className="grid">
        <section className="card">
          <div className="row between"><h2>{t("Các mảng")}</h2></div>
          {[
            { href: "/creator", name: "AI Creator", desc: "Thư viện content, tạo bài, duyệt, AI Skill", badge: "Sẵn sàng" },
            { href: "/code", name: "Code", desc: "Chat với Claude để sửa cả repo, commit, deploy", badge: "Sẵn sàng" },
            { href: "/chat", name: "Chat AI", desc: "Chat với Claude, có ghi token và chi phí", badge: "Sẵn sàng" },
          ].map((m) => (
            <Link key={m.href} href={m.href} className="row between" style={{ padding: 12, borderRadius: 10, border: "1px solid var(--border)", background: "rgba(12,34,80,.5)", color: "inherit" }}>
              <span className="stack" style={{ gap: 2 }}><b>{m.name}</b><span className="muted" style={{ fontSize: 13 }}>{t(m.desc)}</span></span>
              <span className={`badge ${m.badge === "Sẵn sàng" ? "ok" : ""}`}>{t(m.badge)}</span>
            </Link>
          ))}
        </section>
        <section className="card">
          <div className="row between"><h2>{t("Hoạt động gần đây")}</h2><Link href="/settings?tab=log" style={{ fontSize: 13 }}>{t("Xem nhật ký")}</Link></div>
          {logs.length === 0 && <p className="muted">{t("Chưa có hoạt động.")}</p>}
          {logs.map((l, i) => (
            <div key={i} className="row between" style={{ fontSize: 14 }}>
              <span>{ACTION_LABEL[l.action] ? t(ACTION_LABEL[l.action]) : l.action}{l.name ? <span className="muted"> · {l.name}</span> : null}</span>
              <span className="mono muted" style={{ fontSize: 12 }}>{l.createdAt.toLocaleString(locale, { timeZone: TZ, dateStyle: "short", timeStyle: "short" })}</span>
            </div>
          ))}
        </section>
      </div>
    </>
  );
}
