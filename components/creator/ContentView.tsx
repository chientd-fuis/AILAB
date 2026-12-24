"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useMemo, useState } from "react";
import Markdown from "@/components/creator/Markdown";
import MediaUploader, { type Asset } from "@/components/creator/MediaUploader";
import PublishPanel from "@/components/creator/PublishPanel";
import { PLATFORM_COLOR, SOURCE_LABEL, STATUS } from "@/components/creator/status";
import { BizTag, type Biz } from "@/components/creator/BusinessBar";
import { api, errMsg, fmtTime, fmtUsd } from "@/lib/client";
import { MODELS } from "@/lib/defaults";
import { useT } from "@/components/I18n";

type Version = { id: number; round: number; variant: number; body: string; source: "ai" | "manual" | "ai_edit"; parentId: number | null; model: string | null; skillVersion: number | null; costUsd: number | null; createdAt: string };
export type Detail = {
  content: { id: string; title: string; status: string; platform: string; kind: string; inputs: Record<string, string>; brief: string | null; campaign: string | null; requester: string | null; currentVersionId: number | null; approvedVersionId: number | null; createdAt: string };
  business: Biz | null;
  template: { id: string; name: string; fields: { key: string; label: string }[]; model: string } | null;
  versions: Version[];
  assets: Asset[];
  reviews: { id: number; decision: string; comment: string | null; createdAt: string; name: string | null }[];
  comments: { id: number; body: string; createdAt: string; name: string | null }[];
  can: { generate: boolean; editManual: boolean; aiEdit: boolean; aiQuotaLeft: number | null; submit: boolean; review: boolean; delete: boolean };
};

