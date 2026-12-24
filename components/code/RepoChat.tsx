"use client";
import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api, errMsg, fmtUsd, notifyUsage } from "@/lib/client";
import { DEFAULT_MODEL, MODELS } from "@/lib/defaults";
import Markdown from "@/components/creator/Markdown";
import CommitModal from "./CommitModal";
import type { RepoInfo } from "./RepoPage";
import { useT } from "@/components/I18n";

function HlLoading() {
  const { t } = useT();
  return <p className="muted">{t("Đang tải bộ tô màu code…")}</p>;
}

// highlight.js chỉ tải khi thật sự mở code/diff, không nằm trong gói JS ban đầu của trang
const DiffView = dynamic(() => import("./DiffView"), { ssr: false, loading: () => <HlLoading /> });

type Chat = { id: string; title: string; model: string };
type Msg = { id: number; role: "user" | "assistant"; content: string; reads: string[]; editIds: string[]; done: boolean; retry: boolean; inputTokens: number | null; outputTokens: number | null; costUsd: number | null };
type Edit = { id: string; path: string; status: "draft" | "committed" | "discarded"; isNew: boolean; adds: number; dels: number };
type Step = { done: boolean };

const IDEAS = ["Giải thích cấu trúc repo này", "Tìm lỗi có thể xảy ra và đề xuất cách sửa", "Viết lại README cho rõ ràng"];

function FileCard({ e, disabled, onDiscard }: { e: Edit; disabled: boolean; onDiscard: () => void }) {
  const { t } = useT();
  const [open, setOpen] = useState(false);
  const [full, setFull] = useState<{ original: string | null; proposed: string } | null>(null);
  const [err, setErr] = useState("");
  // Claude sửa tiếp cùng file thì số dòng đổi: tải lại nội dung
  useEffect(() => {
    if (!open) return;
    api(`/api/code/edits/${e.id}`).then((r) => setFull(r.edit)).catch((x) => setErr(errMsg(x)));
  }, [open, e.id, e.adds, e.dels]);
  return (
    <div className="rfile">
      <div className="h">
        <button className="name" aria-expanded={open} onClick={() => setOpen((v) => !v)}>{open ? "▾" : "▸"} {e.path}</button>
        {e.isNew && <span className="badge accent">{t("file mới")}</span>}
        <span className="diffstat"><span className="a">+{e.adds}</span> <span className="d">−{e.dels}</span></span>
        {e.status === "draft" ? <button className="btn sm danger" disabled={disabled} onClick={onDiscard}>{t("Bỏ")}</button>
          : <span className={`badge ${e.status === "committed" ? "ok" : ""}`}>{e.status === "committed" ? t("đã commit") : t("đã bỏ")}</span>}
      </div>
      {open && <div className="b">{err ? <div className="error">{err}</div> : full ? <DiffView before={full.original ?? ""} after={full.proposed} path={e.path} /> : <span className="muted">{t("Đang tải…")}</span>}</div>}
    </div>
  );
}

