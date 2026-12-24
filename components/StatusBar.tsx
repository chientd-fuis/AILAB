"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { api, fmtUsd, openChatPanel } from "@/lib/client";
import { useT } from "@/components/I18n";

type Area = { area: string; calls: number; usd: number; input: number; output: number };
type Status = {
  ai: { mode: "api" | "worker" | "mock"; seenAt: string | null; host: string | null; hasKey: boolean; lastModel: string | null };
  today: { usd: number; limit: number | null; calls: number; input: number; output: number; byArea: Area[] };
  month: { usd: number; limit: number | null };
  warnPct: number; overrideUntil: string | null;
  drafts: number; review: number; failed: number; next: { at: string; platform: string } | null;
  version: string | null; tz: string;
};

const AREA: Record<string, string> = { chat: "Chat AI", creator: "AI Creator", code: "Code" };
const REFRESH_MS = 5 * 60_000; // thưa để database được nghỉ khi rảnh
const tok = (n: number) => (n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `${(n / 1e3).toFixed(1)}k` : String(n));
const level = (v: number, l: number | null, warn: number) => (l == null ? "" : v >= l ? "bad" : v >= (l * warn) / 100 ? "warn" : "");

/** Thanh trạng thái cuối trang (máy tính): AI đang chạy bằng gì, việc đang chờ, token, tiền, phiên bản. */
export default function StatusBar() {
  const path = usePathname();
  const { t, locale } = useT();
  const [s, setS] = useState<Status | null>(null);
  const [failed, setFailed] = useState(false);
  const [online, setOnline] = useState(true);
  const [pop, setPop] = useState(false);
  const [now, setNow] = useState<Date | null>(null);
  const last = useRef(0);

  const load = useCallback(async (minAge = 0) => {
    if (Date.now() - last.current < minAge || !window.matchMedia("(min-width: 861px)").matches) return;
    last.current = Date.now();
    try { setS(await api<Status>("/api/status")); setFailed(false); } catch { setFailed(true); }
  }, []);

  useEffect(() => { load(30_000); setPop(false); }, [path, load]);
  useEffect(() => {
    const net = () => setOnline(navigator.onLine);
    const usage = () => load();
    // Tab bị ẩn thì không hỏi server; quay lại tab thì cập nhật ngay (nếu số liệu đã cũ hơn 1 phút)
    const visible = () => { if (!document.hidden) load(60_000); };
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") setPop(false); };
    net(); setNow(new Date());
    try { if (localStorage.getItem("ailab:nav") === "hide") document.documentElement.dataset.nav = "hide"; } catch {}
    const clock = setInterval(() => setNow(new Date()), 15_000);
    const poll = setInterval(() => { if (!document.hidden) load(); }, REFRESH_MS);
    window.addEventListener("online", net); window.addEventListener("offline", net);
    window.addEventListener("ailab:usage", usage); window.addEventListener("keydown", key);
    document.addEventListener("visibilitychange", visible);
    return () => {
      document.removeEventListener("visibilitychange", visible);
      clearInterval(clock); clearInterval(poll);
      window.removeEventListener("online", net); window.removeEventListener("offline", net);
      window.removeEventListener("ailab:usage", usage); window.removeEventListener("keydown", key);
    };
  }, [load]);

  function toggleNav() {
    const el = document.documentElement;
    const hide = el.dataset.nav !== "hide";
    if (hide) el.dataset.nav = "hide"; else delete el.dataset.nav;
    try { localStorage.setItem("ailab:nav", hide ? "hide" : "show"); } catch {}
  }

  const workerUp = !!s?.ai.seenAt && Date.now() - new Date(s.ai.seenAt).getTime() < 45 * 60_000;
  const ai = !s ? null
    : s.ai.mode === "mock" ? { dot: "warn", text: t("AI giả lập"), tip: t("AI_MOCK=1: Claude trả lời giả, không tốn tiền") }
    : s.ai.mode === "worker" ? { dot: workerUp ? "ok" : "bad", text: `${t("Máy nhà")}${s.ai.host ? ` · ${s.ai.host}` : ""}`, tip: workerUp ? t("AI chạy bằng gói Claude trên máy tại nhà") : t("Lâu rồi chưa thấy máy tại nhà. Kiểm tra máy đã bật và worker đang chạy") }
    : { dot: s.ai.hasKey ? "ok" : "bad", text: "Claude API", tip: s.ai.hasKey ? t("AI chạy qua API key") : t("Chưa đặt ANTHROPIC_API_KEY") };
  const pct = s?.month.limit ? Math.min(100, Math.round((s.month.usd / s.month.limit) * 100)) : null;
  const mLv = s ? level(s.month.usd, s.month.limit, s.warnPct) : "";
  const dLv = s ? level(s.today.usd, s.today.limit, s.warnPct) : "";

  return (
    <>
      {pop && s && (
        <div className="card sbar-pop" role="dialog" aria-label={t("Dùng AI hôm nay")}>
          <div className="row between"><h2>{t("Dùng AI hôm nay")}</h2><button className="btn sm" onClick={() => setPop(false)} aria-label={t("Đóng")}>✕</button></div>
          {!s.today.byArea.length ? <span className="muted">{t("Hôm nay chưa gọi AI lần nào.")}</span> : (
            <table className="t">
              <thead><tr><th>{t("MẢNG")}</th><th>{t("LƯỢT")}</th><th>{t("VÀO")}</th><th>{t("RA")}</th><th>{t("TIỀN")}</th></tr></thead>
              <tbody>{s.today.byArea.map((a) => <tr key={a.area}><td>{AREA[a.area] ?? a.area}</td><td>{a.calls}</td><td>{tok(a.input)}</td><td>{tok(a.output)}</td><td>{fmtUsd(a.usd)}</td></tr>)}</tbody>
            </table>
          )}
          <span className="muted" style={{ fontSize: 13 }}>
            {t("Hôm nay")} {fmtUsd(s.today.usd)}{s.today.limit != null && ` / $${s.today.limit}`} · {t("Tháng")} {fmtUsd(s.month.usd)}{s.month.limit != null && ` / $${s.month.limit}`}
            {s.ai.lastModel && <><br />{t("Model dùng gần nhất: {model}", { model: s.ai.lastModel })}</>}
            {s.ai.mode === "worker" && <><br />{t("Chạy bằng gói Claude nên không tính tiền API.")}</>}
          </span>
          <Link className="btn sm" style={{ alignSelf: "flex-start" }} href="/settings?tab=cost">{t("Giới hạn và thống kê")}</Link>
        </div>
      )}
      <footer className="sbar" aria-label={t("Thanh trạng thái")}>
        <div className="grp l">
          <button className="it" onClick={toggleNav} title={t("Ẩn/hiện menu bên trái")} aria-label={t("Ẩn/hiện menu bên trái")}>☰</button>
          {!online ? <span className="it bad"><i className="dot bad" />{t("Mất mạng")}</span>
            : failed ? <button className="it warn" onClick={() => load()} title={t("Không tải được số liệu, bấm để thử lại")}><i className="dot warn" />{t("Thử lại")}</button>
            : ai ? <Link className="it" href="/settings?tab=connect" title={ai.tip}><i className={`dot ${ai.dot}`} />{ai.text}</Link>
            : <span className="it">{t("Đang tải…")}</span>}
          {!!s?.failed && <Link className="it bad" href="/creator/calendar" title={t("Bài đăng bị lỗi")}>⚠ {t("{n} bài lỗi", { n: s.failed })}</Link>}
          {!!s?.review && <Link className="it" href="/creator" title={t("Bài đang chờ duyệt")}>✓ {t("{n} chờ duyệt", { n: s.review })}</Link>}
          {!!s?.drafts && <Link className="it" href="/code" title={t("Sửa code chưa commit")}>✎ {t("{n} nháp code", { n: s.drafts })}</Link>}
          {s?.next && <Link className="it opt" href="/creator/calendar" title={t("Bài đăng kế tiếp")}>◷ {s.next.platform === "facebook" ? "Facebook" : "TikTok"} {new Date(s.next.at).toLocaleString(locale, { timeZone: s.tz, day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}</Link>}
          {s?.overrideUntil && <Link className="it warn opt" href="/settings?tab=cost" title={t("Đang mở tạm giới hạn chi phí")}>{t("Mở giới hạn tới {time}", { time: new Date(s.overrideUntil).toLocaleTimeString(locale, { timeZone: s.tz, hour: "2-digit", minute: "2-digit" }) })}</Link>}
        </div>
        <div className="grp">
          {s && (
            <>
              <button className="it" aria-expanded={pop} onClick={() => setPop((v) => !v)} title={t("Token hôm nay: {input} vào, {output} ra. Bấm để xem chi tiết", { input: s.today.input.toLocaleString(locale), output: s.today.output.toLocaleString(locale) })}>↑{tok(s.today.input)} ↓{tok(s.today.output)} · {t("{n} lượt", { n: s.today.calls })}</button>
              <button className={`it ${dLv}`} aria-expanded={pop} onClick={() => setPop((v) => !v)} title={t("Chi phí hôm nay")}>{t("Ngày")} {fmtUsd(s.today.usd)}{s.today.limit != null && `/$${s.today.limit}`}</button>
              <Link className={`it ${mLv}`} href="/settings?tab=cost" title={t("Chi phí tháng này")}>{t("Tháng")} {fmtUsd(s.month.usd)}{s.month.limit != null && `/$${s.month.limit}`}{pct != null && <span className={`bar ${mLv}`}><div style={{ width: `${pct}%` }} /></span>}</Link>
              <span className="it opt" title={s.version ? t("Phiên bản đang chạy (commit)") : t("Đang chạy trên máy")}>{s.version ?? "local"}</span>
              {now && <span className="it opt" title={t("Giờ theo {tz}", { tz: s.tz })}>{now.toLocaleTimeString(locale, { timeZone: s.tz, hour: "2-digit", minute: "2-digit" })}</span>}
            </>
          )}
          {path !== "/chat" && <button className="it" onClick={openChatPanel} title={t("Mở/đóng chat với Claude")}>Chat</button>}
        </div>
      </footer>
    </>
  );
}
