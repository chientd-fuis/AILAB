"use client";
import Link from "next/link";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { api, errMsg, fmtUsd, notifyUsage } from "@/lib/client";
import { MODELS, DEFAULT_MODEL } from "@/lib/defaults";
import Markdown from "@/components/creator/Markdown";
import { type Biz, useCurrentBiz } from "@/components/creator/BusinessBar";
import { useT } from "@/components/I18n";

export type Conv = { id: string; title: string; model: string; businessId: string | null; updatedAt: string };
type Msg = { id?: number; role: "user" | "assistant"; content: string; inputTokens?: number | null; outputTokens?: number | null; costUsd?: number | null };

/** Chat với Claude. Mặc định là cả trang; có `onClose` thì là khung nhỏ trong bong bóng chat.
 *  `initialConvs`: danh sách do server gửi kèm (trang Chat), khỏi phải gọi API lúc mở. */
export default function ChatView({ onClose, initialConvs, initialBizs }: { onClose?: () => void; initialConvs?: Conv[]; initialBizs?: Biz[] }) {
  const inputId = useId();
  const { t } = useT();
  // Tên mặc định trong DB ("Cuộc chat mới") thì dịch; tên khác giữ nguyên
  const titleOf = (c: Conv) => (c.title === "Cuộc chat mới" ? t(c.title) : c.title);
  const [convs, setConvs] = useState<Conv[]>(initialConvs ?? []);
  const [bizs, setBizs] = useState<Biz[]>(initialBizs ?? []);
  // Business cho cuộc chat mới (nhớ riêng cho Chat); cuộc chat đã có thì theo business của nó
  const [pick, setPick] = useCurrentBiz(bizs, "ailab:chat-biz");
  const [active, setActive] = useState<string | null>(null);
  const [model, setModel] = useState<string>(DEFAULT_MODEL);
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const endRef = useRef<HTMLDivElement>(null);
  const abortRef = useRef<AbortController | null>(null);

  const loadList = useCallback(async () => {
    const r = await api<{ conversations: Conv[] }>("/api/conversations");
    setConvs(r.conversations);
    return r.conversations;
  }, []);

  useEffect(() => { if (!initialConvs) loadList().catch((e) => setErr(errMsg(e))); }, [loadList, initialConvs]);
  useEffect(() => { if (!initialBizs) api<{ businesses: Biz[] }>("/api/creator/businesses").then((r) => setBizs(r.businesses)).catch(() => {}); }, [initialBizs]);
  useEffect(() => { endRef.current?.scrollIntoView({ behavior: "smooth" }); }, [msgs]);

  async function open(id: string) {
    setActive(id);
    setErr("");
    const r = await api(`/api/conversations/${id}`);
    setModel(r.conversation.model);
    setMsgs(r.messages);
  }

  async function newChat() {
    const r = await api("/api/conversations", { method: "POST", json: { model, businessId: pick || null } });
    await loadList();
    setActive(r.conversation.id);
    setMsgs([]);
    return r.conversation.id as string;
  }

  async function changeModel(m: string) {
    setModel(m);
    if (active) await api(`/api/conversations/${active}`, { method: "PATCH", json: { model: m } }).catch(() => {});
  }

  const curBizId = active ? (convs.find((c) => c.id === active)?.businessId ?? "") : pick;
  const curBiz = bizs.find((b) => b.id === curBizId) ?? null;

  /** Đổi business: cuộc chat đang mở thì đổi luôn cho nó (câu trả lời sau theo business mới), và nhớ cho cuộc chat mới. */
  async function changeBiz(id: string) {
    setPick(id);
    if (!active) return;
    const prev = convs;
    setConvs((cs) => cs.map((c) => (c.id === active ? { ...c, businessId: id || null } : c)));
    try { await api(`/api/conversations/${active}`, { method: "PATCH", json: { businessId: id || null } }); }
    catch (e) { setConvs(prev); setErr(errMsg(e)); }
  }

  async function remove(id: string) {
    if (!confirm(t("Xoá cuộc chat này?"))) return;
    // Bỏ khỏi danh sách ngay; server báo lỗi thì tải lại danh sách như cũ
    const prev = convs;
    setConvs((c) => c.filter((x) => x.id !== id));
    if (active === id) { setActive(null); setMsgs([]); }
    try { await api(`/api/conversations/${id}`, { method: "DELETE" }); }
    catch (e) { setConvs(prev); setErr(errMsg(e)); }
  }

  async function send() {
    const text = input.trim();
    if (!text || busy) return;
    setErr("");
    setBusy(true);
    setInput("");
    try {
      const id = active ?? (await newChat());
      setMsgs((m) => [...m, { role: "user", content: text }, { role: "assistant", content: "" }]);
      const ac = new AbortController();
      abortRef.current = ac;
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ conversationId: id, content: text }),
        signal: ac.signal,
      });
      if (!res.ok || !res.body) {
        const d = await res.json().catch(() => ({}));
        throw new Error(d.error || t("Lỗi {status}", { status: res.status }));
      }
      const reader = res.body.getReader();
      const dec = new TextDecoder();
      let full = "";
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        full += dec.decode(value, { stream: true });
        setMsgs((m) => [...m.slice(0, -1), { role: "assistant", content: full }]);
      }
      await open(id); // nạp lại để có số token và chi phí
      loadList();
    } catch (e) {
      if ((e as Error).name !== "AbortError") {
        setErr(errMsg(e));
        setMsgs((m) => (m.at(-1)?.role === "assistant" && !m.at(-1)?.content ? m.slice(0, -1) : m));
      }
    } finally {
      setBusy(false);
      abortRef.current = null;
      notifyUsage();
    }
  }

  const thread = (
    <>
      <div className="msgs" aria-live="polite">
        {msgs.length === 0 && <p className="muted">{curBiz ? `${t("Claude trả lời theo prompt và tài liệu của {name}.", { name: curBiz.name })} ` : ""}{t("Bắt đầu bằng một câu hỏi. Mỗi câu trả lời hiện số token và chi phí.")}</p>}
        {msgs.map((m, i) => (
          <div key={i} className={`msg ${m.role}`}>
            {m.role === "assistant" && m.content ? <Markdown text={m.content} /> : m.content || (busy && i === msgs.length - 1 ? "…" : "")}
            {m.role === "assistant" && m.costUsd != null && (
              <div className="meta">{m.inputTokens} in · {m.outputTokens} out · {fmtUsd(m.costUsd)}</div>
            )}
          </div>
        ))}
        <div ref={endRef} />
      </div>
      {err && <div className="error" style={{ margin: "0 12px 12px" }}>{err}</div>}
      <div className="composer">
        <label htmlFor={inputId} style={{ position: "absolute", width: 1, height: 1, overflow: "hidden", clip: "rect(0 0 0 0)" }}>{t("Tin nhắn")}</label>
        <textarea id={inputId} className="input" rows={2} placeholder={t("Nhập tin nhắn… (Enter để gửi, Shift+Enter xuống dòng)")}
          value={input} onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send(); } }} />
        {busy
          ? <button className="btn" onClick={() => abortRef.current?.abort()}>{t("Dừng")}</button>
          : <button className="btn primary" onClick={send} disabled={!input.trim()}>{t("Gửi")}</button>}
      </div>
    </>
  );
  const bizSelect = bizs.length > 0 && (
    <select className="input" aria-label="Business" value={curBizId} disabled={busy} onChange={(e) => changeBiz(e.target.value)}
      style={curBiz ? { borderColor: curBiz.color } : undefined}>
      <option value="">{t("Chat chung")}</option>
      {bizs.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
    </select>
  );
  const dot = (id: string | null) => {
    const b = bizs.find((x) => x.id === id);
    return b ? <i aria-label={b.name} title={b.name} style={{ flex: "none", width: 8, height: 8, borderRadius: "50%", background: b.color, display: "inline-block", marginRight: 6 }} /> : null;
  };
  const modelSelect = (
    <select className="input" aria-label="Model" value={model} onChange={(e) => changeModel(e.target.value)}>
      {MODELS.map((m) => <option key={m.id} value={m.id}>{t(m.label)}</option>)}
    </select>
  );

  if (onClose)
    return (
      <>
        <div className="chat-pop-head">
          <b>{t("Chat với Claude")}</b>
          <Link className="btn sm" href="/chat" onClick={onClose} title={t("Mở cả trang")}>⤢</Link>
          <button className="btn sm" onClick={onClose} aria-label={t("Đóng chat")}>✕</button>
        </div>
        <div className="chat-pop-bar">
          <select className="input" aria-label={t("Cuộc chat")} value={active ?? ""} disabled={busy} onChange={(e) => (e.target.value ? open(e.target.value).catch((x) => setErr(errMsg(x))) : (setActive(null), setMsgs([])))}>
            <option value="">+ {t("Cuộc chat mới")}</option>
            {convs.map((c) => <option key={c.id} value={c.id}>{titleOf(c)}</option>)}
          </select>
          {bizSelect}
          {modelSelect}
        </div>
        {thread}
      </>
    );

  return (
    <>
      <header className="row between" style={{ alignItems: "flex-end" }}>
        <div className="stack" style={{ gap: 6 }}><span className="eyebrow">Chat AI</span><h1>{t("Chat với Claude")}</h1></div>
        <div className="row" style={{ alignItems: "flex-end" }}>
          {bizSelect && <label className="f" style={{ minWidth: 220 }}>Business{bizSelect}</label>}
          <label className="f" style={{ minWidth: 240 }}>Model{modelSelect}</label>
        </div>
      </header>
      <div className="chat">
        <aside className="card chat-list" aria-label={t("Lịch sử chat")}>
          <button className="btn primary sm" onClick={() => { setActive(null); setMsgs([]); }}>+ {t("Cuộc chat mới")}</button>
          {convs.map((c) => (
            <div key={c.id} className="row" style={{ gap: 4, flexWrap: "nowrap" }}>
              <button className={`item ${active === c.id ? "on" : ""}`} style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} onClick={() => open(c.id)}>{dot(c.businessId)}{titleOf(c)}</button>
              <button className="btn sm" aria-label={t("Xoá {title}", { title: titleOf(c) })} onClick={() => remove(c.id)}>×</button>
            </div>
          ))}
        </aside>
        <section className="card chat-main">
          {thread}
        </section>
      </div>
    </>
  );
}
