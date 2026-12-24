"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { api, errMsg } from "@/lib/client";
import EditorTab from "./EditorTab";
import RepoChat from "./RepoChat";
import DeployTab from "./DeployTab";
import HistoryTab, { type AilabCommit } from "./HistoryTab";
import { useT } from "@/components/I18n";
import { ago } from "./status";

export type RepoInfo = { id: string; fullName: string; defaultBranch: string; language: string | null; private: boolean; protected: boolean; htmlUrl: string; pushedAt: string | null; vercelProjectId: string | null; vercelProjectName: string | null };
type Overview = { repo: RepoInfo; warning: string | null; commits: { sha: string; message: string; author: string; date: string; htmlUrl: string }[]; ailabCommits: AilabCommit[]; drafts: { id: string; path: string; instruction: string; createdAt: string }[] };

const TABS = [["chat", "Chat với Claude"], ["edit", "Sửa từng file"], ["overview", "Tổng quan"], ["deploy", "Deploy"], ["history", "Lịch sử AILAB"]] as const;

export default function RepoPage({ id }: { id: string }) {
  const router = useRouter();
  const { t } = useT();
  const [d, setD] = useState<Overview | null>(null);
  const [tab, setTab] = useState<(typeof TABS)[number][0]>("chat");
  const [err, setErr] = useState("");

  const load = useCallback(() => api(`/api/code/repos/${id}`).then(setD).catch((e) => setErr(errMsg(e))), [id]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    const q = new URLSearchParams(window.location.search).get("tab");
    if (q && TABS.some((x) => x[0] === q)) setTab(q as typeof tab);
  }, []);

  async function remove() {
    if (!d || !confirm(t("Gỡ {repo} khỏi AILAB? Repo trên GitHub không bị ảnh hưởng.", { repo: d.repo.fullName }))) return;
    try { await api(`/api/code/repos/${id}`, { method: "DELETE" }); router.push("/code"); } catch (e) { setErr(errMsg(e)); }
  }

  if (!d) return err ? <div className="error" role="alert">{err}</div> : <span className="muted">{t("Đang tải…")}</span>;
  const r = d.repo;
  return (
    <>
      <header className="row between" style={{ alignItems: "flex-end" }}>
        <div className="stack" style={{ gap: 6 }}>
          <Link href="/code" className="eyebrow">← Code</Link>
          <h1 style={{ wordBreak: "break-all" }}>{r.fullName}</h1>
          <span className="row" style={{ gap: 6 }}>
            <span className="badge accent">{r.defaultBranch}</span>
            {r.language && <span className="badge">{r.language}</span>}
            {r.private && <span className="badge">{t("riêng tư")}</span>}
            {r.vercelProjectName && <span className="badge ok">Vercel · {r.vercelProjectName}</span>}
            <span className="muted" style={{ fontSize: 13 }}>Push {ago(r.pushedAt, t)}</span>
          </span>
        </div>
        <div className="row">
          <a className="btn" href={r.htmlUrl} target="_blank" rel="noreferrer">{t("Mở GitHub ↗")}</a>
          <button className="btn danger" onClick={remove}>{t("Gỡ repo")}</button>
        </div>
      </header>
      {r.protected && <div className="notice">{t("Nhánh")} <b>{r.defaultBranch}</b> {t("đang bật bảo vệ trên GitHub, nên AILAB không commit thẳng được. Tắt bảo vệ trong Settings → Branches của repo, hoặc chỉ dùng AILAB để xem.")}</div>}
      {d.warning && <div className="notice">{d.warning}</div>}
      {err && <div className="error" role="alert">{err}</div>}
      <nav className="tabs" role="tablist">
        {TABS.map(([k, label]) => (
          <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? "on" : ""} onClick={() => setTab(k)}>
            {t(label)}{k === "edit" && d.drafts.length ? ` ${t("({n} nháp)", { n: d.drafts.length })}` : ""}
          </button>
        ))}
      </nav>

      {/* Giữ khung chat khi đổi tab, để Claude làm tiếp trong lúc xem chỗ khác */}
      <div style={{ display: tab === "chat" ? "contents" : "none" }}><RepoChat repo={r} onChanged={load} /></div>
      {tab === "edit" && <EditorTab repo={r} drafts={d.drafts} onCommitted={load} />}
      {tab === "overview" && (
        <section className="card">
          <h2>{t("Commit gần đây trên {branch}", { branch: r.defaultBranch })}</h2>
          <div className="scroll-x"><table className="t">
            <thead><tr><th>SHA</th><th>{t("NỘI DUNG")}</th><th>{t("NGƯỜI")}</th><th>{t("LÚC")}</th></tr></thead>
            <tbody>{d.commits.map((c) => (
              <tr key={c.sha}>
                <td className="mono"><a href={c.htmlUrl} target="_blank" rel="noreferrer">{c.sha.slice(0, 7)}</a></td>
                <td>{c.message.split("\n")[0]}{d.ailabCommits.some((a) => a.sha === c.sha) && <> <span className="badge accent">AILAB</span></>}</td>
                <td>{c.author}</td><td>{ago(c.date, t)}</td>
              </tr>
            ))}</tbody>
          </table></div>
        </section>
      )}
      {tab === "deploy" && <DeployTab repo={r} onLinked={load} />}
      {tab === "history" && <HistoryTab commits={d.ailabCommits} onChanged={load} />}
    </>
  );
}
