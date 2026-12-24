"use client";
import dynamic from "next/dynamic";
import { useEffect, useMemo, useState } from "react";
import { api, errMsg, fmtUsd, notifyUsage } from "@/lib/client";
import { MODELS } from "@/lib/defaults";
import CommitModal from "./CommitModal";
import type { RepoInfo } from "./RepoPage";
import { useT } from "@/components/I18n";

function HlLoading() {
  const { t } = useT();
  return <p className="muted">{t("Đang tải bộ tô màu code…")}</p>;
}

// highlight.js chỉ tải khi thật sự mở code/diff, không nằm trong gói JS ban đầu của trang
const CodeView = dynamic(() => import("./CodeView"), { ssr: false, loading: () => <HlLoading /> });
const DiffView = dynamic(() => import("./DiffView"), { ssr: false, loading: () => <HlLoading /> });

type FileEntry = { path: string; size: number };
type Edit = { id: string; path: string; branch: string; original: string | null; proposed: string; instruction: string; summary: string | null; model: string; costUsd: number; status: string };
type Node = { name: string; path: string; dir: boolean; children: Node[]; size?: number };

function buildTree(files: FileEntry[]): Node[] {
  const root: Node = { name: "", path: "", dir: true, children: [] };
  for (const f of files) {
    const parts = f.path.split("/");
    let cur = root;
    parts.forEach((p, i) => {
      const path = parts.slice(0, i + 1).join("/");
      const last = i === parts.length - 1;
      let n = cur.children.find((c) => c.name === p && c.dir === !last);
      if (!n) { n = { name: p, path, dir: !last, children: [], size: last ? f.size : undefined }; cur.children.push(n); }
      cur = n;
    });
  }
  const sort = (n: Node) => { n.children.sort((a, b) => (a.dir === b.dir ? a.name.localeCompare(b.name) : a.dir ? -1 : 1)); n.children.forEach(sort); };
  sort(root);
  return root.children;
}

