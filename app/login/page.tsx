"use client";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import Logo from "@/components/Logo";
import { api, errMsg } from "@/lib/client";
import { LangSwitch, useT } from "@/components/I18n";

function LoginInner() {
  const router = useRouter();
  const params = useSearchParams();
  const { t } = useT();
  const [mode, setMode] = useState<"password" | "2fa" | "recovery">(params.get("step") === "2fa" ? "2fa" : "password");
  const [code, setCode] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [rcode, setRcode] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [local, setLocal] = useState(false);

  useEffect(() => {
    api<{ enabled: boolean }>("/api/auth/local").then((r) => setLocal(r.enabled)).catch(() => {});
  }, []);

  async function localLogin() {
    setBusy(true);
    setErr("");
    try {
      const r = await api("/api/auth/local", { method: "POST", json: {} });
      go(r.next);
    } catch (e) {
      setErr(errMsg(e));
    } finally {
      setBusy(false);
    }
  }

  function go(next: string) {
    if (next === "2fa") {
      setMode("2fa");
      setCode("");
    } else {
      router.replace(next);
      router.refresh();
    }
  }

  async function login(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr("");
    try {
      const r = await api("/api/auth/login", { method: "POST", json: { email, password } });
      setPassword("");
      go(r.next);
    } catch (e) {
      setErr(errMsg(e));
    } finally {
      setBusy(false);
    }
  }

  async function verify2fa(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr("");
    try {
      await api("/api/auth/totp/verify", { method: "POST", json: { code } });
      router.replace("/");
      router.refresh();
    } catch (e) {
      setErr(errMsg(e));
    } finally {
      setBusy(false);
    }
  }

  async function recovery(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr("");
    try {
      const r = await api("/api/auth/recovery", { method: "POST", json: { email, code: rcode } });
      go(r.next);
    } catch (e) {
      setErr(errMsg(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="center-wrap">
      <div className="stack" style={{ width: "100%", maxWidth: 440 }}>
        <div className="card auth-card">
          <div className="row between">
            <div className="row"><Logo size={32} /><span style={{ font: "700 22px var(--head)", letterSpacing: ".08em" }}>AILAB</span></div>
            <div className="row"><LangSwitch /><span className="badge ok">● SECURE</span></div>
          </div>

          {mode === "password" && (
            <form className="stack" onSubmit={login}>
              <h1 style={{ fontSize: 26 }}>{t("Đăng nhập workspace")}</h1>
              {local && (
                <button type="button" className="btn primary big" onClick={localLogin} disabled={busy}>
                  {t("Vào thẳng (chạy thử local, không cần mật khẩu)")}
                </button>
              )}
              <label className="f">Email<input className="input" type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} /></label>
              <label className="f">{t("Mật khẩu")}<input className="input" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} /></label>
              <button className={local ? "btn big" : "btn primary big"} disabled={busy}>{busy ? t("Đang đăng nhập…") : t("Đăng nhập")}</button>
              <button type="button" className="btn sm" style={{ alignSelf: "flex-start" }} onClick={() => { setMode("recovery"); setErr(""); }}>
                {t("Quên mật khẩu? Dùng mã khôi phục")}
              </button>
            </form>
          )}

          {mode === "2fa" && (
            <form className="stack" onSubmit={verify2fa}>
              <h1 style={{ fontSize: 24 }}>{t("Xác thực 2 lớp")}</h1>
              <label className="f">
                {t("Mã 6 số từ ứng dụng xác thực")}
                <input className="input otp" inputMode="numeric" autoComplete="one-time-code" autoFocus maxLength={6}
                  value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} />
              </label>
              <button className="btn primary big" disabled={busy || code.length < 6}>{t("Xác nhận")}</button>
            </form>
          )}

          {mode === "recovery" && (
            <form className="stack" onSubmit={recovery}>
              <h1 style={{ fontSize: 24 }}>{t("Dùng mã khôi phục")}</h1>
              <label className="f">Email<input className="input" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} /></label>
              <label className="f">{t("Mã khôi phục (dạng XXXXX-XXXXX)")}<input className="input mono" required value={rcode} onChange={(e) => setRcode(e.target.value)} /></label>
              <button className="btn primary big" disabled={busy}>{t("Tiếp tục")}</button>
              <button type="button" className="btn sm" style={{ alignSelf: "flex-start" }} onClick={() => setMode("password")}>{t("← Quay lại đăng nhập")}</button>
            </form>
          )}

          {err && <div className="error" role="alert">{err}</div>}
        </div>
        <p className="muted" style={{ textAlign: "center", fontSize: 13 }}>{t("Chỉ vào được bằng lời mời. Đăng nhập từ thiết bị mới sẽ được báo cho chủ workspace.")}</p>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return <Suspense><LoginInner /></Suspense>;
}
