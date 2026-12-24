"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import Logo from "./Logo";
import { api } from "@/lib/client";
import { LangSwitch, useT } from "./I18n";

type Props = {
  user: { name: string; role: "owner" | "member" };
  spend: { month: number; limit: number | null } | null;
};

const I = {
  home: <path d="M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z" />,
  spark: <path d="M12 3l2.2 5.8L20 11l-5.8 2.2L12 19l-2.2-5.8L4 11l5.8-2.2z" />,
  chat: <path d="M4 5h16v11H8l-4 4z" />,
  code: <path d="M8 7l-5 5 5 5M16 7l5 5-5 5" />,
  clock: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>,
  gear: <><circle cx="12" cy="12" r="3" /><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9 7 7M17 17l2.1 2.1M4.9 19.1 7 17M17 7l2.1-2.1" /></>,
};
const Icon = ({ d }: { d: React.ReactNode }) => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">{d}</svg>
);

export default function Nav({ user, spend }: Props) {
  const path = usePathname();
  const router = useRouter();
  const { t } = useT();
  const owner = user.role === "owner";
  const on = (href: string) => (href === "/" ? path === "/" : path.startsWith(href)) ? "on" : "";
  const pct = spend?.limit ? Math.min(100, Math.round((spend.month / spend.limit) * 100)) : null;
  const [sheet, setSheet] = useState(false);
  useEffect(() => setSheet(false), [path]);

  async function logout() {
    await api("/api/auth/logout", { method: "POST", json: {} }).catch(() => {});
    router.replace("/login");
    router.refresh();
  }

  const tabs = owner
    ? [["/", t("Tổng quan"), I.home], ["/creator", "Creator", I.spark], ["/chat", "Chat", I.chat], ["/code", "Code", I.code], ["/settings", t("Cài đặt"), I.gear]]
    : [["/creator", "Creator", I.spark], ["/creator/calendar", t("Lịch đăng"), I.clock], ["/settings", t("Tài khoản"), I.gear]];
  const tabOn = (href: string) => {
    if (href === "/") return path === "/";
    if (!owner && href === "/creator") return path.startsWith("/creator") && !path.startsWith("/creator/calendar");
    return path.startsWith(href);
  };

  return (
    <>
    {/* Điện thoại: thanh trên + thanh tab dưới đáy */}
    <header className="mtop">
      <Link href={owner ? "/" : "/creator"} className="logo" aria-label="AILAB"><Logo />AILAB</Link>
      {owner && spend && (
        <span className={`badge ${pct != null && pct >= 100 ? "bad" : pct != null && pct >= 80 ? "warn" : ""}`} style={{ marginLeft: "auto" }}>
          ${spend.month.toFixed(2)}{spend.limit != null ? ` / $${spend.limit}` : ""}
        </span>
      )}
      <button className="avatar" style={owner && spend ? undefined : { marginLeft: "auto" }} aria-label={t("Tài khoản")} aria-expanded={sheet} onClick={() => setSheet((v) => !v)}>
        {user.name.slice(0, 1).toUpperCase()}
      </button>
    </header>
    {sheet && (
      <div className="msheet-bg" onClick={() => setSheet(false)}>
        <div className="card msheet" role="dialog" aria-label={t("Tài khoản")} onClick={(e) => e.stopPropagation()}>
          <div className="row">
            <div className="stack" style={{ gap: 0, flex: 1 }}><b>{user.name}</b><span className="muted" style={{ fontSize: 12 }}>{owner ? t("Chủ") : t("Thành viên")}</span></div>
            <button className="btn sm" onClick={logout}>{t("Thoát")}</button>
          </div>
          <div className="row between"><span className="muted" style={{ fontSize: 12 }}>{t("Ngôn ngữ")}</span><LangSwitch /></div>
          {owner && <Link className="btn" href="/creator/calendar">{t("Lịch đăng")}</Link>}
          {owner && <Link className="btn" href="/code/paste">{t("Dán code")}</Link>}
          {owner && <span className="muted" style={{ fontSize: 12 }}>{t("Schedule (quản lý công việc): sắp có")}</span>}
        </div>
      </div>
    )}
    <nav className="mbar" aria-label={t("Điều hướng (điện thoại)")}>
      {tabs.map(([href, label, icon]) => (
        <Link key={href as string} href={href as string} className={tabOn(href as string) ? "on" : ""} aria-current={tabOn(href as string) ? "page" : undefined}>
          <Icon d={icon} /><span>{label as string}</span>
        </Link>
      ))}
    </nav>

    <nav className="nav" aria-label={t("Điều hướng chính")}>
      <div className="logo"><Logo />AILAB</div>
      <span className="sec">WORKSPACE</span>
      {owner && <Link className={on("/")} href="/"><Icon d={I.home} />{t("Tổng quan")}</Link>}
      <Link className={on("/creator")} href="/creator"><Icon d={I.spark} />AI Creator</Link>
      {owner && <Link className={on("/code")} href="/code"><Icon d={I.code} />Code</Link>}
      {owner && <span className="soon"><Icon d={I.clock} />Schedule<span className="badge" style={{ marginLeft: "auto" }}>{t("SẮP CÓ")}</span></span>}
      <span className="sec">{t("HỆ THỐNG")}</span>
      <Link className={on("/settings")} href="/settings"><Icon d={I.gear} />{owner ? t("Cài đặt chung") : t("Tài khoản")}</Link>
      <div className="foot">
        {owner && spend && (
          <div className="card" style={{ padding: 14, gap: 8 }}>
            <div className="row between mono" style={{ fontSize: 11, color: "var(--muted)" }}>
              <span>{t("CHI PHÍ AI · THÁNG")}</span>{pct != null && <span style={{ color: "var(--accent-2)" }}>{pct}%</span>}
            </div>
            {pct != null && <div className={`bar ${pct >= 100 ? "bad" : pct >= 80 ? "warn" : ""}`}><div style={{ width: `${pct}%` }} /></div>}
            <div style={{ fontSize: 13 }}>${spend.month.toFixed(2)} <span className="muted">/ {spend.limit != null ? `$${spend.limit}` : t("không giới hạn")}</span></div>
          </div>
        )}
        <div className="row" style={{ padding: "6px 8px 0" }}>
          <div style={{ width: 34, height: 34, borderRadius: "50%", border: "1px solid var(--accent)", display: "grid", placeItems: "center", font: "600 13px var(--head)", color: "var(--accent-2)" }}>
            {user.name.slice(0, 1).toUpperCase()}
          </div>
          <div className="stack" style={{ gap: 0, flex: 1, minWidth: 0 }}>
            <span style={{ fontWeight: 600 }}>{user.name}</span>
            <span className="muted" style={{ fontSize: 12 }}>{owner ? t("Chủ") : t("Thành viên")}</span>
          </div>
          <button className="btn sm" onClick={logout} aria-label={t("Đăng xuất")}>{t("Thoát")}</button>
        </div>
        <div className="row between" style={{ padding: "0 8px" }}><span className="muted mono" style={{ fontSize: 11 }}>{t("Ngôn ngữ")}</span><LangSwitch /></div>
      </div>
    </nav>
    </>
  );
}