/** Trang một bài. Dữ liệu ban đầu do server gửi kèm (initial), nên mở ra là thấy ngay, không chờ gọi API lần nữa. */
export default function ContentView({ id, initial, me, businesses }: { id: string; initial: Detail; me: string; businesses: Biz[] | null }) {
  const router = useRouter();
  const { t, locale } = useT();
  const [d, setD] = useState<Detail | null>(initial);
  const [viewId, setViewId] = useState<number | null>(initial.content.currentVersionId);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const [variants, setVariants] = useState(3);
  const [model, setModel] = useState(initial.template?.model ?? "");
  const [instruction, setInstruction] = useState("");
  const [selection, setSelection] = useState("");
  const [reviewNote, setReviewNote] = useState("");
  const [comment, setComment] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState("");

  const load = useCallback(async () => {
    const r: Detail = await api(`/api/creator/contents/${id}`);
    setD(r);
    setViewId((v) => (v && r.versions.some((x) => x.id === v) ? v : r.content.currentVersionId));
    if (!model && r.template) setModel(r.template.model);
    return r;
  }, [id, model]);
  async function act(name: string, fn: () => Promise<unknown>) {
    setBusy(name); setErr("");
    try { await fn(); await load(); } catch (e) { setErr(errMsg(e)); } finally { setBusy(null); }
  }

  /** Cập nhật giao diện ngay, gửi lên server sau; server báo lỗi thì trả lại như cũ. */
  async function optimistic(patch: (x: Detail) => Detail, fn: () => Promise<unknown>) {
    const prev = d;
    if (!prev) return;
    setErr("");
    setD(patch(prev));
    try { await fn(); load().catch(() => {}); } catch (e) { setD(prev); setErr(errMsg(e)); }
  }
  const nowIso = () => new Date().toISOString();
  function review(decision: "approved" | "changes_requested") {
    const note = reviewNote;
    setReviewNote("");
    optimistic(
      (x) => ({ ...x, content: { ...x.content, status: decision }, can: { ...x.can, review: false }, reviews: [{ id: -Date.now(), decision, comment: note || null, createdAt: nowIso(), name: me }, ...x.reviews] }),
      () => api(`/api/creator/contents/${id}/review`, { method: "POST", json: { decision, comment: note } }).catch((e) => { setReviewNote(note); throw e; }),
    );
  }

  const view = d?.versions.find((v) => v.id === viewId) ?? null;
  const latestRound = useMemo(() => Math.max(0, ...(d?.versions.map((v) => v.round) ?? [0])), [d]);
  const variantTips = useMemo(() => {
    if (!d) return [];
    const inRound = d.versions.filter((v) => v.round === latestRound);
    const byVariant = new Map<number, Version>();
    for (const v of inRound) if (!byVariant.has(v.variant) || byVariant.get(v.variant)!.id < v.id) byVariant.set(v.variant, v);
    return [...byVariant.values()].sort((a, b) => a.variant - b.variant);
  }, [d, latestRound]);

  if (!d) return err ? <div className="error">{err}</div> : <p className="muted">{t("Đang tải…")}</p>;
  const c = d.content;
  const st = STATUS[c.status];
  const isCurrent = view?.id === c.currentVersionId;

  return (
    <>
      <header className="row between" style={{ alignItems: "flex-end" }}>
        <div className="stack" style={{ gap: 6 }}>
          <Link href="/creator" className="eyebrow">{t("← Thư viện content")}</Link>
          {businesses && businesses.length > 0 ? (
            <label className="row" style={{ gap: 8, fontSize: 13 }}>
              <span className="muted">Business</span>
              <select className="input" style={{ width: "auto", minHeight: 32, padding: "0 8px", fontSize: 13 }} value={d.business?.id ?? ""}
                onChange={(e) => {
                  const next = businesses.find((b) => b.id === e.target.value) ?? null;
                  optimistic((x) => ({ ...x, business: next }), () => api(`/api/creator/contents/${id}`, { method: "PATCH", json: { businessId: next?.id ?? null } }));
                }}>
                <option value="">{t("Chung (không gắn business)")}</option>
                {businesses.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
              </select>
            </label>
          ) : d.business && <BizTag biz={d.business} />}
          <h1>{c.title}</h1>
          <div className="row" style={{ fontSize: 13 }}>
            <span className="badge" style={{ color: st.color, borderColor: st.color }}>{t(st.label).toUpperCase()}</span>
            <span className="mono" style={{ color: PLATFORM_COLOR[c.platform] ?? "var(--muted)" }}>{c.platform}</span>
            <span className="muted">{t("Mẫu: {template} · Yêu cầu bởi {by} · {time}", { template: d.template?.name ?? "—", by: c.requester ?? "—", time: fmtTime(c.createdAt, locale) })}</span>
          </div>
        </div>
        <div className="row">
          {d.can.delete && <button className="btn danger sm" onClick={() => confirm(t("Xoá bài này?")) && act("del", async () => { await api(`/api/creator/contents/${id}`, { method: "DELETE" }); router.push("/creator"); })}>{t("Xoá")}</button>}
          {d.can.submit && <button className="btn primary" disabled={!!busy} onClick={() => optimistic((x) => ({ ...x, content: { ...x.content, status: "in_review" }, can: { ...x.can, submit: false, review: true } }), () => api(`/api/creator/contents/${id}/submit`, { method: "POST", json: {} }))}>{t("Gửi duyệt")}</button>}
        </div>
      </header>
      {err && <div className="error" role="alert">{err}</div>}

      <div className="split main-first">
        <aside className="side stack" style={{ gap: 16 }}>
          <section className="card">
            <h2>{t("Input từ thành viên")}</h2>
            {d.template?.fields.map((f) => (
              <div key={f.key} className="stack" style={{ gap: 2 }}>
                <span className="muted" style={{ fontSize: 12 }}>{f.label}</span><span>{c.inputs[f.key] || "—"}</span>
              </div>
            ))}
            {c.brief && <div className="stack" style={{ gap: 2 }}><span className="muted" style={{ fontSize: 12 }}>{t("Ghi chú")}</span><span style={{ whiteSpace: "pre-wrap" }}>{c.brief}</span></div>}
            {c.campaign && <div className="stack" style={{ gap: 2 }}><span className="muted" style={{ fontSize: 12 }}>{t("Chiến dịch")}</span><span>{c.campaign}</span></div>}
          </section>
          <section className="card">
            <h2>Media · Google Drive</h2>
            <MediaUploader assets={d.assets} contentId={c.id} disabled={c.status === "published"} onChange={() => load()} />
          </section>
          <section className="card">
            <h2>{t("Duyệt và bình luận")}</h2>
            <div className="timeline">
              {[...d.reviews.map((r) => ({ t: r.createdAt, el: (
                <div key={`r${r.id}`} className="it" style={{ borderColor: r.decision === "approved" ? "var(--ok)" : "var(--warn)" }}>
                  <b>{r.name}</b> {r.decision === "approved" ? t("đã duyệt") : t("đã yêu cầu sửa")} <span className="muted mono" style={{ fontSize: 11 }}>{fmtTime(r.createdAt, locale)}</span>
                  {r.comment && <div style={{ whiteSpace: "pre-wrap" }}>“{r.comment}”</div>}
                </div>) })),
                ...d.comments.map((m) => ({ t: m.createdAt, el: (
                <div key={`c${m.id}`} className="it"><b>{m.name}</b> <span className="muted mono" style={{ fontSize: 11 }}>{fmtTime(m.createdAt, locale)}</span><div style={{ whiteSpace: "pre-wrap" }}>{m.body}</div></div>) }))]
                .sort((a, b) => a.t.localeCompare(b.t)).map((x) => x.el)}
              {d.reviews.length + d.comments.length === 0 && <span className="muted">{t("Chưa có bình luận.")}</span>}
            </div>
            <form className="row" onSubmit={(e) => {
              e.preventDefault();
              const text = comment.trim();
              if (!text) return;
              setComment("");
              optimistic(
                (x) => ({ ...x, comments: [...x.comments, { id: -Date.now(), body: text, createdAt: nowIso(), name: me }] }),
                () => api(`/api/creator/contents/${id}/comments`, { method: "POST", json: { body: text } }).catch((e) => { setComment(text); throw e; }),
              );
            }}>
              <input className="input" style={{ flex: 1, minWidth: 0 }} placeholder={t("Viết bình luận…")} aria-label={t("Bình luận")} value={comment} onChange={(e) => setComment(e.target.value)} />
              <button className="btn sm" disabled={!comment.trim()}>{t("Gửi")}</button>
            </form>
          </section>
        </aside>

        <section className="main stack" style={{ gap: 16 }}>
          {["approved", "scheduled", "published"].includes(c.status) && <PublishPanel contentId={c.id} assets={d.assets} onChanged={() => load()} />}
          {d.can.review && (
            <section className="card" style={{ borderColor: "rgba(34,227,255,.5)" }}>
              <h2>{t("Duyệt bài này")}</h2>
              <textarea className="input" rows={2} placeholder={t("Góp ý (bắt buộc khi yêu cầu sửa)")} aria-label={t("Góp ý duyệt")} value={reviewNote} onChange={(e) => setReviewNote(e.target.value)} />
              <div className="row">
                <button className="btn primary" disabled={!!busy} onClick={() => review("approved")}>{t("Duyệt")}</button>
                <button className="btn" disabled={!!busy || !reviewNote.trim()} onClick={() => review("changes_requested")}>{t("Yêu cầu sửa")}</button>
              </div>
            </section>
          )}

          <section className="card" style={{ padding: 0, gap: 0 }}>
            <div className="row between" style={{ padding: "14px 16px", borderBottom: "1px solid #24478a" }}>
              <div className="vtabs" role="tablist" aria-label={t("Phiên bản")}>
                {variantTips.map((v) => (
                  <button key={v.id} role="tab" aria-selected={viewId === v.id} className={viewId === v.id ? "on" : ""} onClick={() => { setViewId(v.id); setEditing(false); }}>
                    {t("Bản {n}", { n: v.variant })}{v.id === c.currentVersionId ? " ●" : ""}
                  </button>
                ))}
                {d.versions.length > 0 && (
                  <select className="input" style={{ width: "auto", minHeight: 34, padding: "0 8px", fontSize: 13 }} aria-label={t("Lịch sử phiên bản")} value={viewId ?? ""} onChange={(e) => { setViewId(Number(e.target.value)); setEditing(false); }}>
                    {[...d.versions].reverse().map((v) => <option key={v.id} value={v.id}>{t("#{id} · Lượt {round} · Bản {variant} · {source}", { id: v.id, round: v.round, variant: v.variant, source: SOURCE_LABEL[v.source] })}</option>)}
                  </select>
                )}
              </div>
              {view && <span className="mono muted" style={{ fontSize: 12 }}>{t(SOURCE_LABEL[view.source])}{view.model ? ` · ${view.model}` : ""}{view.skillVersion ? ` · skill v${view.skillVersion}` : ""}{view.costUsd != null ? ` · ${fmtUsd(view.costUsd)}` : ""}</span>}
            </div>

            <div style={{ padding: 20 }} className="stack">
              {!view && (
                <p className="muted" style={{ margin: 0 }}>
                  {d.can.generate ? t("Chưa có phiên bản nào. Chọn số phiên bản rồi bấm Tạo bằng AI.") : t("Chủ workspace sẽ tạo bài từ yêu cầu này.")}
                </p>
              )}
              {view && !editing && <Markdown text={view.body} />}
              {view && editing && <textarea className="input mono" style={{ minHeight: 420, fontSize: 13 }} value={draft} onChange={(e) => setDraft(e.target.value)} aria-label={t("Sửa nội dung")} />}
              {view && (
                <div className="row">
                  {d.can.editManual && !editing && <button className="btn sm" onClick={() => { setDraft(view.body); setEditing(true); }}>{t("Sửa tay")}</button>}
                  {editing && <button className="btn sm primary" disabled={!!busy} onClick={() => act("save", async () => { const r = await api(`/api/creator/contents/${id}/versions`, { method: "POST", json: { parentId: view.id, body: draft } }); setViewId(r.version.id); setEditing(false); })}>{t("Lưu thành bản mới")}</button>}
                  {editing && <button className="btn sm" onClick={() => setEditing(false)}>{t("Huỷ")}</button>}
                  {d.can.editManual && !isCurrent && !editing && <button className="btn sm" onClick={() => optimistic((x) => ({ ...x, content: { ...x.content, currentVersionId: view.id } }), () => api(`/api/creator/contents/${id}/versions`, { method: "PATCH", json: { versionId: view.id } }))}>{t("Chọn bản này để gửi duyệt")}</button>}
                  {!editing && <button className="btn sm" onClick={() => navigator.clipboard.writeText(view.body)}>Copy</button>}
                </div>
              )}
            </div>
          </section>

          {d.can.generate && (
            <section className="card">
              <h2>{t("Tạo bằng AI")}</h2>
              <div className="row" style={{ alignItems: "flex-end" }}>
                <label className="f">{t("Số phiên bản")}
                  <select className="input" value={variants} onChange={(e) => setVariants(Number(e.target.value))}>{[1, 2, 3].map((n) => <option key={n} value={n}>{n}</option>)}</select>
                </label>
                <label className="f" style={{ minWidth: 220 }}>Model
                  <select className="input" value={model} onChange={(e) => setModel(e.target.value)}>{MODELS.map((m) => <option key={m.id} value={m.id}>{t(m.label)}</option>)}</select>
                </label>
                <button className="btn primary" disabled={!!busy} onClick={() => act("gen", async () => { const r = await api(`/api/creator/contents/${id}/generate`, { method: "POST", json: { variants, model } }); setViewId(r.versions[0].id); })}>
                  {busy === "gen" ? t("Claude đang viết…") : d.versions.length ? t("Tạo lại") : t("Tạo bằng AI")}
                </button>
              </div>
            </section>
          )}

          {view && d.can.aiEdit && (
            <section className="card">
              <div className="row between"><h2>{t("Sửa bằng AI")}</h2>{d.can.aiQuotaLeft != null && <span className="badge accent">{t("CÒN {n} LƯỢT HÔM NAY", { n: d.can.aiQuotaLeft })}</span>}</div>
              <label className="f">{t("Muốn sửa gì?")}<input className="input" placeholder={t("Ví dụ: hook ngắn hơn, bỏ câu hỏi ở đầu")} value={instruction} onChange={(e) => setInstruction(e.target.value)} /></label>
              <label className="f">{t("Chỉ sửa đoạn này (tuỳ chọn, dán đoạn cần sửa)")}<textarea className="input" rows={2} value={selection} onChange={(e) => setSelection(e.target.value)} /></label>
              <button className="btn" style={{ alignSelf: "flex-start" }} disabled={!!busy || !instruction.trim()} onClick={() => act("aiedit", async () => {
                const r = await api(`/api/creator/contents/${id}/ai-edit`, { method: "POST", json: { versionId: view.id, instruction, selection } });
                setViewId(r.version.id); setInstruction(""); setSelection("");
              })}>{busy === "aiedit" ? t("Đang sửa…") : t("Sửa bằng AI")}</button>
            </section>
          )}
        </section>
      </div>
    </>
  );
}
