"use client";
import { useState } from "react";
import { ApiError, apiStep, errMsg, fmtTime } from "@/lib/client";
import { useT } from "@/components/I18n";

export type AilabCommit = { id: string; kind: "ai" | "undo"; path: string; branch: string; sha: string; message: string; instruction: string | null; undoOf: string | null; undoneBy: string | null; htmlUrl: string | null; createdAt: string };

export default function HistoryTab({ commits, onChanged }: { commits: AilabCommit[]; onChanged: () => void }) {
  const { t, locale } = useT();
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");

  async function undo(c: AilabCommit, force = false) {
    if (!force && !confirm(t("Hoàn tác \"{message}\"?\nAILAB sẽ tạo một commit mới đưa {path} về như trước.", { message: c.message, path: c.path }))) return;
    setBusy(c.id); setErr(""); setMsg("");
    try {
      const r = await apiStep(`/api/code/commits/${c.id}/undo`, { method: "POST", json: { force } });
      setMsg(t("Đã hoàn tác bằng commit {sha}.", { sha: r.commit.sha.slice(0, 7) }));
      onChanged();
    } catch (e) {
      if (e instanceof ApiError && e.code === "changed_since" && confirm(`${e.message}\n\n${t("Vẫn hoàn tác?")}`)) return undo(c, true);
      setErr(errMsg(e));
    } finally { setBusy(null); }
  }

  return (
    <section className="card">
      <h2>{t("Commit do AILAB tạo")}</h2>
      {msg && <div className="success">{msg}</div>}
      {err && <div className="error" role="alert">{err}</div>}
      {!commits.length ? <span className="muted">{t("Chưa có commit nào từ AILAB.")}</span> : (
        <div className="scroll-x"><table className="t">
          <thead><tr><th>SHA</th><th>COMMIT</th><th>FILE</th><th>{t("LÚC")}</th><th></th></tr></thead>
          <tbody>{commits.map((c) => (
            <tr key={c.id} style={c.undoneBy ? { opacity: 0.6 } : undefined}>
              <td className="mono">{c.htmlUrl ? <a href={c.htmlUrl} target="_blank" rel="noreferrer">{c.sha.slice(0, 7)}</a> : c.sha.slice(0, 7)}</td>
              <td>
                {c.kind === "undo" && <span className="badge">{t("hoàn tác")}</span>} {c.message}
                {c.instruction && <div className="muted" style={{ fontSize: 12, marginTop: 4 }}>{t("Yêu cầu:")} {c.instruction.slice(0, 200)}</div>}
              </td>
              <td className="mono" style={{ fontSize: 12, wordBreak: "break-all" }}>{c.path}</td>
              <td className="mono" style={{ whiteSpace: "nowrap" }}>{fmtTime(c.createdAt, locale)}</td>
              <td>{c.kind === "ai" && (c.undoneBy ? <span className="badge">{t("đã hoàn tác")}</span> : <button className="btn sm" disabled={busy === c.id} onClick={() => undo(c)}>{busy === c.id ? "…" : t("Hoàn tác")}</button>)}</td>
            </tr>
          ))}</tbody>
        </table></div>
      )}
    </section>
  );
}
