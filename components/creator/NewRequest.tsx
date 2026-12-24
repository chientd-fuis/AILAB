"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import MediaUploader, { type Asset } from "@/components/creator/MediaUploader";
import { type Biz, useCurrentBiz } from "@/components/creator/BusinessBar";
import { api, errMsg } from "@/lib/client";

type Field = { key: string; label: string; type: "text" | "textarea" | "select" | "number"; options?: string[]; required?: boolean; placeholder?: string };
export type Tpl = { id: string; name: string; kind: string; platform: string; description: string; fields: Field[]; businessId: string | null };

/** Form tạo yêu cầu bài mới. Danh sách mẫu do server gửi kèm. */
export default function NewRequest({ templates, businesses }: { templates: Tpl[]; businesses: Biz[] }) {
  const router = useRouter();
  const [picked, setBiz] = useCurrentBiz(businesses);
  // "Tất cả" ở Thư viện không phải một business: tạo bài thì dùng business mặc định
  const biz = businesses.some((b) => b.id === picked) ? picked : (businesses.find((b) => b.isDefault)?.id ?? "");
  const cur = businesses.find((b) => b.id === biz);
  // Mẫu dùng chung + mẫu riêng của business đang chọn
  const tpls = templates.filter((t) => !t.businessId || t.businessId === biz);
  const [tpl, setTpl] = useState<Tpl | null>(null);
  const [title, setTitle] = useState("");
  const [inputs, setInputs] = useState<Record<string, string>>({});
  const [brief, setBrief] = useState("");
  const [campaign, setCampaign] = useState("");
  const [assets, setAssets] = useState<Asset[]>([]);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);


  function pick(t: Tpl) {
    setTpl(t);
    setInputs(Object.fromEntries(t.fields.map((f) => [f.key, f.type === "select" && f.required ? f.options?.[0] ?? "" : ""])));
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!tpl) return;
    setBusy(true); setErr("");
    try {
      const r = await api("/api/creator/contents", { method: "POST", json: { templateId: tpl.id, businessId: biz || undefined, title, inputs, brief, campaign, assetIds: assets.map((a) => a.id) } });
      router.push(`/creator/${r.content.id}`);
    } catch (e) { setErr(errMsg(e)); setBusy(false); }
  }

  return (
    <>
      <header className="stack" style={{ gap: 6 }}>
        <Link href="/creator" className="eyebrow">← Thư viện content</Link>
        <h1>Tạo yêu cầu nội dung{cur ? ` · ${cur.name}` : ""}</h1>
      </header>
      {businesses.length > 0 && (
        <section className="card">
          <h2>Cho business nào?</h2>
          <div className="biz-bar" role="group" aria-label="Chọn business">
            {businesses.map((b) => (
              <button key={b.id} type="button" className={`biz ${biz === b.id ? "on" : ""}`} style={{ "--biz": b.color } as React.CSSProperties} aria-pressed={biz === b.id}
                onClick={() => { setBiz(b.id); if (tpl?.businessId && tpl.businessId !== b.id) setTpl(null); }}>
                <i aria-hidden="true" />{b.name}
              </button>
            ))}
          </div>
          {cur?.description && <span className="muted" style={{ fontSize: 13 }}>{cur.description}</span>}
        </section>
      )}
      <section className="card">
        <h2>1. Chọn mẫu</h2>
        <div className="tpl-grid">
          {tpls.map((t) => (
            <button key={t.id} type="button" className={`tpl ${tpl?.id === t.id ? "on" : ""}`} onClick={() => pick(t)} aria-pressed={tpl?.id === t.id}>
              <span className="mono" style={{ fontSize: 11, color: "var(--muted)" }}>{t.platform.toUpperCase()} · {t.kind === "video_script" ? "KỊCH BẢN VIDEO" : "BÀI SOCIAL"}</span>
              <b>{t.name}</b>
              <span className="muted" style={{ fontSize: 13 }}>{t.description}</span>
            </button>
          ))}
          {tpls.length === 0 && <p className="muted">Chưa có mẫu nào đang bật.</p>}
        </div>
      </section>
      {tpl && (
        <form className="split" onSubmit={submit}>
          <section className="card main">
            <h2>2. Điền thông tin</h2>
            <label className="f">Tiêu đề (để trống sẽ lấy theo chủ đề)<input className="input" maxLength={160} value={title} onChange={(e) => setTitle(e.target.value)} /></label>
            <div className="grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: 12 }}>
              {tpl.fields.map((f) => (
                <label key={f.key} className="f" style={f.type === "textarea" ? { gridColumn: "1 / -1" } : undefined}>
                  {f.label}{f.required ? " *" : ""}
                  {f.type === "select" ? (
                    <select className="input" required={f.required} value={inputs[f.key] ?? ""} onChange={(e) => setInputs({ ...inputs, [f.key]: e.target.value })}>
                      {!f.required && <option value="">—</option>}
                      {f.options?.map((o) => <option key={o}>{o}</option>)}
                    </select>
                  ) : f.type === "textarea" ? (
                    <textarea className="input" rows={3} required={f.required} placeholder={f.placeholder} value={inputs[f.key] ?? ""} onChange={(e) => setInputs({ ...inputs, [f.key]: e.target.value })} />
                  ) : (
                    <input className="input" type={f.type === "number" ? "number" : "text"} required={f.required} placeholder={f.placeholder} value={inputs[f.key] ?? ""} onChange={(e) => setInputs({ ...inputs, [f.key]: e.target.value })} />
                  )}
                </label>
              ))}
            </div>
            <label className="f">Ghi chú thêm cho người viết<textarea className="input" rows={3} value={brief} onChange={(e) => setBrief(e.target.value)} placeholder="Điều muốn nhấn mạnh, điều cần tránh…" /></label>
            <label className="f">Chiến dịch (tuỳ chọn)<input className="input" maxLength={80} value={campaign} onChange={(e) => setCampaign(e.target.value)} placeholder="Ví dụ: Tết 2027" /></label>
          </section>
          <aside className="side stack">
            <section className="card">
              <h2>3. Ảnh / video tư liệu</h2>
              <MediaUploader assets={assets} onChange={setAssets} />
            </section>
            {err && <div className="error">{err}</div>}
            <button className="btn primary big" disabled={busy}>{busy ? "Đang gửi…" : "Gửi yêu cầu"}</button>
          </aside>
        </form>
      )}
    </>
  );
}
