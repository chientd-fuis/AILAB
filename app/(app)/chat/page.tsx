"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { api, errMsg, fmtUsd } from "@/lib/client";
import { MODELS, DEFAULT_MODEL } from "@/lib/defaults";

type Conv = { id: string; title: string; model: string; updatedAt: string };
type Msg = { id?: number; role: "user" | "assistant"; content: string; inputTokens?: number | null; outputTokens?: number | null; costUsd?: number | null };

export default function ChatPage() {
  const [convs, setConvs] = useState<Conv[]>([]);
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

  useEffect(() => { loadList().catch((e) => setErr(errMsg(e))); }, [loadList]);
  useEffect(() => { endRef.current?.scrollIntoView({ behavior: "smooth" }); }, [msgs]);

  async function open(id: string) {
    setActive(id);
    setErr("");
    const r = await api(`/api/conversations/${id}`);
    setModel(r.conversation.model);
    setMsgs(r.messages);
  }

  async function newChat() {
    const r = await api("/api/conversations", { method: "POST", json: { model } });
    await loadList();
    setActive(r.conversation.id);
    setMsgs([]);
    return r.conversation.id as string;
  }

  async function changeModel(m: string) {
    setModel(m);
    if (active) await api(`/api/conversations/${active}`, { method: "PATCH", json: { model: m } }).catch(() => {});
  }

  async function remove(id: string) {
    if (!confirm("Xoá cuộc chat này?")) return;
    await api(`/api/conversations/${id}`, { method: "DELETE" });
    if (active === id) { setActive(null); setMsgs([]); }
    loadList();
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
        throw new Error(d.error || `Lỗi ${res.status}`);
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
    }
  }

  return (
    <>
      <header className="row between" style={{ alignItems: "flex-end" }}>
        <div className="stack" style={{ gap: 6 }}><span className="eyebrow">Chat AI</span><h1>Chat với Claude</h1></div>
        <label className="f" style={{ minWidth: 240 }}>
          Model
          <select className="input" value={model} onChange={(e) => changeModel(e.target.value)}>
            {MODELS.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
          </select>
        </label>
      </header>
      <div className="chat">
        <aside className="card chat-list" aria-label="Lịch sử chat">
          <button className="btn primary sm" onClick={() => { setActive(null); setMsgs([]); }}>+ Cuộc chat mới</button>
          {convs.map((c) => (
            <div key={c.id} className="row" style={{ gap: 4, flexWrap: "nowrap" }}>
              <button className={`item ${active === c.id ? "on" : ""}`} style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} onClick={() => open(c.id)}>{c.title}</button>
              <button className="btn sm" aria-label={`Xoá ${c.title}`} onClick={() => remove(c.id)}>×</button>
            </div>
          ))}
        </aside>
        <section className="card chat-main">
          <div className="msgs" aria-live="polite">
            {msgs.length === 0 && <p className="muted">Bắt đầu bằng một câu hỏi. Mỗi câu trả lời hiện số token và chi phí.</p>}
            {msgs.map((m, i) => (
              <div key={i} className={`msg ${m.role}`}>
                {m.content || (busy && i === msgs.length - 1 ? "…" : "")}
                {m.role === "assistant" && m.costUsd != null && (
                  <div className="meta">{m.inputTokens} in · {m.outputTokens} out · {fmtUsd(m.costUsd)}</div>
                )}
              </div>
            ))}
            <div ref={endRef} />
          </div>
          {err && <div className="error" style={{ margin: "0 12px 12px" }}>{err}</div>}
          <div className="composer">
            <label htmlFor="chat-input" style={{ position: "absolute", width: 1, height: 1, overflow: "hidden", clip: "rect(0 0 0 0)" }}>Tin nhắn</label>
            <textarea id="chat-input" className="input" rows={2} placeholder="Nhập tin nhắn… (Enter để gửi, Shift+Enter xuống dòng)"
              value={input} onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); } }} />
            {busy
              ? <button className="btn" onClick={() => abortRef.current?.abort()}>Dừng</button>
              : <button className="btn primary" onClick={send} disabled={!input.trim()}>Gửi</button>}
          </div>
        </section>
      </div>
    </>
  );
}
