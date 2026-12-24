"use client";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import Logo from "@/components/Logo";
import RecoveryCodes from "@/components/RecoveryCodes";
import { api, errMsg } from "@/lib/client";
import { useT } from "@/components/I18n";

export default function Setup2faPage() {
  const router = useRouter();
  const { t } = useT();
  const [qr, setQr] = useState<{ qr: string; secret: string } | null>(null);
  const [code, setCode] = useState("");
  const [codes, setCodes] = useState<string[] | null>(null);
  const [saved, setSaved] = useState(false);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api("/api/auth/totp/enroll", { method: "POST", json: {} })
      .then(setQr)
      .catch((e) => setErr(errMsg(e)));
  }, []);

  async function confirm(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr("");
    try {
      const r = await api("/api/auth/totp/confirm", { method: "POST", json: { code } });
      setCodes(r.recoveryCodes);
    } catch (e) {
      setErr(errMsg(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="center-wrap">
      <div className="card auth-card" style={{ maxWidth: 480 }}>
        <div className="row"><Logo size={32} /><span style={{ font: "700 22px var(--head)", letterSpacing: ".08em" }}>AILAB</span></div>
        <span className="eyebrow">{t("Xác thực 2 lớp")}</span>
        {!codes ? (
          <form className="stack" onSubmit={confirm}>
            <h1 style={{ fontSize: 24 }}>{t("Bật mã 2FA")}</h1>
            <p className="muted" style={{ margin: 0 }}>{t("Quét mã QR bằng Google Authenticator, 1Password hoặc ứng dụng tương tự, rồi nhập mã 6 số.")}</p>
            {qr && (
              <div className="row" style={{ alignItems: "flex-start" }}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={qr.qr} alt={t("Mã QR để thêm AILAB vào ứng dụng xác thực")} width={180} height={180} style={{ borderRadius: 8, background: "#fff" }} />
                <div className="stack" style={{ flex: 1, minWidth: 160 }}>
                  <span className="muted" style={{ fontSize: 12 }}>{t("Không quét được? Nhập khoá thủ công:")}</span>
                  <code className="mono" style={{ wordBreak: "break-all", fontSize: 13 }}>{qr.secret}</code>
                </div>
              </div>
            )}
            <label className="f">{t("Mã 6 số")}
              <input className="input otp" inputMode="numeric" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} />
            </label>
            <button className="btn primary big" disabled={busy || code.length < 6}>{t("Bật 2FA")}</button>
          </form>
        ) : (
          <div className="stack">
            <h1 style={{ fontSize: 24 }}>{t("Mã khôi phục")}</h1>
            <RecoveryCodes codes={codes} />
            <label className="row" style={{ fontSize: 14 }}>
              <input type="checkbox" checked={saved} onChange={(e) => setSaved(e.target.checked)} /> {t("Tôi đã lưu mã khôi phục")}
            </label>
            <button className="btn primary big" disabled={!saved} onClick={() => { router.replace("/"); router.refresh(); }}>{t("Vào workspace")}</button>
          </div>
        )}
        {err && <div className="error" role="alert">{err}</div>}
      </div>
    </div>
  );
}
