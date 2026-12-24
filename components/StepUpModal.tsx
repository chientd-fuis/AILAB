"use client";
import { useEffect, useRef, useState } from "react";
import { api, errMsg } from "@/lib/client";
import { useT } from "@/components/I18n";

/** Hộp thoại nhập lại mã 2FA, mở khi server trả về code "step_up". */
export default function StepUpModal() {
  const { t } = useT();
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const resolver = useRef<((ok: boolean) => void) | null>(null);

  useEffect(() => {
    const h = (e: Event) => {
      resolver.current = (e as CustomEvent).detail.resolve;
      setCode("");
      setErr("");
      setOpen(true);
    };
    window.addEventListener("ailab:stepup", h);
    return () => window.removeEventListener("ailab:stepup", h);
  }, []);

  function close(ok: boolean) {
    setOpen(false);
    resolver.current?.(ok);
    resolver.current = null;
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr("");
    try {
      await api("/api/auth/totp/verify", { method: "POST", json: { code } });
      close(true);
    } catch (e) {
      setErr(errMsg(e));
    } finally {
      setBusy(false);
    }
  }

  if (!open) return null;
  return (
    <div className="modal-bg" role="dialog" aria-modal="true" aria-labelledby="stepup-title">
      <form className="card modal" onSubmit={submit}>
        <h2 id="stepup-title">{t("Xác nhận bằng mã 2FA")}</h2>
        <p className="muted" style={{ margin: 0 }}>{t("Thao tác này cần nhập lại mã 6 số từ ứng dụng xác thực.")}</p>
        <label className="f">
          {t("Mã 2FA")}
          <input className="input otp" inputMode="numeric" autoFocus maxLength={6} value={code} onChange={(e) => setCode(e.target.value)} />
        </label>
        {err && <div className="error">{err}</div>}
        <div className="row" style={{ justifyContent: "flex-end" }}>
          <button type="button" className="btn" onClick={() => close(false)}>{t("Huỷ")}</button>
          <button className="btn primary" disabled={busy || code.length < 6}>{t("Xác nhận")}</button>
        </div>
      </form>
    </div>
  );
}
