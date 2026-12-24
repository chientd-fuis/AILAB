"use client";
import { useEffect, useState } from "react";
import { api, apiStep, errMsg, fmtUsd } from "@/lib/client";
import { useT } from "@/components/I18n";

type Limits = { monthlyUsd: number | null; dailyUsd: number | null; warnPct: number; maxTokensPerCall: number; codeMaxTokens: number; allowedModels: string[]; overrideUntil?: string | null };
type Price = { model: string; inputPerMTok: number; outputPerMTok: number; verified: boolean };

export default function CostTab() {
  const { t, locale } = useT();
  const [limits, setLimits] = useState<Limits | null>(null);
  const [spend, setSpend] = useState({ month: 0, day: 0 });
  const [models, setModels] = useState<{ id: string; label: string }[]>([]);
  const [prices, setPrices] = useState<Price[]>([]);
  const [usage, setUsage] = useState<any>(null);
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");

  async function load() {
    const [l, p, u] = await Promise.all([api("/api/settings/limits"), api("/api/settings/prices"), api("/api/usage")]);
    setLimits(l.limits); setSpend(l.spending); setModels(l.models); setPrices(p.prices); setUsage(u);
  }
  useEffect(() => { load().catch((e) => setErr(errMsg(e))); }, []);

  async function saveLimits(extra?: { overrideHours: number }) {
    if (!limits) return;
    setErr(""); setMsg("");
    try {
      const r = await apiStep("/api/settings/limits", { method: "PUT", json: { ...limits, ...extra } });
      setLimits(r.limits); setMsg(t("Đã lưu giới hạn."));
    } catch (e) { setErr(errMsg(e)); }
  }
  async function savePrices() {
    setErr(""); setMsg("");
    try {
      const r = await apiStep("/api/settings/prices", { method: "PUT", json: { prices } });
      setPrices(r.prices); setMsg(t("Đã lưu bảng giá."));
    } catch (e) { setErr(errMsg(e)); }
  }

  if (!limits) return err ? <div className="error">{err}</div> : <p className="muted">{t("Đang tải…")}</p>;
  const pct = (v: number, l: number | null) => (l ? Math.min(100, Math.round((v / l) * 100)) : 0);
  const overrideActive = limits.overrideUntil && new Date(limits.overrideUntil) > new Date();
  const num = (v: string) => (v === "" ? null : Number(v));
  const priceNote = t("Giá hiện là ước tính. Đối chiếu với {link} rồi bấm Lưu để xác nhận.").split("{link}");

  return (
    <div className="stack" style={{ gap: 16 }}>
      {msg && <div className="success">{msg}</div>}
      {err && <div className="error">{err}</div>}
      <div className="grid">
        <section className="card">
          <h2>{t("Giới hạn chi tiêu")}</h2>
          {[["Tháng này", spend.month, limits.monthlyUsd], ["Hôm nay", spend.day, limits.dailyUsd]].map(([label, v, l]) => (
            <div key={label as string} className="stack" style={{ gap: 6 }}>
              <div className="row between"><span>{t(label as string)}</span><span className="mono">{fmtUsd(v as number)} / {l != null ? `$${l}` : "∞"}</span></div>
              <div className={`bar ${pct(v as number, l as number) >= 100 ? "bad" : pct(v as number, l as number) >= limits.warnPct ? "warn" : ""}`}><div style={{ width: `${pct(v as number, l as number)}%` }} /></div>
            </div>
          ))}
          <div className="grid" style={{ gridTemplateColumns: "repeat(2, minmax(0,1fr))", gap: 10 }}>
            <label className="f">{t("Giới hạn tháng (USD)")}<input className="input" type="number" min={0} step="0.5" placeholder={t("Bỏ trống = không giới hạn")} value={limits.monthlyUsd ?? ""} onChange={(e) => setLimits({ ...limits, monthlyUsd: num(e.target.value) })} /></label>
            <label className="f">{t("Giới hạn ngày (USD)")}<input className="input" type="number" min={0} step="0.5" placeholder={t("Bỏ trống = không giới hạn")} value={limits.dailyUsd ?? ""} onChange={(e) => setLimits({ ...limits, dailyUsd: num(e.target.value) })} /></label>
            <label className="f">{t("Cảnh báo khi đạt (%)")}<input className="input" type="number" min={10} max={99} value={limits.warnPct} onChange={(e) => setLimits({ ...limits, warnPct: Number(e.target.value) })} /></label>
            <label className="f">{t("Token tối đa mỗi lần gọi")}<input className="input" type="number" min={256} max={64000} value={limits.maxTokensPerCall} onChange={(e) => setLimits({ ...limits, maxTokensPerCall: Number(e.target.value) })} /></label>
            <label className="f">{t("Token tối đa khi sửa code")}<input className="input" type="number" min={1000} max={64000} value={limits.codeMaxTokens} onChange={(e) => setLimits({ ...limits, codeMaxTokens: Number(e.target.value) })} /></label>
          </div>
          <fieldset style={{ border: 0, padding: 0, margin: 0 }} className="stack">
            <legend style={{ fontSize: 13, color: "var(--text-2)", marginBottom: 6 }}>{t("Model được phép dùng")}</legend>
            {models.map((m) => (
              <label key={m.id} className="row" style={{ fontSize: 14 }}>
                <input type="checkbox" checked={limits.allowedModels.includes(m.id)}
                  onChange={(e) => setLimits({ ...limits, allowedModels: e.target.checked ? [...limits.allowedModels, m.id] : limits.allowedModels.filter((x) => x !== m.id) })} />
                {t(m.label)}
              </label>
            ))}
          </fieldset>
          <div className="row">
            <button className="btn primary" onClick={() => saveLimits()}>{t("Lưu giới hạn")}</button>
            {overrideActive
              ? <button className="btn" onClick={() => saveLimits({ overrideHours: 0 })}>{t("Tắt mở tạm (đang mở đến {time})", { time: new Date(limits.overrideUntil!).toLocaleString(locale) })}</button>
              : <button className="btn" onClick={() => saveLimits({ overrideHours: 24 })}>{t("Mở tạm 24 giờ khi bị chặn")}</button>}
          </div>
        </section>

        <section className="card">
          <h2>{t("Bảng giá model (USD / 1 triệu token)")}</h2>
          {prices.some((p) => !p.verified) && (
            <div className="notice">{priceNote[0]}<a href="https://www.anthropic.com/pricing" target="_blank" rel="noreferrer">{t("bảng giá Anthropic")}</a>{priceNote[1]}</div>
          )}
          <div className="scroll-x">
            <table className="t">
              <thead><tr><th>MODEL</th><th>INPUT</th><th>OUTPUT</th><th></th></tr></thead>
              <tbody>
                {prices.map((p, i) => (
                  <tr key={p.model}>
                    <td className="mono">{p.model}</td>
                    <td><input className="input" aria-label={t("Giá input {model}", { model: p.model })} type="number" step="0.01" min={0} value={p.inputPerMTok} onChange={(e) => setPrices(prices.map((x, j) => (j === i ? { ...x, inputPerMTok: Number(e.target.value) } : x)))} /></td>
                    <td><input className="input" aria-label={t("Giá output {model}", { model: p.model })} type="number" step="0.01" min={0} value={p.outputPerMTok} onChange={(e) => setPrices(prices.map((x, j) => (j === i ? { ...x, outputPerMTok: Number(e.target.value) } : x)))} /></td>
                    <td>{p.verified ? <span className="badge ok">{t("ĐÃ XÁC NHẬN")}</span> : <span className="badge warn">{t("ƯỚC TÍNH")}</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <button className="btn" style={{ alignSelf: "flex-start" }} onClick={savePrices}>{t("Lưu bảng giá")}</button>
        </section>
      </div>

      {usage && (
        <div className="grid">
          <section className="card">
            <h2>{t("Chi phí 30 ngày theo ngày")}</h2>
            {usage.byDay.length === 0 ? <p className="muted">{t("Chưa có lượt gọi nào.")}</p> : (
              <div className="scroll-x"><table className="t">
                <thead><tr><th>{t("NGÀY")}</th><th>TOKEN IN</th><th>TOKEN OUT</th><th>{t("CHI PHÍ")}</th></tr></thead>
                <tbody>{usage.byDay.map((d: any) => <tr key={d.day}><td className="mono">{d.day}</td><td>{d.input.toLocaleString(locale)}</td><td>{d.output.toLocaleString(locale)}</td><td className="mono">{fmtUsd(d.usd)}</td></tr>)}</tbody>
              </table></div>
            )}
          </section>
          <section className="card">
            <h2>{t("Theo model, mảng và người")}</h2>
            {[["Model", usage.byModel, "model"], ["Mảng", usage.byArea, "area"], ["Người", usage.byUser, "name"]].map(([title, rows, key]) => (
              <div key={title as string} className="stack" style={{ gap: 6 }}>
                <span className="mono muted" style={{ fontSize: 11 }}>{t(title as string).toUpperCase()}</span>
                {(rows as any[]).length === 0 && <span className="muted">—</span>}
                {(rows as any[]).map((r, i) => (
                  <div key={i} className="row between" style={{ fontSize: 14 }}><span>{r[key as string] ?? "—"}</span><span className="mono">{t("{n} lượt", { n: r.calls })} · {fmtUsd(r.usd)}</span></div>
                ))}
              </div>
            ))}
          </section>
        </div>
      )}
    </div>
  );
}