/** Chat với Claude về cả repo: Claude tự đọc file, sửa nhiều file, rồi commit một lần. */
export default function RepoChat({ repo, onChanged }: { repo: RepoInfo; onChanged: () => void }) {
  const { t } = useT();
  const [chats, setChats] = useState<Chat[]>([]);
  const [chatId, setChatId] = useState<string | null>(null);
  const [model, setModel] = useState<string>(DEFAULT_MODEL);
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [edits, setEdits] = useState<Edit[]>([]);
  const [files, setFiles] = useState<string[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [ok, setOk] = useState<React.ReactNode>(null);
  const [committing, setCommitting] = useState(false);
  const [pick, setPick] = useState(0);
  const boxRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const run = useRef<AbortController | null>(null);

  const loadChat = useCallback(async (id: string) => {
    const r = await api<{ chat: Chat; messages: Msg[]; edits: Edit[] }>(`/api/code/chats/${id}`);
    setMsgs(r.messages); setEdits(r.edits); setModel(r.chat.model);
  }, []);
  const loadList = useCallback(async () => {
    const r = await api<{ chats: Chat[] }>(`/api/code/repos/${repo.id}/chats`);
    setChats(r.chats);
    return r.chats;
  }, [repo.id]);

  useEffect(() => {
    loadList().then(async (l) => { if (l[0]) { setChatId(l[0].id); await loadChat(l[0].id); } }).catch((e) => setErr(errMsg(e)));
    api(`/api/code/repos/${repo.id}/tree`).then((r) => setFiles(r.files.map((f: { path: string }) => f.path))).catch(() => {});
    return () => run.current?.abort();
  }, [repo.id, loadList, loadChat]);
  useEffect(() => { const b = boxRef.current; if (b) b.scrollTop = b.scrollHeight; }, [msgs, busy]);

  function select(id: string | null) {
    setErr(""); setOk(null); setChatId(id); setMsgs([]); setEdits([]);
    if (id) loadChat(id).catch((e) => setErr(errMsg(e)));
  }

  /** content = null: chạy tiếp bước đang dở hoặc thử lại bước lỗi. */
  async function send(content: string | null) {
    if (busy) return;
    setBusy(true); setErr(""); setOk(null);
    const ac = new AbortController();
    run.current = ac;
    let id = chatId;
    try {
      if (content !== null) {
        if (!id) {
          id = (await api<{ chat: Chat }>(`/api/code/repos/${repo.id}/chats`, { method: "POST", json: { model } })).chat.id;
          setChatId(id);
        }
        setMsgs((m) => [...m, { id: -1, role: "user", content, reads: [], editIds: [], done: true, retry: false, inputTokens: null, outputTokens: null, costUsd: null }]);
        setInput("");
      }
      let r = await api<Step>(`/api/code/chats/${id}/messages`, { method: "POST", json: content !== null ? { content } : {}, signal: ac.signal });
      while (!r.done && !ac.signal.aborted) {
        await loadChat(id!);
        notifyUsage();
        r = await api<Step>(`/api/code/chats/${id}/messages`, { method: "POST", json: {}, signal: ac.signal });
      }
    } catch (e) {
      if ((e as Error).name !== "AbortError") setErr(errMsg(e));
    } finally {
      run.current = null;
      if (id) await loadChat(id).catch(() => {});
      loadList().catch(() => {});
      setBusy(false);
      notifyUsage(); onChanged();
    }
  }

  async function discard(e: Edit) {
    if (!confirm(t("Bỏ thay đổi ở {path}?", { path: e.path }))) return;
    try { await api(`/api/code/edits/${e.id}`, { method: "DELETE" }); if (chatId) await loadChat(chatId); onChanged(); notifyUsage(); } catch (x) { setErr(errMsg(x)); }
  }
  async function removeChat() {
    if (!chatId || !confirm(t("Xoá cuộc chat này? Bản nháp chưa commit vẫn còn ở tab “Sửa từng file”."))) return;
    try { await api(`/api/code/chats/${chatId}`, { method: "DELETE" }); select(null); loadList(); } catch (e) { setErr(errMsg(e)); }
  }
  async function changeModel(m: string) {
    setModel(m);
    if (chatId) await api(`/api/code/chats/${chatId}`, { method: "PATCH", json: { model: m } }).catch((e) => setErr(errMsg(e)));
  }

  // Gợi ý file khi gõ @
  const at = input.match(/(?:^|\s)@([^\s@]*)$/);
  const suggest = useMemo(() => {
    if (!at) return [];
    const q = at[1].toLowerCase();
    return files.filter((f) => f.toLowerCase().includes(q) && f !== at[1]).sort((a, b) => a.length - b.length).slice(0, 6);
  }, [at?.[1], files]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => setPick(0), [suggest]);
  const choose = (f: string) => { setInput((v) => v.replace(/@([^\s@]*)$/, `@${f} `)); inputRef.current?.focus(); };

  // Cùng một bản nháp được sửa nhiều lượt: chỉ hiện ở lượt gần nhất
  const lastOf = new Map<string, number>();
  msgs.forEach((m, i) => m.editIds.forEach((id) => lastOf.set(id, i)));
  const byId = new Map(edits.map((e) => [e.id, e]));
  const drafts = edits.filter((e) => e.status === "draft");
  const lastMsg = msgs.at(-1);
  const stuck = !busy && !!lastMsg && (lastMsg.role === "user" || !lastMsg.done);
  const lastAsk = [...msgs].reverse().find((m) => m.role === "user")?.content ?? "";

  return (
    <section className="card rchat">
      <div className="rchat-head">
        <select className="input" style={{ flex: 2, minWidth: 160 }} aria-label={t("Cuộc chat")} value={chatId ?? ""} disabled={busy} onChange={(e) => select(e.target.value || null)}>
          <option value="">{t("+ Cuộc chat mới")}</option>
          {chats.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}
        </select>
        <select className="input" style={{ flex: 1, minWidth: 150 }} aria-label="Model" value={model} disabled={busy} onChange={(e) => changeModel(e.target.value)}>
          {MODELS.map((m) => <option key={m.id} value={m.id}>{t(m.label)}</option>)}
        </select>
        <button className="btn sm" disabled={busy || !chatId} onClick={() => select(null)}>{t("Mới")}</button>
        <button className="btn sm danger" disabled={busy || !chatId} onClick={removeChat}>{t("Xoá")}</button>
      </div>

      <div className="msgs" ref={boxRef} aria-live="polite">
        {!msgs.length && (
          <div className="stack">
            <p className="muted" style={{ margin: 0 }}>{t("Nói việc cần làm, không cần chọn file. Claude tự tìm và đọc file liên quan, sửa nhiều file cùng lúc, rồi bạn xem diff và commit.")} {t("Gõ")} <code className="md-code">@</code> {t("để chỉ định file.")}</p>
            <div className="chips">{IDEAS.map((idea) => <button key={idea} className="chip" disabled={busy} onClick={() => send(t(idea))}>{t(idea)}</button>)}</div>
          </div>
        )}
        {msgs.map((m, i) => {
          if (m.role === "user") return <div key={i} className="msg user">{m.content}</div>;
          if (!m.done) return (
            <div key={i} className="rstep">
              {m.retry && !m.reads.length ? t("↻ Có đoạn chưa khớp với file, Claude sửa lại") : <>{t("Đã đọc")} {m.reads.map((p) => <code key={p}>{p}</code>)}</>}
            </div>
          );
          return (
            <div key={i} className="msg assistant">
              <Markdown text={t(m.content)} />
              {m.editIds.filter((id) => lastOf.get(id) === i && byId.has(id)).map((id) => <FileCard key={id} e={byId.get(id)!} disabled={busy} onDiscard={() => discard(byId.get(id)!)} />)}
              {m.costUsd != null && <div className="meta">{m.inputTokens} in · {m.outputTokens} out · {fmtUsd(m.costUsd)}</div>}
            </div>
          );
        })}
        {busy && <div className="rstep"><i className="dot warn" />{lastMsg?.role === "assistant" && !lastMsg.done ? t("Claude đang xem và viết…") : t("Claude đang nghĩ…")}</div>}
        {stuck && <div className="row"><span className="muted" style={{ fontSize: 13 }}>{t("Lượt này chưa xong.")}</span><button className="btn sm" onClick={() => send(null)}>{t("Chạy tiếp")}</button></div>}
      </div>

      {err && <div className="error" role="alert" style={{ margin: "0 12px 12px" }}>{err}</div>}
      {ok && <div className="success" style={{ margin: "0 12px 12px" }}>{ok}</div>}
      {drafts.length > 0 && (
        <div className="rcommit">
          <span>{t("{n} file chưa commit", { n: drafts.length })}{repo.protected && ` · ${t("nhánh đang bật bảo vệ nên không commit được")}`}</span>
          <button className="btn primary sm" disabled={busy || repo.protected} onClick={() => setCommitting(true)}>{t("Commit {n} file…", { n: drafts.length })}</button>
        </div>
      )}
      {suggest.length > 0 && (
        <div className="rsuggest" role="listbox" aria-label={t("Gợi ý file")}>
          {suggest.map((f, i) => <button key={f} role="option" aria-selected={i === pick} className={i === pick ? "on" : ""} onClick={() => choose(f)}>{f}</button>)}
        </div>
      )}
      <div className="composer">
        <textarea ref={inputRef} className="input" rows={2} aria-label={t("Tin nhắn cho Claude")} placeholder={t("Ví dụ: thêm trang liên hệ và link ở menu… (Enter để gửi, @ để chọn file)")}
          value={input} onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing) return;
            if (suggest.length && (e.key === "ArrowDown" || e.key === "ArrowUp")) { e.preventDefault(); setPick((p) => (p + (e.key === "ArrowDown" ? 1 : suggest.length - 1)) % suggest.length); return; }
            if (suggest.length && (e.key === "Tab" || e.key === "Enter") && !e.shiftKey) { e.preventDefault(); choose(suggest[pick]); return; }
            if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); if (input.trim()) send(input.trim()); }
          }} />
        {busy ? <button className="btn" onClick={() => run.current?.abort()}>{t("Dừng")}</button>
          : <button className="btn primary" disabled={!input.trim()} onClick={() => send(input.trim())}>{t("Gửi")}</button>}
      </div>
      {committing && (
        <CommitModal edits={drafts} repo={repo.fullName} branch={repo.defaultBranch} instruction={lastAsk} onClose={() => setCommitting(false)}
          onDone={(c) => {
            setCommitting(false);
            setOk(<>{t("Đã commit")} <b className="mono">{c.sha.slice(0, 7)}</b> {t("vào {branch}.", { branch: repo.defaultBranch })} {c.htmlUrl && <a href={c.htmlUrl} target="_blank" rel="noreferrer">{t("Xem trên GitHub ↗")}</a>} {t("Deploy (nếu có) xem ở tab Deploy.")}</>);
            if (chatId) loadChat(chatId).catch(() => {});
            onChanged(); notifyUsage();
          }} />
      )}
    </section>
  );
}
