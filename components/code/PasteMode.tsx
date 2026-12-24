"use client";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useState } from "react";
import { api, errMsg, fmtUsd } from "@/lib/client";
import { MODELS } from "@/lib/defaults";
import { useT } from "@/components/I18n";

function HlLoading() {
  const { t } = useT();
  return <p className="muted">{t("Đang tải bộ tô màu code…")}</p>;
}

// highlight.js chỉ tải khi thật sự mở code/diff, không nằm trong gói JS ban đầu của trang
const DiffView = dynamic(() => import("./DiffView"), { ssr: false, loading: () => <HlLoading /> });

const LANGS: [string, string][] = [["ts", "TypeScript"], ["tsx", "TSX"], ["js", "JavaScript"], ["py", "Python"], ["go", "Go"], ["php", "PHP"], ["java", "Java"], ["css", "CSS"], ["html", "HTML"], ["sql", "SQL"], ["json", "JSON"], ["sh", "Shell"], ["txt", "Khác"]];

export default function PasteMode() {
  const { t } = useT();
  const [code, setCode] = useState("");
  const [lang, setLang] = useState("ts");
  const [instruction, setInstruction] = useState("");
  const [model, setModel] = useState("claude-sonnet-5-5");
  const [res, setRes] = useState<{ content: string; summary: string; costUsd: number; before: string } | null>(null);
  const [view, setView] = useState<"diff" | "full">("diff");
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [err, setErr] = useState("");

  async function go() {
    setBusy(true); setErr(""); setCopied(false);
    try {
      const r = await api("/api/code/paste", { method: "POST", json: { code, instruction, model, language: LANGS.find((l) => l[0] === lang)?.[1] } });
      setRes({ ...r, before: code }); setView("diff");
    } catch (e) { setErr(errMsg(e)); } finally { setBusy(false); }
  }

  return (
    <>
      <header className="stack" style={{ gap: 6 }}><Link href="/code" className="eyebrow">← Code</Link><h1>{t("Dán code")}</h1></header>
      <p className="muted" style={{ margin: 0 }}>{t("Dán một đoạn code, nói cần sửa gì, xem diff rồi copy ra. Không cần repo, không lưu lại.")}</p>
      {err && <div className="error" role="alert">{err}</div>}
      <section className="card">
        <div className="row">
          <select className="input" style={{ maxWidth: 160 }} aria-label={t("Ngôn ngữ")} value={lang} onChange={(e) => setLang(e.target.value)}>{LANGS.map(([k, v]) => <option key={k} value={k}>{t(v)}</option>)}</select>
          <select className="input" style={{ maxWidth: 240 }} aria-label="Model" value={model} onChange={(e) => setModel(e.target.value)}>{MODELS.map((m) => <option key={m.id} value={m.id}>{t(m.label)}</option>)}</select>
        </div>
        <textarea className="input mono" rows={14} style={{ fontSize: 12.5 }} aria-label="Code" placeholder={t("Dán code vào đây…")} value={code} onChange={(e) => setCode(e.target.value)} spellCheck={false} />
        <textarea className="input" rows={2} aria-label={t("Yêu cầu sửa code")} placeholder={t("Cần sửa gì? Ví dụ: đổi sang async/await, thêm xử lý lỗi")} value={instruction} onChange={(e) => setInstruction(e.target.value)} />
        <button className="btn primary" style={{ alignSelf: "flex-start" }} disabled={busy || !code.trim() || instruction.trim().length < 3} onClick={go}>{busy ? t("Claude đang viết…") : t("Nhờ Claude sửa")}</button>
      </section>
      {res && (
        <section className="card">
          <div className="row between">
            <div className="vtabs">
              <button className={view === "diff" ? "on" : ""} onClick={() => setView("diff")}>{t("Thay đổi")}</button>
              <button className={view === "full" ? "on" : ""} onClick={() => setView("full")}>{t("Bản đầy đủ")}</button>
            </div>
            <span className="muted mono" style={{ fontSize: 12 }}>{fmtUsd(res.costUsd)}</span>
          </div>
          {res.summary && <p style={{ margin: 0 }}>{res.summary}</p>}
          {view === "diff" ? <DiffView before={res.before} after={res.content} path={`snippet.${lang}`} /> : <pre className="logbox" style={{ maxHeight: 520 }}>{res.content}</pre>}
          <div className="row">
            <button className="btn primary" onClick={() => { navigator.clipboard.writeText(res.content); setCopied(true); }}>{copied ? t("Đã copy ✓") : t("Copy bản mới")}</button>
            <button className="btn" onClick={() => { setCode(res.content); setRes(null); setInstruction(""); }}>{t("Sửa tiếp từ bản này")}</button>
          </div>
        </section>
      )}
    </>
  );
}
