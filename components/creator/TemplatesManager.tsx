"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import Markdown from "./Markdown";
import { api, errMsg, fmtUsd } from "@/lib/client";
import { MODELS } from "@/lib/defaults";
import { useT } from "@/components/I18n";

type Field = { key: string; label: string; type: "text" | "textarea" | "select" | "number"; options?: string[]; required?: boolean; placeholder?: string };
type Tpl = { id?: string; name: string; kind: "video_script" | "social_post"; platform: string; description: string; fields: Field[]; prompt: string; model: string; skillId: string | null; skillVersion: number | null; businessId: string | null; active: boolean };
type Biz = { id: string; name: string; color: string };
type Skill = { id: string; name: string; version: number; area: string };

const EMPTY: Tpl = { name: "", kind: "video_script", platform: "TikTok", description: "", fields: [{ key: "topic", label: "Chủ đề", type: "text", required: true }], prompt: "Viết nội dung {{platform}} về chủ đề: {{topic}}.", model: "claude-sonnet-5-5", skillId: null, skillVersion: null, businessId: null, active: true };

export default function TemplatesManager() {
  const { t: tr } = useT(); // `t` ở đây là mẫu đang sửa
  const [list, setList] = useState<Tpl[]>([]);
  const [skills, setSkills] = useState<Skill[]>([]);
  const [bizs, setBizs] = useState<Biz[]>([]);
  const [t, setT] = useState<Tpl | null>(null);
  const [testInputs, setTestInputs] = useState<Record<string, string>>({});
  const [test, setTest] = useState<{ text: string; costUsd: number } | null>(null);
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  async function load() {
    const [a, s, b] = await Promise.all([api("/api/creator/templates?all=1"), api("/api/creator/skills"), api("/api/creator/businesses")]);
    setList(a.templates); setSkills(s.skills.filter((x: Skill) => x.area !== "code")); setBizs(b.businesses);
  }
  useEffect(() => { load().catch((e) => setErr(errMsg(e))); }, []);

  const setField = (i: number, patch: Partial<Field>) => t && setT({ ...t, fields: t.fields.map((f, j) => (j === i ? { ...f, ...patch } : f)) });

  async function save() {
    if (!t) return;
    setBusy(true); setErr(""); setMsg("");
    try {
      const r = t.id ? await api(`/api/creator/templates/${t.id}`, { method: "PUT", json: t }) : await api("/api/creator/templates", { method: "POST", json: t });
      setT(r.template); setMsg(tr("Đã lưu mẫu.")); await load();
    } catch (e) { setErr(errMsg(e)); } finally { setBusy(false); }
  }
  async function remove() {
    if (!t?.id || !confirm(tr("Xoá mẫu \"{name}\"? Mẫu đã có bài dùng sẽ chỉ bị ẩn.", { name: t.name }))) return;
    try { const r = await api(`/api/creator/templates/${t.id}`, { method: "DELETE" }); setMsg(r.hidden ? tr("Mẫu đã có bài dùng nên được ẩn.") : tr("Đã xoá mẫu.")); setT(null); await load(); } catch (e) { setErr(errMsg(e)); }
  }
  async function runTest() {
    if (!t?.id) return;
    setBusy(true); setErr(""); setTest(null);
    try { setTest(await api(`/api/creator/templates/${t.id}/test`, { method: "POST", json: { inputs: testInputs } })); } catch (e) { setErr(errMsg(e)); } finally { setBusy(false); }
  }

  return (
    <>
      <header className="row between" style={{ alignItems: "flex-end" }}>
        <div className="stack" style={{ gap: 6 }}><Link href="/creator" className="eyebrow">← AI Creator</Link><h1>{tr("Mẫu nội dung")}</h1></div>
        <button className="btn primary" onClick={() => { setT({ ...EMPTY }); setTest(null); setMsg(""); }}>{tr("+ Mẫu mới")}</button>
      </header>
      {msg && <div className="success">{msg}</div>}
      {err && <div className="error" role="alert">{err}</div>}
      <div className="split">
        <aside className="side card" style={{ gap: 8 }}>
          {list.map((x) => (
            <button key={x.id} className={`tpl ${t?.id === x.id ? "on" : ""}`} onClick={() => { setT(x); setTest(null); setTestInputs({}); setMsg(""); }}>
              <span className="mono" style={{ fontSize: 11, color: "var(--muted)" }}>{x.platform.toUpperCase()}{x.active ? "" : tr(" · ĐANG ẨN")} · {bizs.find((z) => z.id === x.businessId)?.name.toUpperCase() ?? tr("DÙNG CHUNG")}</span>
              <b>{x.name}</b>
            </button>
          ))}
        </aside>
        {t ? (
          <section className="main stack" style={{ gap: 16 }}>
            <section className="card">
              <h2>{t.id ? tr("Sửa mẫu") : tr("Mẫu mới")}</h2>
              <div className="grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 12 }}>
                <label className="f">{tr("Tên mẫu")}<input className="input" value={t.name} onChange={(e) => setT({ ...t, name: e.target.value })} /></label>
                <label className="f">{tr("Loại")}<select className="input" value={t.kind} onChange={(e) => setT({ ...t, kind: e.target.value as Tpl["kind"] })}><option value="video_script">{tr("Kịch bản video")}</option><option value="social_post">{tr("Bài social")}</option></select></label>
                <label className="f">{tr("Nền tảng")}<select className="input" value={t.platform} onChange={(e) => setT({ ...t, platform: e.target.value })}>{["TikTok", "Facebook", "Instagram", "YouTube"].map((p) => <option key={p}>{p}</option>)}</select></label>
                <label className="f">Model<select className="input" value={t.model} onChange={(e) => setT({ ...t, model: e.target.value })}>{MODELS.map((m) => <option key={m.id} value={m.id}>{tr(m.label)}</option>)}</select></label>
                <label className="f">Business<select className="input" value={t.businessId ?? ""} onChange={(e) => setT({ ...t, businessId: e.target.value || null })}><option value="">{tr("Dùng chung mọi business")}</option>{bizs.map((z) => <option key={z.id} value={z.id}>{tr("Chỉ {name}", { name: z.name })}</option>)}</select></label>
                <label className="f">AI Skill<select className="input" value={t.skillId ?? ""} onChange={(e) => setT({ ...t, skillId: e.target.value || null, skillVersion: null })}><option value="">{tr("— Không dùng —")}</option>{skills.map((s) => <option key={s.id} value={s.id}>{s.name} (v{s.version})</option>)}</select></label>
                <label className="f">{tr("Phiên bản skill")}
                  <input className="input" type="number" min={1} placeholder={tr("Trống = luôn dùng bản mới nhất")} value={t.skillVersion ?? ""} onChange={(e) => setT({ ...t, skillVersion: e.target.value ? Number(e.target.value) : null })} />
                </label>
              </div>
              <label className="f">{tr("Mô tả ngắn")}<input className="input" value={t.description} onChange={(e) => setT({ ...t, description: e.target.value })} /></label>
              <label className="row" style={{ fontSize: 14 }}><input type="checkbox" checked={t.active} onChange={(e) => setT({ ...t, active: e.target.checked })} /> {tr("Mở cho thành viên dùng")}</label>
            </section>

            <section className="card">
              <div className="row between"><h2>{tr("Ô nhập cho thành viên")}</h2><button className="btn sm" onClick={() => setT({ ...t, fields: [...t.fields, { key: `field_${t.fields.length + 1}`, label: "Ô mới", type: "text" }] })}>{tr("+ Thêm ô")}</button></div>
              <div className="scroll-x"><table className="t">
                <thead><tr><th>{tr("MÃ")}</th><th>{tr("NHÃN")}</th><th>{tr("KIỂU")}</th><th>{tr("LỰA CHỌN (phẩy)")}</th><th>{tr("BẮT BUỘC")}</th><th></th></tr></thead>
                <tbody>{t.fields.map((f, i) => (
                  <tr key={i}>
                    <td><input className="input mono" style={{ minWidth: 100 }} aria-label={tr("Mã ô")} value={f.key} onChange={(e) => setField(i, { key: e.target.value })} /></td>
                    <td><input className="input" style={{ minWidth: 130 }} aria-label={tr("Nhãn ô")} value={f.label} onChange={(e) => setField(i, { label: e.target.value })} /></td>
                    <td><select className="input" aria-label={tr("Kiểu ô")} value={f.type} onChange={(e) => setField(i, { type: e.target.value as Field["type"] })}><option value="text">{tr("Chữ")}</option><option value="textarea">{tr("Đoạn văn")}</option><option value="select">{tr("Chọn")}</option><option value="number">{tr("Số")}</option></select></td>
                    <td><input className="input" style={{ minWidth: 150 }} aria-label={tr("Lựa chọn")} disabled={f.type !== "select"} value={(f.options ?? []).join(", ")} onChange={(e) => setField(i, { options: e.target.value.split(",").map((s) => s.trim()) })} /></td>
                    <td><input type="checkbox" aria-label={tr("Bắt buộc")} checked={!!f.required} onChange={(e) => setField(i, { required: e.target.checked })} /></td>
                    <td><button className="btn sm" aria-label={tr("Bỏ ô {label}", { label: f.label })} onClick={() => setT({ ...t, fields: t.fields.filter((_, j) => j !== i) })}>×</button></td>
                  </tr>
                ))}</tbody>
              </table></div>
            </section>

            <section className="card">
              <h2>{tr("Prompt cho Claude")}</h2>
              <p className="muted" style={{ margin: 0, fontSize: 13 }}>{tr("Chèn giá trị bằng {code}:", { code: "{{mã}}" })} {["platform", ...t.fields.map((f) => f.key)].map((k) => <code key={k} className="mono" style={{ marginRight: 8 }}>{`{{${k}}}`}</code>)}</p>
              <textarea className="input mono" rows={6} style={{ fontSize: 13 }} value={t.prompt} onChange={(e) => setT({ ...t, prompt: e.target.value })} aria-label="Prompt" />
              <div className="row">
                <button className="btn primary" disabled={busy} onClick={save}>{tr("Lưu mẫu")}</button>
                {t.id && <button className="btn danger" onClick={remove}>{tr("Xoá / ẩn")}</button>}
              </div>
            </section>

            {t.id && (
              <section className="card">
                <h2>{tr("Chạy thử")}</h2>
                <div className="grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 10 }}>
                  {t.fields.map((f) => (
                    <label key={f.key} className="f">{f.label}
                      {f.type === "select"
                        ? <select className="input" value={testInputs[f.key] ?? ""} onChange={(e) => setTestInputs({ ...testInputs, [f.key]: e.target.value })}><option value="">—</option>{f.options?.map((o) => <option key={o}>{o}</option>)}</select>
                        : <input className="input" value={testInputs[f.key] ?? ""} onChange={(e) => setTestInputs({ ...testInputs, [f.key]: e.target.value })} />}
                    </label>
                  ))}
                </div>
                <button className="btn" style={{ alignSelf: "flex-start" }} disabled={busy} onClick={runTest}>{busy ? tr("Đang chạy…") : tr("Chạy thử (không lưu bài)")}</button>
                {test && <div className="card" style={{ background: "rgba(8,27,63,.6)" }}><span className="mono muted" style={{ fontSize: 12 }}>{tr("Chi phí {cost}", { cost: fmtUsd(test.costUsd) })}</span><Markdown text={test.text} /></div>}
              </section>
            )}
          </section>
        ) : (
          <section className="main card"><p className="muted" style={{ margin: 0 }}>{tr("Chọn một mẫu bên trái để sửa, hoặc tạo mẫu mới.")}</p></section>
        )}
      </div>
    </>
  );
}
