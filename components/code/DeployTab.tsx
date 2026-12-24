"use client";
import { useEffect, useState } from "react";
import { api, apiStep, errMsg } from "@/lib/client";
import type { RepoInfo } from "./RepoPage";
import { useT } from "@/components/I18n";
import { ago, deployState, runState } from "./status";

type Dep = { id: string; url: string; state: string; target: string | null; createdAt: number; sha: string | null; message: string | null; inspectorUrl: string | null };
type Wf = { id: number; name: string; path: string; state: string; dispatchable: boolean };
type Run = { id: number; name: string; status: string; conclusion: string | null; event: string; branch: string; sha: string; createdAt: string; htmlUrl: string };

export default function DeployTab({ repo, onLinked }: { repo: RepoInfo; onLinked: () => void }) {
  const { t } = useT();
  const [dep, setDep] = useState<{ configured: boolean; linked?: boolean; deployments: Dep[] } | null>(null);
  const [projects, setProjects] = useState<{ id: string; name: string; repo: string | null }[] | null>(null);
  const [act, setAct] = useState<{ workflows: Wf[]; runs: Run[] } | null>(null);
  const [actErr, setActErr] = useState("");
  const [logs, setLogs] = useState<{ id: string; lines: string[] } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");

  const loadDep = () => api(`/api/code/repos/${repo.id}/deploys`).then(setDep).catch((e) => setErr(errMsg(e)));
  const loadAct = () => api(`/api/code/repos/${repo.id}/actions`).then(setAct).catch((e) => setActErr(errMsg(e)));
  useEffect(() => { loadDep(); loadAct(); }, [repo.id, repo.vercelProjectId]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (dep?.configured && !dep.linked && !projects) api("/api/code/vercel/projects").then((r) => setProjects(r.projects)).catch(() => {});
  }, [dep, projects]);
  // Tự làm mới khi còn deploy / lần chạy đang build
  useEffect(() => {
    const pending = dep?.deployments.some((d) => deployState(d.state).cls === "warn") || act?.runs.some((r) => r.status !== "completed");
    if (!pending) return;
    const timer = setTimeout(() => { loadDep(); loadAct(); }, 8000);
    return () => clearTimeout(timer);
  }, [dep, act]); // eslint-disable-line react-hooks/exhaustive-deps

  async function link(id: string | null) {
    try { await api(`/api/code/repos/${repo.id}`, { method: "PATCH", json: { vercelProjectId: id } }); onLinked(); } catch (e) { setErr(errMsg(e)); }
  }
  async function redeploy(d: Dep) {
    if (!confirm(d.target === "production" ? t("Redeploy bản {v} lên production?", { v: d.sha?.slice(0, 7) ?? d.id }) : t("Redeploy bản {v}?", { v: d.sha?.slice(0, 7) ?? d.id }))) return;
    setBusy(d.id); setErr(""); setMsg("");
    try { const r = await apiStep("/api/code/vercel/redeploy", { method: "POST", json: { deploymentId: d.id } }); setMsg(t("Đã tạo lần deploy mới {url}", { url: r.url })); loadDep(); }
    catch (e) { setErr(errMsg(e)); } finally { setBusy(null); }
  }
  async function showLogs(d: Dep) {
    if (logs?.id === d.id) return setLogs(null);
    setBusy("log" + d.id);
    try { const r = await api(`/api/code/vercel/logs?id=${encodeURIComponent(d.id)}`); setLogs({ id: d.id, lines: r.lines }); }
    catch (e) { setErr(errMsg(e)); } finally { setBusy(null); }
  }
  async function dispatch(w: Wf) {
    if (!confirm(t("Chạy workflow \"{name}\" trên {branch}?", { name: w.name, branch: repo.defaultBranch }))) return;
    setBusy("wf" + w.id); setErr(""); setMsg("");
    try { await apiStep(`/api/code/repos/${repo.id}/actions`, { method: "POST", json: { workflowId: w.id } }); setMsg(t("Đã gửi lệnh chạy \"{name}\". GitHub có thể mất vài giây để hiện lần chạy.", { name: w.name })); setTimeout(loadAct, 3000); }
    catch (e) { setErr(errMsg(e)); } finally { setBusy(null); }
  }

  return (
    <div className="stack" style={{ gap: 16 }}>
      {msg && <div className="success">{msg}</div>}
      {err && <div className="error" role="alert">{err}</div>}
      <section className="card">
        <div className="row between">
          <h2>Vercel{repo.vercelProjectName ? ` · ${repo.vercelProjectName}` : ""}</h2>
          {dep?.linked && <button className="btn sm" onClick={() => link(null)}>{t("Bỏ nối")}</button>}
        </div>
        {!dep ? <span className="muted">{t("Đang tải…")}</span>
          : !dep.configured ? <span className="muted">{t("Chưa đặt VERCEL_TOKEN (README mục 8).")}</span>
          : !dep.linked ? (
            <div className="row">
              <span className="muted">{t("Repo chưa nối với project Vercel nào.")}</span>
              {projects && (
                <select className="input" style={{ maxWidth: 280 }} aria-label={t("Chọn project Vercel")} defaultValue="" onChange={(e) => e.target.value && link(e.target.value)}>
                  <option value="">{t("Chọn project…")}</option>
                  {projects.map((p) => <option key={p.id} value={p.id}>{p.name}{p.repo ? ` (${p.repo})` : ""}</option>)}
                </select>
              )}
            </div>
          ) : dep.deployments.length === 0 ? <span className="muted">{t("Chưa có lần deploy nào.")}</span> : (
            <div className="scroll-x"><table className="t">
              <thead><tr><th>{t("TRẠNG THÁI")}</th><th>COMMIT</th><th>{t("MÔI TRƯỜNG")}</th><th>{t("LÚC")}</th><th></th></tr></thead>
              <tbody>{dep.deployments.map((d) => {
                const st = deployState(d.state);
                return (
                  <tr key={d.id}>
                    <td><span className="row" style={{ gap: 6 }}><span className={`dot ${st.cls}`} />{t(st.label)}</span></td>
                    <td><span className="mono">{d.sha?.slice(0, 7) ?? "—"}</span> {d.message?.split("\n")[0].slice(0, 70)}</td>
                    <td>{d.target === "production" ? <span className="badge ok">production</span> : <span className="badge">preview</span>}</td>
                    <td>{ago(d.createdAt, t)}</td>
                    <td className="row" style={{ gap: 6, flexWrap: "nowrap" }}>
                      <a className="btn sm" href={`https://${d.url}`} target="_blank" rel="noreferrer">{t("Mở")}</a>
                      <button className="btn sm" disabled={busy === "log" + d.id} onClick={() => showLogs(d)}>{logs?.id === d.id ? t("Ẩn log") : "Log"}</button>
                      <button className="btn sm" disabled={busy === d.id} onClick={() => redeploy(d)}>Redeploy</button>
                    </td>
                  </tr>
                );
              })}</tbody>
            </table></div>
          )}
        {logs && <pre className="logbox" aria-label={t("Log build")}>{logs.lines.length ? logs.lines.join("\n") : t("(không có log)")}</pre>}
      </section>

      <section className="card">
        <h2>GitHub Actions</h2>
        {actErr ? <span className="muted">{actErr}</span> : !act ? <span className="muted">{t("Đang tải…")}</span> : (
          <>
            {act.workflows.length === 0 ? <span className="muted">{t("Repo chưa có workflow nào.")}</span> : (
              <div className="scroll-x"><table className="t">
                <thead><tr><th>WORKFLOW</th><th>FILE</th><th></th></tr></thead>
                <tbody>{act.workflows.map((w) => (
                  <tr key={w.id}>
                    <td>{w.name}</td><td className="mono" style={{ fontSize: 12 }}>{w.path}</td>
                    <td>{w.dispatchable
                      ? <button className="btn sm primary" disabled={busy === "wf" + w.id} onClick={() => dispatch(w)}>{t("Chạy")}</button>
                      : <span className="muted" style={{ fontSize: 12 }}>{t("không chạy tay được")}</span>}</td>
                  </tr>
                ))}</tbody>
              </table></div>
            )}
            <h3 style={{ margin: "8px 0 0", fontSize: 14 }}>{t("Lần chạy gần đây")}</h3>
            {act.runs.length === 0 ? <span className="muted">{t("Chưa có lần chạy.")}</span> : (
              <div className="scroll-x"><table className="t">
                <thead><tr><th>{t("TRẠNG THÁI")}</th><th>WORKFLOW</th><th>{t("KÍCH HOẠT")}</th><th>COMMIT</th><th>{t("LÚC")}</th></tr></thead>
                <tbody>{act.runs.map((r) => {
                  const st = runState(r.status, r.conclusion);
                  return (
                    <tr key={r.id}>
                      <td><a href={r.htmlUrl} target="_blank" rel="noreferrer" className="row" style={{ gap: 6 }}><span className={`dot ${st.cls}`} />{t(st.label)}</a></td>
                      <td>{r.name}</td><td className="mono" style={{ fontSize: 12 }}>{r.event === "workflow_dispatch" ? t("chạy tay") : r.event}</td>
                      <td className="mono">{r.sha?.slice(0, 7)}</td><td>{ago(r.createdAt, t)}</td>
                    </tr>
                  );
                })}</tbody>
              </table></div>
            )}
          </>
        )}
      </section>
    </div>
  );
}
