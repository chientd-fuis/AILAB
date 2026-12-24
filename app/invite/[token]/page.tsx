"use client";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import Logo from "@/components/Logo";
import { api, errMsg } from "@/lib/client";
import { useT } from "@/components/I18n";

export default function InvitePage() {
  const { token } = useParams<{ token: string }>();
  const router = useRouter();
  const { t } = useT();
  const [state, setState] = useState<"checking" | "ok" | "bad">("checking");
  const [note, setNote] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api("/api/invites/accept", { method: "POST", json: { action: "check", token } })
      .then((r) => { setNote(r.note); setState("ok"); })
      .catch((e) => { setErr(errMsg(e)); setState("bad"); });
  }, [token]);

  async function join(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr("");
    try {
      const r = await api("/api/invites/accept", { method: "POST", json: { action: "join", token, name, email, password } });
      router.replace(r.next);
    } catch (e) {
      setErr(errMsg(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="center-wrap">
      <form className="card auth-card" onSubmit={join}>
        <div className="row"><Logo size={32} /><span style={{ font: "700 22px var(--head)", letterSpacing: ".08em" }}>AILAB</span></div>
        <div className="stack" style={{ gap: 6 }}>
          <span className="eyebrow">{t("Lời mời tham gia")}</span>
          <h1 style={{ fontSize: 24 }}>{t("Tham gia workspace AILAB")}</h1>
          {note && <p className="muted" style={{ margin: 0 }}>{t("Ghi chú: {note}", { note })}</p>}
        </div>
        {state === "ok" && (
          <>
            <label className="f">{t("Tên của bạn")}<input className="input" required maxLength={60} value={name} onChange={(e) => setName(e.target.value)} /></label>
            <label className="f">Email<input className="input" type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} /></label>
            <label className="f">{t("Mật khẩu (ít nhất 12 ký tự)")}<input className="input" type="password" autoComplete="new-password" required minLength={12} maxLength={200} value={password} onChange={(e) => setPassword(e.target.value)} /></label>
            <button className="btn primary big" disabled={busy || !name.trim() || !email.trim() || !password}>{busy ? t("Đang tạo tài khoản…") : t("Tạo tài khoản và tham gia")}</button>
          </>
        )}
        {state === "checking" && <p className="muted">{t("Đang kiểm tra lời mời…")}</p>}
        {err && <div className="error" role="alert">{err}</div>}
      </form>
    </div>
  );
}
