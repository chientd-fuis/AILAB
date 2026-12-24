"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { api, errMsg, fmtTime } from "@/lib/client";
import type { Asset } from "./MediaUploader";
import { useT } from "@/components/I18n";

type Account = { id: string; platform: "facebook" | "tiktok"; name: string; status: string };
type Pub = { id: string; platform: "facebook" | "tiktok"; mode: "auto" | "inbox" | "manual"; status: string; scheduledAt: string; nativeSchedule: boolean; caption: string; assetIds: string[]; permalink: string | null; error: string | null; accountName: string; publishedAt: string | null };

export const PUB_STATUS: Record<string, { label: string; cls: string }> = {
  scheduled: { label: "Đã hẹn giờ", cls: "accent" },
  publishing: { label: "Đang đăng", cls: "warn" },
  due: { label: "Cần đăng tay", cls: "warn" },
  sent: { label: "Chờ bấm đăng trong TikTok", cls: "warn" },
  published: { label: "Đã đăng", cls: "ok" },
  failed: { label: "Lỗi", cls: "bad" },
  canceled: { label: "Đã huỷ", cls: "" },
};
export const MODE_LABEL = { auto: "tự đăng", inbox: "gửi bản nháp vào TikTok", manual: "nhắc đăng tay" } as const;

/** Giá trị cho <input type="datetime-local"> theo giờ máy người dùng. */
const localInput = (d: Date) => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);

