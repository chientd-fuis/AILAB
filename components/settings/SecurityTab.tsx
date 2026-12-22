"use client";
import { useEffect, useState } from "react";
import RecoveryCodes from "@/components/RecoveryCodes";
import { api, apiStep, errMsg, fmtTime } from "@/lib/client";

type Sess = { id: string; ip: string | null; userAgent: string | null; createdAt: string; lastSeenAt: string; current: boolean };

export default function SecurityTab() {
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
    if (pw !== pw2) { setMsg(""); setErr("Hai lần nhập mật khẩu mới không giống nhau"); return; }
    run(async () => {
      await apiStep("/api/auth/password", { method: "POST", json: { current, password: pw } });
      setCurrent(""); setPw(""); setPw2("");
    }, "Đã đổi mật khẩu và đăng xuất các thiết bị khác.");
  };

  return (
    <div className="stack" style={{ gap: 16 }}>
      {msg && <div className="success">{msg}</div>}
      {err && <div className="error">{err}</div>}
      <div className="grid">
        <section className="card">
          <h2>Đổi mật khẩu</h2>
          <form className="stack" onSubmit={changePassword}>
            {!totp && <label className="f">Mật khẩu hiện tại<input className="input" type="password" autoComplete="current-password" required value={current} onChange={(e) => setCurrent(e.target.value)} /></label>}
            <label className="f">Mật khẩu mới (ít nhất 12 ký tự)<input className="input" type="password" autoComplete="new-password" required minLength={12} maxLength={200} value={pw} onChange={(e) => setPw(e.target.value)} /></label>
            <label className="f">Nhập lại mật khẩu mới<input className="input" type="password" autoComplete="new-password" required value={pw2} onChange={(e) => setPw2(e.target.value)} /></label>
            <button className="btn primary" style={{ alignSelf: "flex-start" }}>Đổi mật khẩu</button>
          </form>
        </section>

        <section className="card">
          <h2>Xác thực 2 lớp</h2>
          {totp ? (
            <>
              <span className="badge ok" style={{ alignSelf: "flex-start" }}>ĐANG BẬT</span>
              <button className="btn" style={{ alignSelf: "flex-start" }} onClick={() => run(async () => {
                const r = await apiStep("/api/auth/sessions", { method: "POST", json: { action: "regen-recovery" } });
                setCodes(r.recoveryCodes);
              }, "Đã tạo bộ mã khôi phục mới. Bộ cũ hết hiệu lực.")}>Tạo lại mã khôi phục</button>
              {codes && <RecoveryCodes codes={codes} />}
            </>
          ) : (
            <>
              <span className="badge" style={{ alignSelf: "flex-start" }}>CHƯA BẬT</span>
              <p className="muted" style={{ margin: 0 }}>Bật 2FA để bảo vệ tài khoản tốt hơn.</p>
              <a className="btn" style={{ alignSelf: "flex-start" }} href="/setup/2fa">Bật 2FA</a>
            </>
          )}
        </section>
      </div>

      <section className="card">
        <div className="row between"><h2>Phiên đăng nhập</h2>
          <button className="btn sm danger" onClick={() => run(() => apiStep("/api/auth/sessions", { method: "POST", json: { action: "revoke-others" } }), "Đã đăng xuất các thiết bị khác.")}>Đăng xuất mọi thiết bị khác</button>
        </div>
        <div className="scroll-x"><table className="t">
          <thead><tr><th>THIẾT BỊ</th><th>IP</th><th>ĐĂNG NHẬP</th><th>HOẠT ĐỘNG</th><th></th></tr></thead>
          <tbody>{sessions.map((s) => (
            <tr key={s.id}>
              <td style={{ maxWidth: 360 }}>{(s.userAgent || "—").slice(0, 90)} {s.current && <span className="badge accent">PHIÊN NÀY</span>}</td>
              <td className="mono">{s.ip}</td><td className="mono">{fmtTime(s.createdAt)}</td><td className="mono">{fmtTime(s.lastSeenAt)}</td>
              <td>{!s.current && <button className="btn sm" onClick={() => run(() => api(`/api/auth/sessions?id=${s.id}`, { method: "DELETE" }))}>Thu hồi</button>}</td>
            </tr>
          ))}</tbody>
        </table></div>
      </section>
    </div>
  );
}
