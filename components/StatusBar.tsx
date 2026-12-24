"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { api, fmtUsd, openChatPanel } from "@/lib/client";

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
    : s.ai.mode === "mock" ? { dot: "warn", text: "AI giả lập", tip: "AI_MOCK=1: Claude trả lời giả, không tốn tiền" }
    : s.ai.mode === "worker" ? { dot: workerUp ? "ok" : "bad", text: `Máy nhà${s.ai.host ? ` · ${s.ai.host}` : ""}`, tip: workerUp ? "AI chạy bằng gói Claude trên máy tại nhà" : "Lâu rồi chưa thấy máy tại nhà. Kiểm tra máy đã bật và worker đang chạy" }
    : { dot: s.ai.hasKey ? "ok" : "bad", text: "Claude API", tip: s.ai.hasKey ? "AI chạy qua API key" : "Chưa đặt ANTHROPIC_API_KEY" };
  const pct = s?.month.limit ? Math.min(100, Math.round((s.month.usd / s.month.limit) * 100)) : null;
  const mLv = s ? level(s.month.usd, s.month.limit, s.warnPct) : "";
  const dLv = s ? level(s.today.usd, s.today.limit, s.warnPct) : "";

  return (
    <>
      {pop && s && (
        <div className="card sbar-pop" role="dialog" aria-label="Dùng AI hôm nay">
          <div className="row between"><h2>Dùng AI hôm nay</h2><button className="btn sm" onClick={() => setPop(false)} aria-label="Đóng">✕</button></div>
          {!s.today.byArea.length ? <span className="muted">Hôm nay chưa gọi AI lần nào.</span> : (
            <table className="t">
              <thead><tr><th>MẢNG</th><th>LƯỢT</th><th>VÀO</th><th>RA</th><th>TIỀN</th></tr></thead>
              <tbody>{s.today.byArea.map((a) => <tr key={a.area}><td>{AREA[a.area] ?? a.area}</td><td>{a.calls}</td><td>{tok(a.input)}</td><td>{tok(a.output)}</td><td>{fmtUsd(a.usd)}</td></tr>)}</tbody>
            </table>
          )}
          <span className="muted" style={{ fontSize: 13 }}>
            Hôm nay {fmtUsd(s.today.usd)}{s.today.limit != null && ` / $${s.today.limit}`} · Tháng {fmtUsd(s.month.usd)}{s.month.limit != null && ` / $${s.month.limit}`}
            {s.ai.lastModel && <><br />Model dùng gần nhất: {s.ai.lastModel}</>}
            {s.ai.mode === "worker" && <><br />Chạy bằng gói Claude nên không tính tiền API.</>}
          </span>
          <Link className="btn sm" style={{ alignSelf: "flex-start" }} href="/settings?tab=cost">Giới hạn và thống kê</Link>
        </div>
      )}
      <footer className="sbar" aria-label="Thanh trạng thái">
        <div className="grp l">
          <button className="it" onClick={toggleNav} title="Ẩn/hiện menu bên trái" aria-label="Ẩn/hiện menu bên trái">☰</button>
          {!online ? <span className="it bad"><i className="dot bad" />Mất mạng</span>
            : failed ? <button className="it warn" onClick={() => load()} title="Không tải được số liệu, bấm để thử lại"><i className="dot warn" />Thử lại</button>
            : ai ? <Link className="it" href="/settings?tab=connect" title={ai.tip}><i className={`dot ${ai.dot}`} />{ai.text}</Link>
            : <span className="it">Đang tải…</span>}
          {!!s?.failed && <Link className="it bad" href="/creator/calendar" title="Bài đăng bị lỗi">⚠ {s.failed} bài lỗi</Link>}
          {!!s?.review && <Link className="it" href="/creator" title="Bài đang chờ duyệt">✓ {s.review} chờ duyệt</Link>}
          {!!s?.drafts && <Link className="it" href="/code" title="Sửa code chưa commit">✎ {s.drafts} nháp code</Link>}
          {s?.next && <Link className="it opt" href="/creator/calendar" title="Bài đăng kế tiếp">◷ {s.next.platform === "facebook" ? "Facebook" : "TikTok"} {new Date(s.next.at).toLocaleString("vi-VN", { timeZone: s.tz, day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}</Link>}
          {s?.overrideUntil && <Link className="it warn opt" href="/settings?tab=cost" title="Đang mở tạm giới hạn chi phí">Mở giới hạn tới {new Date(s.overrideUntil).toLocaleTimeString("vi-VN", { timeZone: s.tz, hour: "2-digit", minute: "2-digit" })}</Link>}
        </div>
        <div className="grp">
          {s && (
            <>
              <button className="it" aria-expanded={pop} onClick={() => setPop((v) => !v)} title={`Token hôm nay: ${s.today.input.toLocaleString("vi-VN")} vào, ${s.today.output.toLocaleString("vi-VN")} ra. Bấm để xem chi tiết`}>↑{tok(s.today.input)} ↓{tok(s.today.output)} · {s.today.calls} lượt</button>
              <button className={`it ${dLv}`} aria-expanded={pop} onClick={() => setPop((v) => !v)} title="Chi phí hôm nay">Ngày {fmtUsd(s.today.usd)}{s.today.limit != null && `/$${s.today.limit}`}</button>
              <Link className={`it ${mLv}`} href="/settings?tab=cost" title="Chi phí tháng này">Tháng {fmtUsd(s.month.usd)}{s.month.limit != null && `/$${s.month.limit}`}{pct != null && <span className={`bar ${mLv}`}><div style={{ width: `${pct}%` }} /></span>}</Link>
              <span className="it opt" title={s.version ? "Phiên bản đang chạy (commit)" : "Đang chạy trên máy"}>{s.version ?? "local"}</span>
              {now && <span className="it opt" title={`Giờ theo ${s.tz}`}>{now.toLocaleTimeString("vi-VN", { timeZone: s.tz, hour: "2-digit", minute: "2-digit" })}</span>}
            </>
          )}
          {path !== "/chat" && <button className="it" onClick={openChatPanel} title="Mở/đóng chat với Claude">Chat</button>}
        </div>
      </footer>
    </>
  );
}
