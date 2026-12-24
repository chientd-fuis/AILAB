"use client";
import { useState } from "react";
import { apiStep, errMsg } from "@/lib/client";
import { useT } from "@/components/I18n";

/** Xác nhận commit: hiện repo, nhánh, file; gõ tên repo; server đòi 2FA nếu quá 10 phút. */
export default function CommitModal({ edits, repo, branch, instruction, onDone, onClose }: {
  edits: { id: string; path: string }[]; repo: string; branch: string; instruction: string;
  onDone: (c: { sha: string; htmlUrl: string | null }) => void; onClose: () => void;
}) {
  const { t } = useT();
  const short = repo.split("/")[1];
  const [msg, setMsg] = useState(`AILAB: ${instruction.split("\n")[0]}`.slice(0, 120));
  const [confirm, setConfirm] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  async function go(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setErr("");
    try {
      const r = edits.length === 1
        ? await apiStep(`/api/code/edits/${edits[0].id}/commit`, { method: "POST", json: { message: msg, confirm } })
        : await apiStep("/api/code/edits/commit", { method: "POST", json: { ids: edits.map((x) => x.id), message: msg, confirm } });
      onDone(r.commit);
    } catch (e) { setErr(errMsg(e)); } finally { setBusy(false); }
  }
  return (
    <div className="modal-bg" role="dialog" aria-modal="true" aria-labelledby="commit-title">
      <form className="card modal wide" onSubmit={go}>
        <h2 id="commit-title">{t("Commit thẳng vào {branch}", { branch })}</h2>
        <table className="t"><tbody>
          <tr><td className="muted">Repo</td><td className="mono">{repo}</td></tr>
          <tr><td className="muted">{t("Nhánh")}</td><td className="mono">{branch} <span className="badge warn">{t("không qua Pull Request")}</span></td></tr>
          <tr><td className="muted">File</td><td className="mono" style={{ wordBreak: "break-all" }}>{edits.map((x) => <div key={x.id}>{x.path}</div>)}</td></tr>
        </tbody></table>
        <label className="f">{t("Tên commit")}<input className="input" value={msg} maxLength={120} onChange={(e) => setMsg(e.target.value)} /></label>
        <label className="f"><span>{t("Gõ")} <b className="mono">{short}</b> {t("để xác nhận")}</span>
          <input className="input mono" autoFocus value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="off" spellCheck={false} />
        </label>
        <p className="muted" style={{ margin: 0, fontSize: 13 }}>{t("Nếu đã quá 10 phút từ lần nhập 2FA gần nhất, AILAB sẽ hỏi lại mã 2FA. Commit có thể kích hoạt deploy tự động.")}</p>
        {err && <div className="error" role="alert">{err}</div>}
        <div className="row" style={{ justifyContent: "flex-end" }}>
          <button type="button" className="btn" onClick={onClose}>{t("Huỷ")}</button>
          <button className="btn primary" disabled={busy || confirm.trim() !== short || !msg.trim()}>{busy ? t("Đang commit…") : "Commit"}</button>
        </div>
      </form>
    </div>
  );
}