/** Điện thoại: cây file nằm trên, nên cuộn xuống phần vừa mở. */
function scrollOnPhone(id: string) {
  if (typeof window === "undefined" || window.innerWidth > 860) return;
  setTimeout(() => document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" }), 80);
}

export default function EditorTab({ repo, drafts, onCommitted }: { repo: RepoInfo; drafts: { id: string; path: string; instruction: string }[]; onCommitted: () => void }) {
  const { t } = useT();
  const [files, setFiles] = useState<FileEntry[] | null>(null);
  const [truncated, setTruncated] = useState(false);
  const [filter, setFilter] = useState("");
  const [open, setOpen] = useState<Set<string>>(new Set());
  const [path, setPath] = useState<string | null>(null);
  const [file, setFile] = useState<{ content: string; size: number } | null | "new">(null);
  const [loadingFile, setLoadingFile] = useState(false);
  const [instruction, setInstruction] = useState("");
  const [selection, setSelection] = useState("");
  const [model, setModel] = useState("claude-sonnet-5-5");
  const [edit, setEdit] = useState<Edit | null>(null);
  const [manual, setManual] = useState<string | null>(null);
  const [committing, setCommitting] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<React.ReactNode>("");
  const [err, setErr] = useState("");

  const loadTree = () => api(`/api/code/repos/${repo.id}/tree`).then((r) => { setFiles(r.files); setTruncated(r.truncated); }).catch((e) => setErr(errMsg(e)));
  useEffect(() => { loadTree(); }, [repo.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const tree = useMemo(() => buildTree(files ?? []), [files]);
  const matches = useMemo(() => (filter ? (files ?? []).filter((f) => f.path.toLowerCase().includes(filter.toLowerCase())).slice(0, 300) : []), [files, filter]);

  async function openFile(p: string, keepMsg = false) {
    setPath(p); setEdit(null); setManual(null); setErr(""); if (!keepMsg) setMsg(""); setSelection(""); setLoadingFile(true);
    try { const r = await api(`/api/code/repos/${repo.id}/file?path=${encodeURIComponent(p)}`); setFile({ content: r.content, size: r.size }); scrollOnPhone("file-card"); }
    catch (e) { setFile(null); setErr(errMsg(e)); }
    finally { setLoadingFile(false); }
  }
  function newFile() {
    const p = prompt(t("Đường dẫn file mới (ví dụ src/lib/helper.ts):"));
    if (!p) return;
    setPath(p.trim().replace(/^\/+/, "")); setFile("new"); setEdit(null); setManual(null); setErr(""); setMsg("");
  }
  async function openDraft(id: string) {
    setErr(""); setMsg("");
    try {
      const { edit: e } = await api(`/api/code/edits/${id}`);
      setPath(e.path); setFile(e.original === null ? "new" : { content: e.original, size: e.original.length }); setEdit(e); setInstruction(e.instruction); setManual(null);
    } catch (e) { setErr(errMsg(e)); }
  }
  async function askClaude() {
    if (!path) return;
    setBusy(true); setErr(""); setMsg(""); setManual(null);
    try {
      const r = await api(`/api/code/repos/${repo.id}/edit`, { method: "POST", json: { path, instruction, model, selection } });
      setEdit(r.edit);
      scrollOnPhone("diff-card");
      if (r.edit.original !== null) setFile({ content: r.edit.original, size: r.edit.original.length });
      if (r.unchanged) setMsg(t("Claude không thay đổi gì. Thử diễn đạt yêu cầu cụ thể hơn."));
    } catch (e) { setErr(errMsg(e)); } finally { setBusy(false); notifyUsage(); }
  }
  async function saveManual() {
    if (!edit || manual === null) return;
    try { const r = await api(`/api/code/edits/${edit.id}`, { method: "PATCH", json: { proposed: manual } }); setEdit(r.edit); setManual(null); }
    catch (e) { setErr(errMsg(e)); }
  }
  async function discard() {
    if (!edit) return;
    await api(`/api/code/edits/${edit.id}`, { method: "DELETE" }).catch(() => {});
    setEdit(null); setManual(null); onCommitted();
  }
  function committed(c: { sha: string; htmlUrl: string | null }) {
    setCommitting(false);
    setMsg(<>{t("Đã commit")} <b className="mono">{c.sha.slice(0, 7)}</b> {t("vào {branch}.", { branch: repo.defaultBranch })} {c.htmlUrl && <a href={c.htmlUrl} target="_blank" rel="noreferrer">{t("Xem trên GitHub ↗")}</a>} {t("Nếu repo nối Vercel/Actions, deploy sẽ tự chạy (xem tab Deploy).")}</>);
    setEdit(null); setInstruction(""); setSelection("");
    if (path) openFile(path, true);
    loadTree(); onCommitted();
  }

  const renderNode = (n: Node, depth: number): React.ReactNode => (
    <div key={n.path}>
      <button
        className={`${n.dir ? "dir" : ""} ${path === n.path ? "on" : ""}`}
        style={{ paddingLeft: 6 + depth * 14 }}
        onClick={() => (n.dir ? setOpen((o) => { const x = new Set(o); x.has(n.path) ? x.delete(n.path) : x.add(n.path); return x; }) : openFile(n.path))}
        aria-expanded={n.dir ? open.has(n.path) : undefined}
      >
        <span aria-hidden>{n.dir ? (open.has(n.path) ? "▾" : "▸") : "·"}</span>{n.name}
      </button>
      {n.dir && open.has(n.path) && n.children.map((c) => renderNode(c, depth + 1))}
    </div>
  );

  return (
    <div className="ide">
      <aside className="card tree-pane">
        <div className="row between"><b style={{ fontSize: 14 }}>File</b><button className="btn sm" onClick={newFile}>{t("+ File mới")}</button></div>
        <input className="input" placeholder={t("Tìm file…")} aria-label={t("Tìm file")} value={filter} onChange={(e) => setFilter(e.target.value)} />
        {truncated && <span className="muted" style={{ fontSize: 12 }}>{t("Repo lớn, chỉ hiện một phần cây thư mục. Dùng ô tìm.")}</span>}
        <div className="tree">
          {files === null ? <span className="muted">{t("Đang tải…")}</span>
            : filter ? matches.map((f) => <button key={f.path} className={path === f.path ? "on" : ""} onClick={() => openFile(f.path)}>{f.path}</button>)
            : tree.map((n) => renderNode(n, 0))}
        </div>
      </aside>

      <section className="edit-pane stack" style={{ gap: 16 }}>
        {drafts.length > 0 && !edit && (
          <div className="card" style={{ gap: 8 }}>
            <b style={{ fontSize: 14 }}>{t("Bản nháp chưa commit")}</b>
            {drafts.map((d) => (
              <button key={d.id} className="tpl" onClick={() => openDraft(d.id)}>
                <span className="mono" style={{ fontSize: 12, color: "var(--muted)" }}>{d.path}</span><span>{d.instruction.slice(0, 120)}</span>
              </button>
            ))}
          </div>
        )}
        {msg && <div className="success">{msg}</div>}
        {err && <div className="error" role="alert">{err}</div>}

        {!path ? (
          <div className="card"><p className="muted" style={{ margin: 0 }}>{t("Chọn một file bên trái để xem và nhờ Claude sửa, hoặc bấm “+ File mới”. Mỗi lần sửa một file.")}</p></div>
        ) : (
          <>
            <section className="card" id="file-card" style={{ scrollMarginTop: 70 }}>
              <div className="row between">
                <h2 className="mono" style={{ fontSize: 15, wordBreak: "break-all" }}>{path}</h2>
                {file && file !== "new" && <span className="muted mono" style={{ fontSize: 12 }}>{(file.size / 1024).toFixed(1)} KB · {repo.defaultBranch}</span>}
                {file === "new" && <span className="badge accent">{t("file mới")}</span>}
              </div>
              {loadingFile ? <span className="muted">{t("Đang mở…")}</span> : file && file !== "new" && !edit && <CodeView code={file.content} path={path} />}
            </section>

            {(file || file === "new") && !loadingFile && (
              <section className="card">
                <h2>{edit ? t("Yêu cầu") : t("Nhờ Claude sửa")}</h2>
                <textarea className="input" rows={3} aria-label={t("Yêu cầu sửa code")} placeholder={file === "new" ? t("Mô tả file cần viết…") : t("Ví dụ: thêm kiểm tra số âm vào formatPrice, trả về '0 đ' khi n không hợp lệ")} value={instruction} onChange={(e) => setInstruction(e.target.value)} />
                {file !== "new" && (
                  <details>
                    <summary className="muted" style={{ cursor: "pointer", fontSize: 13 }}>{t("Chỉ sửa một đoạn (tuỳ chọn)")}</summary>
                    <textarea className="input mono" rows={4} style={{ fontSize: 12, marginTop: 8 }} aria-label={t("Đoạn cần sửa")} placeholder={t("Dán đoạn code cần sửa; phần còn lại giữ nguyên")} value={selection} onChange={(e) => setSelection(e.target.value)} />
                  </details>
                )}
                <div className="row">
                  <select className="input" style={{ maxWidth: 240 }} aria-label="Model" value={model} onChange={(e) => setModel(e.target.value)}>
                    {MODELS.map((m) => <option key={m.id} value={m.id}>{t(m.label)}</option>)}
                  </select>
                  <button className="btn primary" disabled={busy || instruction.trim().length < 3} onClick={askClaude}>{busy ? t("Claude đang viết…") : edit ? t("Sửa lại") : t("Nhờ Claude sửa")}</button>
                  {busy && <span className="muted" style={{ fontSize: 13 }}>{t("File dài có thể mất 1–2 phút.")}</span>}
                </div>
              </section>
            )}

            {edit && (
              <section className="card" id="diff-card" style={{ scrollMarginTop: 70 }}>
                <div className="row between">
                  <h2>{t("Thay đổi đề xuất")}</h2>
                  <span className="muted mono" style={{ fontSize: 12 }}>{edit.model} · {fmtUsd(edit.costUsd)}</span>
                </div>
                {edit.summary && <p style={{ margin: 0 }}>{edit.summary}</p>}
                {manual === null ? (
                  <DiffView before={edit.original ?? ""} after={edit.proposed} path={edit.path} />
                ) : (
                  <textarea className="input mono" rows={22} style={{ fontSize: 12.5 }} aria-label={t("Sửa tay nội dung")} value={manual} onChange={(e) => setManual(e.target.value)} spellCheck={false} />
                )}
                <div className="row">
                  {manual === null ? (
                    <>
                      <button className="btn primary" disabled={repo.protected || (edit.original !== null && edit.original === edit.proposed)} onClick={() => setCommitting(true)}>Commit…</button>
                      <button className="btn" onClick={() => setManual(edit.proposed)}>{t("Sửa tay")}</button>
                      <button className="btn" onClick={() => navigator.clipboard.writeText(edit.proposed)}>Copy</button>
                      <button className="btn danger" onClick={discard}>{t("Bỏ nháp")}</button>
                    </>
                  ) : (
                    <>
                      <button className="btn primary" onClick={saveManual}>{t("Lưu thay đổi")}</button>
                      <button className="btn" onClick={() => setManual(null)}>{t("Huỷ")}</button>
                    </>
                  )}
                </div>
                {repo.protected && <span className="muted" style={{ fontSize: 13 }}>{t("Nhánh đang bật bảo vệ nên không commit được. Có thể Copy để dán tay.")}</span>}
              </section>
            )}
          </>
        )}
      </section>
      {committing && edit && (
        <CommitModal edits={[{ id: edit.id, path: edit.path }]} repo={repo.fullName} branch={edit.branch} instruction={edit.instruction} onDone={committed} onClose={() => setCommitting(false)} />
      )}
    </div>
  );
}
