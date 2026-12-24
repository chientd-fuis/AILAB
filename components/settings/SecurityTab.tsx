"use client";
import { useEffect, useState } from "react";
import RecoveryCodes from "@/components/RecoveryCodes";
import { api, apiStep, errMsg, fmtTime } from "@/lib/client";
import { useT } from "@/components/I18n";

type Sess = { id: string; ip: string | null; userAgent: string | null; createdAt: string; lastSeenAt: string; current: boolean };

export default function SecurityTab() {
  const { t, locale } = useT();
  const [sessions, setSessions] = useState<Sess[]>([]);
  const [totp, setTotp] = useState(false);
  const [codes, setCodes] = useState<string[] | null>(null);
  const [current, setCurrent] = useState("");
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [err, setErr] = useState("");
  const [msg, setMsg] = useState("");

  async function load() {
    const s = await api("/api/auth/sessions");
    setSessions(s.sessions); setTotp(s.totpEnabled);
  }
  useEffect(() => { load().catch((e) => setErr(errMsg(e))); }, []);

  async function run(fn: () => Promise<unknown>, ok?: string) {
    setErr(""); setMsg("");
    try { await fn(); if (ok) setMsg(ok); await load(); } catch (e) { setErr(errMsg(e)); }
  }

  const changePassword = (e: React.FormEvent) => {
    e.preventDefault();
    if (pw !== pw2) { setMsg(""); setErr(t("Hai lần nhập mật khẩu mới không giống nhau")); return; }
    run(async () => {
      await apiStep("/api/auth/password", { method: "POST", json: { current, password: pw } });
      setCurrent(""); setPw(""); setPw2("");
    }, t("Đã đổi mật khẩu và đăng xuất các thiết bị khác."));
  };

  return (
    <div className="stack" style={{ gap: 16 }}>
      {msg && <div className="success">{msg}</div>}
      {err && <div className="error">{err}</div>}
      <div className="grid">
        <section className="card">
          <h2>{t("Đổi mật khẩu")}</h2>
          <form className="stack" onSubmit={changePassword}>
            {!totp && <label className="f">{t("Mật khẩu hiện tại")}<input className="input" type="password" autoComplete="current-password" required value={current} onChange={(e) => setCurrent(e.target.value)} /></label>}
            <label className="f">{t("Mật khẩu mới (ít nhất 12 ký tự)")}<input className="input" type="password" autoComplete="new-password" required minLength={12} maxLength={200} value={pw} onChange={(e) => setPw(e.target.value)} /></label>
            <label className="f">{t("Nhập lại mật khẩu mới")}<input className="input" type="password" autoComplete="new-password" required value={pw2} onChange={(e) => setPw2(e.target.value)} /></label>
            <button className="btn primary" style={{ alignSelf: "flex-start" }}>{t("Đổi mật khẩu")}</button>
          </form>
        </section>

        <section className="card">
          <h2>{t("Xác thực 2 lớp")}</h2>
          {totp ? (
            <>
              <span className="badge ok" style={{ alignSelf: "flex-start" }}>{t("ĐANG BẬT")}</span>
              <button className="btn" style={{ alignSelf: "flex-start" }} onClick={() => run(async () => {
                const r = await apiStep("/api/auth/sessions", { method: "POST", json: { action: "regen-recovery" } });
                setCodes(r.recoveryCodes);
              }, t("Đã tạo bộ mã khôi phục mới. Bộ cũ hết hiệu lực."))}>{t("Tạo lại mã khôi phục")}</button>
              {codes && <RecoveryCodes codes={codes} />}
            </>
          ) : (
            <>
              <span className="badge" style={{ alignSelf: "flex-start" }}>{t("CHƯA BẬT")}</span>
              <p className="muted" style={{ margin: 0 }}>{t("Bật 2FA để bảo vệ tài khoản tốt hơn.")}</p>
              <a className="btn" style={{ alignSelf: "flex-start" }} href="/setup/2fa">{t("Bật 2FA")}</a>
            </>
          )}
        </section>
      </div>

      <section className="card">
        <div className="row between"><h2>{t("Phiên đăng nhập")}</h2>
          <button className="btn sm danger" onClick={() => run(() => apiStep("/api/auth/sessions", { method: "POST", json: { action: "revoke-others" } }), t("Đã đăng xuất các thiết bị khác."))}>{t("Đăng xuất mọi thiết bị khác")}</button>
        </div>
        <div className="scroll-x"><table className="t">
          <thead><tr><th>{t("THIẾT BỊ")}</th><th>IP</th><th>{t("ĐĂNG NHẬP")}</th><th>{t("HOẠT ĐỘNG")}</th><th></th></tr></thead>
          <tbody>{sessions.map((s) => (
            <tr key={s.id}>
              <td style={{ maxWidth: 360 }}>{(s.userAgent || "—").slice(0, 90)} {s.current && <span className="badge accent">{t("PHIÊN NÀY")}</span>}</td>
              <td className="mono">{s.ip}</td><td className="mono">{fmtTime(s.createdAt, locale)}</td><td className="mono">{fmtTime(s.lastSeenAt, locale)}</td>
              <td>{!s.current && <button className="btn sm" onClick={() => run(() => api(`/api/auth/sessions?id=${s.id}`, { method: "DELETE" }))}>{t("Thu hồi")}</button>}</td>
            </tr>
          ))}</tbody>
        </table></div>
      </section>
    </div>
  );
}