export default function PublishPanel({ contentId, assets, onChanged }: { contentId: string; assets: Asset[]; onChanged: () => void }) {
  const { t, locale } = useT();
  const [d, setD] = useState<{ publications: Pub[]; accounts: Account[]; suggestedCaption: string; can: { schedule: boolean } } | null>(null);
  const [open, setOpen] = useState(false);
  const [targets, setTargets] = useState<Record<string, boolean>>({});
  const [ttManual, setTtManual] = useState(false); // TikTok đăng tay (không cần kết nối)
  const [ttMode, setTtMode] = useState<Record<string, "inbox" | "manual">>({});
  const [caption, setCaption] = useState("");
  const [picked, setPicked] = useState<Record<string, boolean>>({});
  const [whenMode, setWhenMode] = useState<"now" | "later">("later");
  const [when, setWhen] = useState(() => localInput(new Date(Date.now() + 3600e3)));
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");

  const load = useCallback(async () => {
    const r = await api(`/api/creator/contents/${contentId}/publications`);
    setD(r);
    setCaption((c) => c || r.suggestedCaption);
  }, [contentId]);
  useEffect(() => { load().catch((e) => setErr(errMsg(e))); }, [load]);
  useEffect(() => {
    // Mặc định chọn: có video → video đầu tiên; không → mọi ảnh
    const v = assets.find((a) => a.mimeType.startsWith("video/"));
    setPicked(Object.fromEntries((v ? [v] : assets.filter((a) => a.mimeType.startsWith("image/"))).map((a) => [a.id, true])));
  }, [assets]);

  const chosen = useMemo(() => assets.filter((a) => picked[a.id]), [assets, picked]);
  const hasVideo = chosen.some((a) => a.mimeType.startsWith("video/"));
  const selected = d?.accounts.filter((a) => targets[a.id]) ?? [];
  const anyTikTok = ttManual || selected.some((a) => a.platform === "tiktok");

  async function submit() {
    setBusy("submit"); setErr(""); setMsg("");
    try {
      const list = [
        ...selected.map((a) => ({ accountId: a.id, platform: a.platform, mode: a.platform === "facebook" ? "auto" : ttMode[a.id] ?? "inbox" })),
        ...(ttManual ? [{ accountId: null, platform: "tiktok", mode: "manual" }] : []),
      ];
      const r = await api(`/api/creator/contents/${contentId}/publications`, {
        method: "POST",
        json: { targets: list, caption, assetIds: chosen.map((a) => a.id), when: whenMode === "now" ? "now" : new Date(when).toISOString() },
      });
      setMsg(r.failed ? t("Đã tạo {n} lần đăng, {failed} lần lỗi (xem bên dưới).", { n: r.publications.length, failed: r.failed }) : whenMode === "now" ? t("Đã gửi đăng.") : t("Đã lên lịch."));
      setOpen(false); setTargets({}); setTtManual(false);
      await load(); onChanged();
    } catch (e) { setErr(errMsg(e)); } finally { setBusy(null); }
  }
  async function act(p: Pub, action: string, extra: Record<string, unknown> = {}) {
    setBusy(p.id); setErr(""); setMsg("");
    try { await api(`/api/publications/${p.id}`, { method: "POST", json: { action, ...extra } }); await load(); onChanged(); }
    catch (e) { setErr(errMsg(e)); } finally { setBusy(null); }
  }

  if (!d) return null;
  const active = d.publications.filter((p) => p.status !== "canceled");
  const fbAcc = d.accounts.filter((a) => a.platform === "facebook");
  const ttAcc = d.accounts.filter((a) => a.platform === "tiktok");

  return (
    <section className="card" style={{ borderColor: "rgba(167,139,250,.5)" }}>
      <div className="row between">
        <h2>{t("Đăng bài")}</h2>
        {d.can.schedule && !open && <button className="btn primary" onClick={() => setOpen(true)}>{t("+ Lên lịch / Đăng")}</button>}
      </div>
      {msg && <div className="success">{msg}</div>}
      {err && <div className="error" role="alert">{err}</div>}

      {open && (
        <div className="stack" style={{ gap: 14, padding: 14, border: "1px solid var(--border)", borderRadius: 10 }}>
          <fieldset className="stack" style={{ border: 0, padding: 0, margin: 0, gap: 6 }}>
            <legend style={{ fontSize: 13, color: "var(--text-2)", marginBottom: 6 }}>{t("Đăng lên")}</legend>
            {fbAcc.map((a) => (
              <label key={a.id} className="row" style={{ fontSize: 14 }}>
                <input type="checkbox" checked={!!targets[a.id]} disabled={a.status === "error"} onChange={(e) => setTargets({ ...targets, [a.id]: e.target.checked })} />
                <span className="badge" style={{ color: "#60A5FA" }}>Facebook</span> {a.name} {a.status === "error" && <span className="badge bad">{t("mất kết nối")}</span>}
              </label>
            ))}
            {ttAcc.map((a) => (
              <div key={a.id} className="row" style={{ fontSize: 14 }}>
                <label className="row"><input type="checkbox" checked={!!targets[a.id]} disabled={a.status === "error"} onChange={(e) => setTargets({ ...targets, [a.id]: e.target.checked })} />
                  <span className="badge" style={{ color: "#F472B6" }}>TikTok</span> {a.name}</label>
                {targets[a.id] && (
                  <select className="input" style={{ maxWidth: 260, minHeight: 34 }} aria-label={t("Cách đăng TikTok")} value={ttMode[a.id] ?? "inbox"} onChange={(e) => setTtMode({ ...ttMode, [a.id]: e.target.value as "inbox" | "manual" })}>
                    <option value="inbox">{t("Gửi bản nháp vào app TikTok")}</option>
                    <option value="manual">{t("Chỉ nhắc đăng tay")}</option>
                  </select>
                )}
              </div>
            ))}
            {!ttAcc.length && (
              <label className="row" style={{ fontSize: 14 }}>
                <input type="checkbox" checked={ttManual} onChange={(e) => setTtManual(e.target.checked)} />
                <span className="badge" style={{ color: "#F472B6" }}>TikTok</span> {t("Nhắc đăng tay (chưa kết nối TikTok)")}
              </label>
            )}
            {!fbAcc.length && <span className="muted" style={{ fontSize: 13 }}>{t("Chưa kết nối Fanpage nào. Chủ workspace vào Cài đặt → Kết nối → Facebook.")}</span>}
          </fieldset>

          <label className="f">Caption
            <textarea className="input" rows={7} value={caption} onChange={(e) => setCaption(e.target.value)} />
            <span className="muted" style={{ fontSize: 12 }}>{t("{n} ký tự", { n: caption.length })}{anyTikTok && caption.length > 2200 ? t(" · TikTok tối đa 2.200") : ""}</span>
          </label>

          <fieldset className="stack" style={{ border: 0, padding: 0, margin: 0, gap: 6 }}>
            <legend style={{ fontSize: 13, color: "var(--text-2)", marginBottom: 6 }}>{t("Ảnh / video kèm theo")}</legend>
            {!assets.length && <span className="muted" style={{ fontSize: 13 }}>{t("Chưa có file nào. Tải lên ở khung Media bên trái.")}</span>}
            {assets.map((a) => (
              <label key={a.id} className="row" style={{ fontSize: 14 }}>
                <input type="checkbox" checked={!!picked[a.id]} onChange={(e) => setPicked({ ...picked, [a.id]: e.target.checked })} />
                <span className="badge">{a.mimeType.startsWith("video/") ? t("video") : t("ảnh")}</span> {a.name}
              </label>
            ))}
            {hasVideo && chosen.length > 1 && <span className="muted" style={{ fontSize: 12 }}>{t("Facebook chỉ đăng video khi có video; ảnh sẽ bị bỏ qua.")}</span>}
            {selected.some((a) => a.platform === "tiktok" && (ttMode[a.id] ?? "inbox") === "inbox") && !hasVideo && <span style={{ color: "var(--warn)", fontSize: 13 }}>{t("Gửi vào TikTok cần chọn một video.")}</span>}
          </fieldset>

          <div className="row">
            <label className="row" style={{ fontSize: 14 }}><input type="radio" name="when" checked={whenMode === "now"} onChange={() => setWhenMode("now")} /> {t("Đăng ngay")}</label>
            <label className="row" style={{ fontSize: 14 }}><input type="radio" name="when" checked={whenMode === "later"} onChange={() => setWhenMode("later")} /> {t("Hẹn giờ")}</label>
            {whenMode === "later" && <input className="input" type="datetime-local" style={{ maxWidth: 240 }} aria-label={t("Giờ đăng")} value={when} onChange={(e) => setWhen(e.target.value)} />}
          </div>
          <div className="row">
            <button className="btn primary" disabled={busy === "submit" || (!selected.length && !ttManual) || !caption.trim()} onClick={submit}>
              {busy === "submit" ? t("Đang gửi…") : whenMode === "now" ? t("Đăng ngay") : t("Lên lịch")}
            </button>
            <button className="btn" onClick={() => setOpen(false)}>{t("Huỷ")}</button>
          </div>
        </div>
      )}

      {active.length === 0 ? (!open && <span className="muted">{t("Chưa lên lịch đăng ở đâu.")}</span>) : (
        <div className="stack" style={{ gap: 10 }}>
          {active.map((p) => {
            const st = PUB_STATUS[p.status] ?? { label: p.status, cls: "" };
            return (
              <div key={p.id} className="stack" style={{ gap: 6, padding: 12, border: "1px solid var(--border)", borderRadius: 10 }}>
                <div className="row between">
                  <span className="row" style={{ gap: 8 }}>
                    <span className="badge" style={{ color: p.platform === "facebook" ? "#60A5FA" : "#F472B6" }}>{p.platform === "facebook" ? "Facebook" : "TikTok"}</span>
                    <b style={{ fontSize: 14 }}>{p.accountName}</b>
                    <span className={`badge ${st.cls}`}>{t(st.label)}</span>
                  </span>
                  <span className="mono muted" style={{ fontSize: 12 }}>{fmtTime(p.publishedAt ?? p.scheduledAt, locale)} · {t(MODE_LABEL[p.mode])}</span>
                </div>
                {p.error && <span style={{ color: "#fecaca", fontSize: 13 }}>{t(p.error)}</span>}
                {p.status === "due" && <span style={{ fontSize: 13 }}>{t("Đến giờ rồi: tải video ở khung Media, copy caption rồi đăng trên app TikTok. Xong bấm “Đã đăng”.")}</span>}
                {p.status === "sent" && <span style={{ fontSize: 13 }}>{t("Video đã nằm trong hộp thư TikTok. Mở app TikTok, dán caption và bấm đăng.")}</span>}
                <div className="row" style={{ gap: 6 }}>
                  {p.permalink && <a className="btn sm" href={p.permalink} target="_blank" rel="noreferrer">{t("Xem bài ↗")}</a>}
                  {p.platform === "tiktok" && p.status !== "published" && <button className="btn sm" onClick={() => navigator.clipboard.writeText(p.caption)}>Copy caption</button>}
                  {d.can.schedule && p.platform === "tiktok" && ["due", "sent", "failed", "scheduled"].includes(p.status) && (
                    <button className="btn sm primary" disabled={busy === p.id} onClick={() => { const link = prompt(t("Dán link bài TikTok (có thể bỏ trống):")) ?? undefined; if (link !== undefined) act(p, "done", { permalink: link || undefined }); }}>{t("Đã đăng")}</button>
                  )}
                  {d.can.schedule && p.status === "failed" && <button className="btn sm" disabled={busy === p.id} onClick={() => act(p, "retry")}>{t("Thử lại")}</button>}
                  {d.can.schedule && p.status === "scheduled" && (
                    <button className="btn sm" disabled={busy === p.id} onClick={() => { const v = prompt(t("Giờ mới (YYYY-MM-DD HH:mm):"), localInput(new Date(p.scheduledAt)).replace("T", " ")); if (v) act(p, "reschedule", { when: new Date(v.replace(" ", "T")).toISOString() }); }}>{t("Đổi giờ")}</button>
                  )}
                  {d.can.schedule && ["scheduled", "due", "failed", "sent"].includes(p.status) && (
                    <button className="btn sm danger" disabled={busy === p.id} onClick={() => confirm(p.nativeSchedule ? t("Huỷ bài này? Bài hẹn giờ trên Facebook cũng sẽ bị xoá.") : t("Huỷ lần đăng này?")) && act(p, "cancel")}>{t("Huỷ")}</button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
