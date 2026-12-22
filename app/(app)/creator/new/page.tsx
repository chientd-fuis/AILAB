"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import MediaUploader, { type Asset } from "@/components/creator/MediaUploader";
import { api, errMsg } from "@/lib/client";

type Field = { key: string; label: string; type: "text" | "textarea" | "select" | "number"; options?: string[]; required?: boolean; placeholder?: string };
type Tpl = { id: string; name: string; kind: string; platform: string; description: string; fields: Field[] };

export default function NewRequestPage() {
  const router = useRouter();
  const [tpls, setTpls] = useState<Tpl[]>([]);
  const [tpl, setTpl] = useState<Tpl | null>(null);
  const [title, setTitle] = useState("");
  const [inputs, setInputs] = useState<Record<string, string>>({});
  const [brief, setBrief] = useState("");
  const [campaign, setCampaign] = useState("");
  const [assets, setAssets] = useState<Asset[]>([]);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => { api("/api/creator/templates").then((r) => setTpls(r.templates)).catch((e) => setErr(errMsg(e))); }, []);

  function pick(t: Tpl) {
    setTpl(t);
    setInputs(Object.fromEntries(t.fields.map((f) => [f.key, f.type === "select" && f.required ? f.options?.[0] ?? "" : ""])));
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!tpl) return;
    setBusy(true); setErr("");
    try {
      const r = await api("/api/creator/contents", { method: "POST", json: { templateId: tpl.id, title, inputs, brief, campaign, assetIds: assets.map((a) => a.id) } });
      router.push(`/creator/${r.content.id}`);
    } catch (e) { setErr(errMsg(e)); setBusy(false); }
  }

  return (
    <>
      <header className="stack" style={{ gap: 6 }}>
        <Link href="/creator" className="eyebrow">← Thư viện content</Link>
        <h1>Tạo yêu cầu nội dung</h1>
      </header>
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
