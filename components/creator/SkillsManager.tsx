"use client";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { api, errMsg, fmtTime } from "@/lib/client";
import { useT } from "@/components/I18n";

type SkillRow = { id: string; slug: string; name: string; area: string; description: string; version: number; lessons: number; examples: number; firstPassRate: number | null; currentVersionRate: number | null; signals: number; pendingLessons: number };
type Detail = {
  skill: { id: string; slug: string; name: string; description: string; instructions: string; version: number; lessons: { id: string; text: string; addedAt: string }[]; examples: { contentId: string; title: string }[] };
  versions: { version: number; note: string | null; createdAt: string; lessons: number; reviewed: number; firstPassRate: number | null }[];
  pendingLessons: { id: string; text: string; evidence: string[]; createdAt: string }[];
  unusedSignals: number;
};
const pct = (v: number | null) => (v == null ? "—" : `${Math.round(v * 100)}%`);

export default function SkillsManager() {
  const { t, locale } = useT();
  const [rows, setRows] = useState<SkillRow[]>([]);
  const [sel, setSel] = useState<string | null>(null);
  const [d, setD] = useState<Detail | null>(null);
  const [instr, setInstr] = useState("");
  const [desc, setDesc] = useState("");
  const [note, setNote] = useState("");
  const [edits, setEdits] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  const loadList = useCallback(async () => { const r = await api("/api/creator/skills"); setRows(r.skills); return r.skills as SkillRow[]; }, []);
  const loadOne = useCallback(async (id: string) => {
    const r: Detail = await api(`/api/creator/skills/${id}`);
    setD(r); setInstr(r.skill.instructions); setDesc(r.skill.description); setNote(""); setEdits({});
  }, []);
  useEffect(() => { loadList().then((s) => s[0] && setSel((x) => x ?? s[0].id)).catch((e) => setErr(errMsg(e))); }, [loadList]);
  useEffect(() => { if (sel) loadOne(sel).catch((e) => setErr(errMsg(e))); }, [sel, loadOne]);

  async function act(fn: () => Promise<unknown>, ok?: string) {
    setBusy(true); setErr(""); setMsg("");
    try { const r = await fn(); if (ok) setMsg(typeof ok === "string" ? ok : ""); await Promise.all([loadList(), sel && loadOne(sel)]); return r; }
    catch (e) { setErr(errMsg(e)); } finally { setBusy(false); }
  }

  return (
    <>
      <header className="stack" style={{ gap: 6 }}><Link href="/creator" className="eyebrow">← AI Creator</Link><h1>AI Skill</h1></header>
      <p className="muted" style={{ margin: 0 }}>{t("Skill là hướng dẫn cho Claude, kèm bài học rút từ chỉnh sửa và ví dụ bài được duyệt ngay. Mỗi thay đổi tạo một phiên bản mới, quay lại được.")}</p>
      {msg && <div className="success">{msg}</div>}
      {err && <div className="error" role="alert">{err}</div>}
      <div className="split">
        <aside className="side card" style={{ gap: 8 }}>
          {rows.map((s) => (
            <button key={s.id} className={`tpl ${sel === s.id ? "on" : ""}`} onClick={() => setSel(s.id)}>
              <span className="row between" style={{ width: "100%" }}><b>{s.name}</b><span className="mono" style={{ fontSize: 12, color: "var(--muted)" }}>v{s.version}</span></span>
              <span className="muted" style={{ fontSize: 12 }}>{t("Duyệt ngay: {rate} · {n} bài học", { rate: pct(s.firstPassRate), n: s.lessons })}{s.pendingLessons ? t(" · {n} chờ duyệt", { n: s.pendingLessons }) : ""}</span>
            </button>
          ))}
        </aside>
        {d && (
          <section className="main stack" style={{ gap: 16 }}>
            {d.pendingLessons.length > 0 && (
              <section className="card" style={{ borderColor: "rgba(167,139,250,.5)" }}>
                <h2>{t("Bài học mới chờ duyệt")}</h2>
                {d.pendingLessons.map((l) => (
                  <div key={l.id} className="row" style={{ padding: 10, border: "1px solid var(--border)", borderRadius: 10 }}>
                    <input className="input" style={{ flex: 1, minWidth: 200 }} aria-label={t("Nội dung bài học")} value={edits[l.id] ?? l.text} onChange={(e) => setEdits({ ...edits, [l.id]: e.target.value })} />
                    <span className="muted" style={{ fontSize: 12 }}>{t("từ {n} bài", { n: l.evidence.length })}</span>
                    <button className="btn sm primary" disabled={busy} onClick={() => act(() => api(`/api/creator/skills/${d.skill.id}/lessons`, { method: "PATCH", json: { lessonId: l.id, action: "accept", text: edits[l.id] } }), t("Đã thêm bài học, skill lên phiên bản mới."))}>{t("Giữ")}</button>
                    <button className="btn sm" disabled={busy} onClick={() => act(() => api(`/api/creator/skills/${d.skill.id}/lessons`, { method: "PATCH", json: { lessonId: l.id, action: "reject" } }))}>{t("Bỏ")}</button>
                  </div>
                ))}
              </section>
            )}

            <section className="card">
              <div className="row between">
                <h2>{t("Rút bài học từ chỉnh sửa")}</h2>
                <button className="btn" disabled={busy || d.unusedSignals < 3} onClick={() => act(async () => {
                  const r = await api(`/api/creator/skills/${d.skill.id}/extract`, { method: "POST", json: {} });
                  setMsg(r.created ? t("Claude đề xuất {n} bài học từ {signals} bài.", { n: r.created, signals: r.signals }) : t("Đã đọc {signals} bài nhưng chưa thấy quy tắc lặp lại.", { signals: r.signals }));
                })}>{busy ? t("Đang phân tích…") : t("Rút bài học")}</button>
              </div>
              <p className="muted" style={{ margin: 0, fontSize: 13 }}>{t("Có {n} bài đã duyệt chưa được phân tích (cần ít nhất 3). Bài học chỉ vào skill khi bạn bấm Giữ.", { n: d.unusedSignals })}</p>
            </section>

            <section className="card">
              <h2>{t("Bài học đang áp dụng ({n}/20)", { n: d.skill.lessons.length })}</h2>
              {d.skill.lessons.length === 0 && <span className="muted">{t("Chưa có bài học.")}</span>}
              {d.skill.lessons.map((l) => (
                <div key={l.id} className="row between" style={{ fontSize: 14 }}>
                  <span>• {l.text}</span>
                  <button className="btn sm" aria-label={t("Bỏ bài học {text}", { text: l.text })} disabled={busy} onClick={() => confirm(t("Bỏ bài học này?")) && act(() => api(`/api/creator/skills/${d.skill.id}/lessons?lessonId=${l.id}`, { method: "DELETE" }), t("Đã bỏ bài học."))}>{t("Bỏ")}</button>
                </div>
              ))}
              <span className="muted" style={{ fontSize: 13 }}>{t("Ví dụ mẫu tự lưu (bài duyệt ngay lần đầu):")} {d.skill.examples.length ? d.skill.examples.map((e) => e.title).join(", ") : t("chưa có")}</span>
            </section>

            <section className="card">
              <h2>{t("Hướng dẫn (SKILL.md) · v{v}", { v: d.skill.version })}</h2>
              <label className="f">{t("Khi nào dùng skill này")}<input className="input" value={desc} onChange={(e) => setDesc(e.target.value)} /></label>
              <textarea className="input mono" rows={16} style={{ fontSize: 13 }} value={instr} onChange={(e) => setInstr(e.target.value)} aria-label={t("Hướng dẫn skill")} />
              <div className="row">
                <input className="input" style={{ flex: 1, minWidth: 200 }} placeholder={t("Ghi chú thay đổi (tuỳ chọn)")} aria-label={t("Ghi chú thay đổi")} value={note} onChange={(e) => setNote(e.target.value)} />
                <button className="btn primary" disabled={busy || (instr === d.skill.instructions && desc === d.skill.description)} onClick={() => act(() => api(`/api/creator/skills/${d.skill.id}`, { method: "PUT", json: { instructions: instr, description: desc, note } }), t("Đã lưu phiên bản mới."))}>{t("Lưu phiên bản mới")}</button>
              </div>
            </section>

            <section className="card">
              <h2>{t("Lịch sử phiên bản")}</h2>
              <div className="scroll-x"><table className="t">
                <thead><tr><th>{t("BẢN")}</th><th>{t("THAY ĐỔI")}</th><th>{t("BÀI HỌC")}</th><th>{t("ĐÃ DUYỆT")}</th><th>{t("DUYỆT NGAY")}</th><th>{t("LÚC")}</th><th></th></tr></thead>
                <tbody>{d.versions.map((v) => (
                  <tr key={v.version}>
                    <td className="mono">v{v.version}{v.version === d.skill.version ? " ●" : ""}</td><td>{v.note ?? "—"}</td><td>{v.lessons}</td><td>{v.reviewed}</td>
                    <td className="mono" style={{ color: v.firstPassRate == null ? undefined : v.firstPassRate >= 0.7 ? "var(--ok)" : v.firstPassRate < 0.5 ? "var(--warn)" : undefined }}>{pct(v.firstPassRate)}</td>
                    <td className="mono">{fmtTime(v.createdAt, locale)}</td>
                    <td>{v.version !== d.skill.version && <button className="btn sm" disabled={busy} onClick={() => confirm(t("Quay lại nội dung của v{v}?", { v: v.version })) && act(() => api(`/api/creator/skills/${d.skill.id}/rollback`, { method: "POST", json: { version: v.version } }), t("Đã quay lại nội dung v{v}.", { v: v.version }))}>{t("Quay lại")}</button>}</td>
                  </tr>
                ))}</tbody>
              </table></div>
            </section>
          </section>
        )}
      </div>
    </>
  );
}
