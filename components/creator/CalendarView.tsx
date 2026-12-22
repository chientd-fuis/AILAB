"use client";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { api, errMsg } from "@/lib/client";
import { PUB_STATUS } from "./PublishPanel";

type Item = { id: string; contentId: string; platform: "facebook" | "tiktok"; mode: string; status: string; scheduledAt: string; publishedAt: string | null; permalink: string | null; error: string | null; title: string; accountName: string | null };
type Todo = { id: string; contentId: string; title: string; scheduledAt: string; status: string; platform: string };
const DOW = ["T2", "T3", "T4", "T5", "T6", "T7", "CN"];
const key = (d: Date) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
const hm = (d: Date) => d.toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit", hour12: false });

export default function CalendarView() {
  const [month, setMonth] = useState(() => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 1); });
  const [items, setItems] = useState<Item[] | null>(null);
  const [todo, setTodo] = useState<Todo[]>([]);
  const [err, setErr] = useState("");
  const [mounted, setMounted] = useState(false);
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [sel, setSel] = useState<string | null>(null);
  useEffect(() => setMounted(true), []);

  // Lưới bắt đầu từ thứ Hai của tuần chứa ngày 1, đủ 6 tuần
  const days = useMemo(() => {
    const start = new Date(month);
    start.setDate(1 - ((month.getDay() + 6) % 7));
    return Array.from({ length: 42 }, (_, i) => new Date(start.getFullYear(), start.getMonth(), start.getDate() + i));
  }, [month]);

  useEffect(() => {
    if (!mounted) return;
    setItems(null);
    const from = days[0], to = new Date(days[41].getTime() + 86400e3);
    api(`/api/publications?from=${from.toISOString()}&to=${to.toISOString()}`)
      .then((r) => { setItems(r.items); setTodo(r.todo); })
      .catch((e) => setErr(errMsg(e)));
  }, [days, mounted]);

  const byDay = useMemo(() => {
    const m = new Map<string, Item[]>();
    for (const it of items ?? []) {
      const k = key(new Date(it.scheduledAt));
      m.set(k, [...(m.get(k) ?? []), it]);
    }
    return m;
  }, [items]);
  const today = key(new Date());
  if (!mounted) return <span className="muted">Đang tải…</span>;
  const shift = (n: number) => setMonth(new Date(month.getFullYear(), month.getMonth() + n, 1));

  return (
    <>
      <header className="row between" style={{ alignItems: "flex-end" }}>
        <div className="stack" style={{ gap: 6 }}><Link href="/creator" className="eyebrow">← AI Creator</Link><h1>Lịch đăng</h1></div>
        <div className="row">
          <button className="btn" aria-label="Tháng trước" onClick={() => shift(-1)}>‹</button>
          <b style={{ minWidth: 130, textAlign: "center" }}>Tháng {month.getMonth() + 1}/{month.getFullYear()}</b>
          <button className="btn" aria-label="Tháng sau" onClick={() => shift(1)}>›</button>
          <button className="btn" onClick={() => { const d = new Date(); setMonth(new Date(d.getFullYear(), d.getMonth(), 1)); }}>Hôm nay</button>
        </div>
      </header>
      {err && <div className="error" role="alert">{err}</div>}

      {todo.length > 0 && (
        <section className="card" style={{ borderColor: "rgba(251,191,36,.5)" }}>
          <h2>Việc cần làm trên TikTok</h2>
          {todo.map((t) => (
            <Link key={t.id} href={`/creator/${t.contentId}`} className="row between" style={{ color: "var(--text)", textDecoration: "none", fontSize: 14 }}>
              <span>{t.title}</span>
              <span className={`badge ${PUB_STATUS[t.status]?.cls ?? ""}`}>{PUB_STATUS[t.status]?.label ?? t.status}</span>
            </Link>
          ))}
        </section>
      )}

      <section className="card">
        <div className="row" style={{ gap: 14, fontSize: 13 }}>
          <span className="row" style={{ gap: 6 }}><span className="dot" style={{ background: "#60A5FA" }} /> Facebook</span>
          <span className="row" style={{ gap: 6 }}><span className="dot" style={{ background: "#F472B6" }} /> TikTok</span>
          {items === null && <span className="muted">Đang tải…</span>}
        </div>
        <div className="cal" role="grid" aria-label={`Lịch tháng ${month.getMonth() + 1}`}>
          {DOW.map((d) => <div key={d} className="dow">{d}</div>)}
          {days.map((d) => {
            const list = byDay.get(key(d)) ?? [];
            const k = key(d);
            return (
              <div key={d.toISOString()} className={`day ${d.getMonth() !== month.getMonth() ? "other" : ""} ${k === today ? "today" : ""} ${k === (sel ?? today) ? "sel" : ""}`}
                role="gridcell" tabIndex={0} aria-label={`Ngày ${d.getDate()}/${d.getMonth() + 1}: ${list.length} bài`}
                onClick={() => setSel(k)} onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && setSel(k)}>
                <span className="num">{d.getDate()}</span>
                <span className="dots" aria-hidden>{list.slice(0, 6).map((it) => <i key={it.id} style={{ background: it.platform === "facebook" ? "#60A5FA" : "#F472B6", opacity: it.status === "published" ? 0.5 : 1 }} />)}</span>
                {(expanded.has(k) ? list : list.slice(0, 4)).map((it) => {
                  const st = PUB_STATUS[it.status];
                  return (
                    <Link key={it.id} href={`/creator/${it.contentId}`} onClick={(e) => e.stopPropagation()} className={`ev ${it.platform === "facebook" ? "fb" : "tt"} ${it.status === "published" ? "done" : st?.cls === "bad" ? "bad" : st?.cls === "warn" ? "warn" : ""}`}
                      title={`${it.title} · ${it.accountName ?? (it.platform === "tiktok" ? "TikTok (đăng tay)" : "tài khoản đã gỡ")} · ${st?.label ?? it.status}${it.error ? ` · ${it.error}` : ""}`}>
                      {hm(new Date(it.scheduledAt))} {it.status === "published" ? "✓ " : it.status === "failed" ? "⚠ " : ""}{it.title}
                    </Link>
                  );
                })}
                {list.length > 4 && !expanded.has(k) && (
                  <button className="muted more" style={{ fontSize: 11, background: "none", border: 0, textAlign: "left", padding: 0, cursor: "pointer" }} onClick={(e) => { e.stopPropagation(); setExpanded((x) => new Set(x).add(k)); }}>+{list.length - 4} bài</button>
                )}
              </div>
            );
          })}
        </div>
      </section>

      <section className="card">
        {(() => {
          const k = sel ?? today;
          const d = days.find((x) => key(x) === k) ?? new Date();
          const list = byDay.get(k) ?? [];
          return (
            <>
              <h2>Ngày {d.getDate()}/{d.getMonth() + 1}</h2>
              {list.length === 0 ? <span className="muted">Không có bài nào.</span> : (
                <div className="agenda">
                  {list.map((it) => {
                    const st = PUB_STATUS[it.status];
                    return (
                      <Link key={it.id} href={`/creator/${it.contentId}`} className={it.platform === "facebook" ? "fb" : "tt"}>
                        <span className="mono" style={{ fontSize: 13, minWidth: 42 }}>{hm(new Date(it.scheduledAt))}</span>
                        <span className="stack" style={{ gap: 2, flex: 1, minWidth: 0 }}>
                          <b style={{ fontSize: 14, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{it.title}</b>
                          <span className="muted" style={{ fontSize: 12 }}>{it.platform === "facebook" ? "Facebook" : "TikTok"} · {it.accountName ?? (it.platform === "tiktok" ? "đăng tay" : "tài khoản đã gỡ")}</span>
                        </span>
                        <span className={`badge ${st?.cls ?? ""}`}>{st?.label ?? it.status}</span>
                      </Link>
                    );
                  })}
                </div>
              )}
            </>
          );
        })()}
      </section>
    </>
  );
}
