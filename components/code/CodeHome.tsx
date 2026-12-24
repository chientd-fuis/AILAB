"use client";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { api, errMsg } from "@/lib/client";
import { useT } from "@/components/I18n";
import { ago, deployState } from "./status";

type Repo = { id: string; fullName: string; defaultBranch: string; language: string | null; private: boolean; protected: boolean; pushedAt: string | null; vercelProjectName: string | null; ailabCommits: number };
type GhRepo = { fullName: string; defaultBranch: string; language: string | null; private: boolean; pushedAt: string | null; description: string | null; added: boolean };
type Project = { id: string; name: string; repo: string | null; latest: { id: string; state: string; createdAt: number; url: string; message: string | null } | null };

export default function CodeHome() {
  const { t } = useT();
  const [status, setStatus] = useState<{ github: boolean; vercel: boolean; mock: boolean } | null>(null);
  const [repos, setRepos] = useState<Repo[] | null>(null);
  const [projects, setProjects] = useState<Project[] | null>(null);
  const [picker, setPicker] = useState<GhRepo[] | null>(null);
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState("");

  const loadRepos = () => api("/api/code/repos").then((r) => setRepos(r.repos));
  useEffect(() => {
    api("/api/code/status").then((s) => {
      setStatus(s);
      if (s.vercel) api("/api/code/vercel/projects?latest=1").then((r) => setProjects(r.projects)).catch((e) => setErr(errMsg(e)));
    }).catch((e) => setErr(errMsg(e)));
    loadRepos().catch((e) => setErr(errMsg(e)));
  }, []);

  async function openPicker() {
    setErr(""); setBusy("list");
    try { setPicker((await api("/api/code/github/repos")).repos); } catch (e) { setErr(errMsg(e)); } finally { setBusy(null); }
  }
  async function add(fullName: string) {
    setErr(""); setBusy(fullName);
    try {
      await api("/api/code/repos", { method: "POST", json: { fullName } });
      setPicker((p) => p?.map((r) => (r.fullName === fullName ? { ...r, added: true } : r)) ?? null);
      await loadRepos();
    } catch (e) { setErr(errMsg(e)); } finally { setBusy(null); }
  }
  const filtered = useMemo(() => (picker ?? []).filter((r) => r.fullName.toLowerCase().includes(q.toLowerCase())), [picker, q]);

  return (
    <>
      <header className="row between" style={{ alignItems: "flex-end" }}>
        <div className="stack" style={{ gap: 6 }}><span className="eyebrow">Code</span><h1>{t("Quản lý repo")}</h1></div>
        <div className="row">
          <Link className="btn" href="/code/paste">{t("Dán code")}</Link>
          <button className="btn primary" disabled={!status?.github || busy === "list"} onClick={openPicker}>{busy === "list" ? t("Đang tải…") : t("+ Thêm repo")}</button>
        </div>
      </header>
      {status?.mock && <div className="notice">{t("Đang chạy chế độ giả lập (CODE_MOCK=1): GitHub và Vercel là dữ liệu mẫu trên máy, không đụng tới repo thật.")}</div>}
      {status && !status.github && <div className="notice">{t("Chưa đặt GITHUB_TOKEN. Tạo token theo README mục 8 rồi deploy lại để thêm repo.")}</div>}
      {err && <div className="error" role="alert">{err}</div>}

      {picker && (
        <section className="card">
          <div className="row between"><h2>{t("Chọn repo từ GitHub")}</h2><button className="btn sm" onClick={() => setPicker(null)}>{t("Đóng")}</button></div>
          <input className="input" placeholder={t("Lọc theo tên…")} aria-label={t("Lọc repo")} value={q} onChange={(e) => setQ(e.target.value)} />
          <div className="scroll-x" style={{ maxHeight: 360, overflow: "auto" }}><table className="t">
            <thead><tr><th>REPO</th><th>{t("NHÁNH")}</th><th>{t("NGÔN NGỮ")}</th><th>{t("PUSH GẦN NHẤT")}</th><th></th></tr></thead>
            <tbody>{filtered.map((r) => (
              <tr key={r.fullName}>
                <td className="mono">{r.fullName} {r.private && <span className="badge">{t("riêng tư")}</span>}</td>
                <td className="mono">{r.defaultBranch}</td><td>{r.language ?? "—"}</td><td>{ago(r.pushedAt, t)}</td>
                <td>{r.added ? <span className="badge ok">{t("Đã thêm")}</span> : <button className="btn sm primary" disabled={busy === r.fullName} onClick={() => add(r.fullName)}>{t("Thêm")}</button>}</td>
              </tr>
            ))}</tbody>
          </table></div>
          {!filtered.length && <span className="muted">{t("Không có repo nào. Kiểm tra token đã được cấp quyền repo chưa.")}</span>}
        </section>
      )}

      <section className="stack">
        {repos === null ? <span className="muted">{t("Đang tải…")}</span> : repos.length === 0 ? (
          <div className="card"><p className="muted" style={{ margin: 0 }}>{t("Chưa có repo nào. Bấm “+ Thêm repo” để chọn từ GitHub.")}</p></div>
        ) : (
          <div className="repo-grid">
            {repos.map((r) => {
              const p = projects?.find((x) => x.repo?.toLowerCase() === r.fullName.toLowerCase());
              const st = p?.latest ? deployState(p.latest.state) : null;
              return (
                <Link key={r.id} href={`/code/${r.id}`} className="repo-card">
                  <span className="mono muted" style={{ fontSize: 12 }}>{r.fullName.split("/")[0]}</span>
                  <span className="name">{r.fullName.split("/")[1]}</span>
                  <span className="row" style={{ gap: 6 }}>
                    <span className="badge accent">{r.defaultBranch}</span>
                    {r.language && <span className="badge">{r.language}</span>}
                    {r.protected && <span className="badge warn">{t("nhánh bảo vệ")}</span>}
                  </span>
                  <span className="muted" style={{ fontSize: 13 }}>{t("Push {ago} · {n} commit từ AILAB", { ago: ago(r.pushedAt, t), n: r.ailabCommits })}</span>
                  {st && <span className="row" style={{ gap: 6, fontSize: 13 }}><span className={`dot ${st.cls}`} /> Vercel: {t(st.label)} · {ago(p!.latest!.createdAt, t)}</span>}
                </Link>
              );
            })}
          </div>
        )}
      </section>

      {status?.vercel && (
        <section className="card">
          <h2>{t("Project trên Vercel")}</h2>
          {projects === null ? <span className="muted">{t("Đang tải…")}</span> : (
            <div className="scroll-x"><table className="t">
              <thead><tr><th>PROJECT</th><th>REPO</th><th>{t("DEPLOY GẦN NHẤT")}</th><th>{t("LÚC")}</th></tr></thead>
              <tbody>{projects.map((p) => {
                const st = p.latest ? deployState(p.latest.state) : null;
                return (
                  <tr key={p.id}>
                    <td className="mono">{p.name}</td><td className="mono">{p.repo ?? "—"}</td>
                    <td>{st ? <span className="row" style={{ gap: 6 }}><span className={`dot ${st.cls}`} />{t(st.label)}{p.latest?.message ? ` · ${p.latest.message.slice(0, 60)}` : ""}</span> : "—"}</td>
                    <td>{p.latest ? ago(p.latest.createdAt, t) : "—"}</td>
                  </tr>
                );
              })}</tbody>
            </table></div>
          )}
        </section>
      )}
    </>
  );
}
