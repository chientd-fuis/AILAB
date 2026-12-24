"use client";
import Link from "next/link";
import { useState } from "react";
import { api, errMsg } from "@/lib/client";
import { useT } from "@/components/I18n";

type Doc = { key: string; title: string; body: string; use: boolean };
export type FullBiz = { id: string; slug: string; name: string; description: string; color: string; systemPrompt: string; docs: Doc[]; isDefault: boolean; archived: boolean; sortOrder: number };

const COLORS = ["#22c55e", "#facc15", "#22e3ff", "#f97316", "#a78bfa", "#f472b6"];


/** Quản lý business: mỗi business có system prompt và tài liệu riêng, AI dùng khi viết bài cho business đó. */
export default function BusinessManager({ initial }: { initial: FullBiz[] }) {
  const { t, locale } = useT();
  const [list, setList] = useState<FullBiz[]>(initial);
  const [selId, setSelId] = useState<string | null>(initial.find((b) => !b.archived)?.id ?? null);
  const [b, setB] = useState<FullBiz | null>(initial.find((x) => x.id === selId) ?? null);
  const [dirty, setDirty] = useState(false);
  const [newName, setNewName] = useState("");
  const [showArchived, setShowArchived] = useState(false);
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  function edit(patch: Partial<FullBiz>) { if (b) { setB({ ...b, ...patch }); setDirty(true); setMsg(""); } }
  function editDoc(i: number, patch: Partial<Doc>) { if (b) edit({ docs: b.docs.map((d, j) => (j === i ? { ...d, ...patch } : d)) }); }

  function select(id: string) {
    if (dirty && !confirm(t("Bỏ các thay đổi chưa lưu?"))) return;
    setSelId(id); setB(list.find((x) => x.id === id) ?? null); setDirty(false); setMsg(""); setErr("");
  }

  async function reload(keep?: string) {
    const r = await api<{ businesses: FullBiz[] }>("/api/creator/businesses?all=1");
    setList(r.businesses);
    const id = keep ?? selId;
    setB(r.businesses.find((x) => x.id === id) ?? null);
    setDirty(false);
  }

  async function run(fn: () => Promise<unknown>, ok: string) {
    setBusy(true); setErr(""); setMsg("");
    try { await fn(); setMsg(ok); } catch (e) { setErr(errMsg(e)); } finally { setBusy(false); }
  }

  const save = () => b && run(async () => {
    await api(`/api/creator/businesses/${b.id}`, { method: "PATCH", json: { name: b.name, description: b.description, color: b.color, systemPrompt: b.systemPrompt, docs: b.docs, isDefault: b.isDefault } });
    await reload(b.id);
  }, t("Đã lưu. Bài viết bằng AI từ giờ dùng prompt này."));

  const create = (e: React.FormEvent) => {
    e.preventDefault();
    const name = newName.trim();
    if (!name) return;
    run(async () => {
      const r = await api<{ business: FullBiz }>("/api/creator/businesses", { method: "POST", json: { name, color: COLORS[list.length % COLORS.length] } });
      setNewName(""); setSelId(r.business.id); await reload(r.business.id);
    }, t("Đã tạo business. Điền prompt và tài liệu rồi bấm Lưu."));
  };

  const remove = () => b && confirm(t("Xoá business \"{name}\"? Nếu đã có bài, business chỉ được lưu trữ và bài vẫn còn.", { name: b.name })) && run(async () => {
    const r = await api<{ archived: boolean }>(`/api/creator/businesses/${b.id}`, { method: "DELETE" });
    setMsg(r.archived ? t("Business đã có bài nên được lưu trữ.") : t("Đã xoá business."));
    await reload(r.archived ? b.id : "");
  }, "");

  const unarchive = () => b && run(async () => { await api(`/api/creator/businesses/${b.id}`, { method: "PATCH", json: { archived: false } }); await reload(b.id); }, t("Đã mở lại business."));

  const shown = list.filter((x) => showArchived || !x.archived);
  const usedChars = b ? b.systemPrompt.length + b.docs.filter((d) => d.use).reduce((n, d) => n + d.body.length, 0) : 0;

  return (
    <>
      <header className="stack" style={{ gap: 6 }}>
        <Link href="/creator" className="eyebrow">{t("← Thư viện content")}</Link>
        <h1>Business</h1>
        <p className="muted" style={{ margin: 0 }}>{t("Mỗi business là một không gian riêng: bài, mẫu riêng và cách AI viết. Business chính hiện đầu tiên và được chọn sẵn.")}</p>
      </header>
      {err && <div className="error" role="alert">{err}</div>}
      {msg && <div className="card" role="status" style={{ padding: "10px 14px" }}>{msg}</div>}

      <div className="split">
        <aside className="side stack" style={{ gap: 12 }}>
          <section className="card">
            <h2>{t("Danh sách")}</h2>
            <div className="stack" style={{ gap: 6 }}>
              {shown.map((x) => (
                <button key={x.id} className={`biz ${selId === x.id ? "on" : ""}`} style={{ "--biz": x.color, justifyContent: "flex-start", opacity: x.archived ? 0.6 : 1 } as React.CSSProperties} aria-pressed={selId === x.id} onClick={() => select(x.id)}>
                  <i aria-hidden="true" />{x.name}{x.isDefault && <span className="sub">{t("chính")}</span>}{x.archived && <span className="sub">{t("lưu trữ")}</span>}
                </button>
              ))}
              {shown.length === 0 && <span className="muted">{t("Chưa có business nào.")}</span>}
            </div>
            {list.some((x) => x.archived) && (
              <label className="row" style={{ fontSize: 13 }}><input type="checkbox" checked={showArchived} onChange={(e) => setShowArchived(e.target.checked)} /> {t("Hiện business đã lưu trữ")}</label>
            )}
          </section>
          <form className="card" onSubmit={create}>
            <h2>{t("Business mới")}</h2>
            <label className="f">{t("Tên (ví dụ: ý tưởng mới, thương hiệu thứ hai)")}<input className="input" maxLength={80} value={newName} onChange={(e) => setNewName(e.target.value)} /></label>
            <button className="btn primary" disabled={busy || !newName.trim()}>{t("Tạo business")}</button>
          </form>
        </aside>

        {b && (
          <section className="main stack" style={{ gap: 16 }}>
            <section className="card">
              <div className="row between"><h2>{t("Thông tin")}</h2>{b.archived && <button className="btn sm" onClick={unarchive} disabled={busy}>{t("Mở lại business")}</button>}</div>
              <div className="grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 12 }}>
                <label className="f">{t("Tên")}<input className="input" maxLength={80} value={b.name} onChange={(e) => edit({ name: e.target.value })} /></label>
                <label className="f">{t("Màu nhận diện")}
                  <span className="row" style={{ gap: 8 }}>
                    <input type="color" value={b.color} onChange={(e) => edit({ color: e.target.value })} aria-label={t("Chọn màu")} style={{ width: 44, height: 40, border: 0, background: "transparent" }} />
                    <input className="input mono" value={b.color} onChange={(e) => edit({ color: e.target.value })} aria-label={t("Mã màu")} />
                  </span>
                </label>
              </div>
              <label className="f">{t("Mô tả ngắn (hiện cho thành viên)")}<input className="input" maxLength={300} value={b.description} onChange={(e) => edit({ description: e.target.value })} /></label>
              <label className="row" style={{ fontSize: 14 }}><input type="checkbox" checked={b.isDefault} disabled={b.archived} onChange={(e) => edit({ isDefault: e.target.checked })} /> {t("Business chính (chọn sẵn khi mở AI Creator)")}</label>
            </section>

            <section className="card">
              <div className="row between">
                <h2>System prompt</h2>
                <span className="muted mono" style={{ fontSize: 12 }}>{t("{n} ký tự", { n: b.systemPrompt.length.toLocaleString(locale) })}</span>
              </div>
              <p className="muted" style={{ margin: 0, fontSize: 13 }}>{t("Cách AI suy nghĩ và viết cho business này: bối cảnh, giọng, quy tắc sự thật, quyền hạn. Thay cho \"Giọng thương hiệu\" chung.")}</p>
              <textarea className="input mono" style={{ minHeight: 360, fontSize: 13 }} value={b.systemPrompt} onChange={(e) => edit({ systemPrompt: e.target.value })} aria-label="System prompt" />
            </section>

            <section className="card">
              <div className="row between">
                <h2>{t("Tài liệu tham chiếu")}</h2>
                <button className="btn sm" onClick={() => edit({ docs: [...b.docs, { key: `doc-${Date.now()}`, title: t("Tài liệu mới"), body: "", use: true }] })}>{t("+ Thêm tài liệu")}</button>
              </div>
              <p className="muted" style={{ margin: 0, fontSize: 13 }}>{t("Tài liệu được tích \"Dùng khi AI viết\" sẽ gửi kèm mỗi lần tạo bài. Chỉ bật cái cần, để tiết kiệm chi phí. Giá, khuyến mại cũ: AI sẽ đánh dấu cần xác nhận.")}</p>
              {b.docs.length === 0 && <span className="muted">{t("Chưa có tài liệu.")}</span>}
              {b.docs.map((d, i) => (
                <details key={d.key} className="card" style={{ padding: 12, gap: 8 }}>
                  <summary className="row between" style={{ cursor: "pointer" }}>
                    <span><b>{d.title}</b> <span className="muted mono" style={{ fontSize: 11 }}>{t("{n} ký tự", { n: d.body.length.toLocaleString(locale) })}</span></span>
                    <span className={`badge ${d.use ? "ok" : ""}`}>{d.use ? t("AI DÙNG") : t("TẮT")}</span>
                  </summary>
                  <div className="stack" style={{ gap: 8, marginTop: 8 }}>
                    <label className="f">{t("Tiêu đề")}<input className="input" maxLength={100} value={d.title} onChange={(e) => editDoc(i, { title: e.target.value })} /></label>
                    <label className="row" style={{ fontSize: 14 }}><input type="checkbox" checked={d.use} onChange={(e) => editDoc(i, { use: e.target.checked })} /> {t("Dùng khi AI viết")}</label>
                    <textarea className="input mono" style={{ minHeight: 200, fontSize: 12 }} value={d.body} onChange={(e) => editDoc(i, { body: e.target.value })} aria-label={t("Nội dung {title}", { title: d.title })} />
                    <button className="btn sm danger" style={{ alignSelf: "flex-start" }} onClick={() => confirm(t("Xoá tài liệu \"{title}\"?", { title: d.title })) && edit({ docs: b.docs.filter((_, j) => j !== i) })}>{t("Xoá tài liệu")}</button>
                  </div>
                </details>
              ))}
            </section>

            <div className="row between">
              <span className="muted" style={{ fontSize: 13 }}>{t("Mỗi lần AI viết sẽ gửi kèm ~{n} token cho business này (được lưu đệm nên lần sau rẻ hơn).", { n: Math.round(usedChars / 3.5).toLocaleString(locale) })}</span>
              <div className="row">
                {!b.isDefault && !b.archived && <button className="btn danger" onClick={remove} disabled={busy}>{t("Xoá")}</button>}
                <button className="btn primary" onClick={save} disabled={busy || !dirty}>{busy ? t("Đang lưu…") : dirty ? t("Lưu") : t("Đã lưu")}</button>
              </div>
            </div>
          </section>
        )}
      </div>
    </>
  );
}
