import "server-only";
import { randomBytes } from "node:crypto";
import { HttpError } from "./http";
import * as M from "./code/mock";

/** Vercel REST: danh sách project, deploy gần đây, redeploy, log build. */

export type VProject = { id: string; name: string; framework: string | null; repo: string | null };
export type VDeployment = { id: string; url: string; state: string; target: string | null; createdAt: number; sha: string | null; message: string | null; inspectorUrl: string | null };

export const vercelConfigured = () => M.codeMock() || !!process.env.VERCEL_TOKEN;

async function vc<T = any>(pathname: string, init: RequestInit & { json?: unknown } = {}): Promise<T> {
  const token = process.env.VERCEL_TOKEN;
  if (!token) throw new HttpError(400, "Chưa đặt VERCEL_TOKEN trong biến môi trường.", "vercel_missing");
  const team = process.env.VERCEL_TEAM_ID;
  const url = new URL(`https://api.vercel.com${pathname}`);
  if (team) url.searchParams.set("teamId", team);
  const res = await fetch(url, {
    ...init,
    headers: { Authorization: `Bearer ${token}`, ...(init.json !== undefined ? { "Content-Type": "application/json" } : {}) },
    body: init.json !== undefined ? JSON.stringify(init.json) : init.body,
    cache: "no-store",
  });
  const text = await res.text();
  if (!res.ok) {
    let msg = text;
    try { msg = JSON.parse(text).error?.message ?? text; } catch {}
    if (res.status === 401 || res.status === 403) throw new HttpError(502, "Vercel từ chối token. Kiểm tra VERCEL_TOKEN và VERCEL_TEAM_ID.", "vercel_auth");
    if (res.status === 404) throw new HttpError(404, "Không tìm thấy trên Vercel.");
    throw new HttpError(502, "Vercel lỗi {status}: {msg}", undefined, { status: res.status, msg: msg.slice(0, 200) });
  }
  return text ? JSON.parse(text) : (undefined as T);
}

const mapState = (s: string) => (s || "").toUpperCase(); // READY, ERROR, BUILDING, QUEUED, CANCELED, INITIALIZING

export async function listProjects(): Promise<VProject[]> {
  if (M.codeMock()) return M.load().projects.map((p) => ({ id: p.id, name: p.name, framework: p.framework, repo: `${p.org}/${p.repo}` }));
  const r = await vc<any>("/v9/projects?limit=100");
  return (r.projects as any[]).map((p) => ({
    id: p.id,
    name: p.name,
    framework: p.framework ?? null,
    repo: p.link?.type === "github" && p.link.org && p.link.repo ? `${p.link.org}/${p.link.repo}` : null,
  }));
}

export async function listDeployments(projectId: string, n = 10): Promise<VDeployment[]> {
  if (M.codeMock())
    return M.load().deployments.filter((d) => d.projectId === projectId).sort((a, b) => b.createdAt - a.createdAt).slice(0, n)
      .map((d) => ({ id: d.uid, url: d.url, state: d.state, target: d.target, createdAt: d.createdAt, sha: d.sha, message: d.message, inspectorUrl: null }));
  const r = await vc<any>(`/v6/deployments?projectId=${encodeURIComponent(projectId)}&limit=${n}`);
  return (r.deployments as any[]).map((d) => ({
    id: d.uid,
    url: d.url,
    state: mapState(d.readyState ?? d.state),
    target: d.target ?? null,
    createdAt: d.createdAt ?? d.created,
    sha: d.meta?.githubCommitSha ?? null,
    message: d.meta?.githubCommitMessage ?? null,
    inspectorUrl: d.inspectorUrl ?? null,
  }));
}

/** Tạo lần deploy mới từ một lần deploy cũ (giống nút Redeploy trên Vercel). */
export async function redeploy(deploymentId: string): Promise<{ id: string; url: string }> {
  if (M.codeMock()) {
    const s = M.load();
    const d = s.deployments.find((x) => x.uid === deploymentId);
    if (!d) throw new HttpError(404, "Không tìm thấy lần deploy.");
    const nd = { ...d, uid: `dpl_${M.nextSeq(s)}${randomBytes(3).toString("hex")}`, createdAt: Date.now(), state: "READY", logs: [...d.logs.filter((l) => !/error/i.test(l)), "Redeploy xong"] };
    s.deployments.push(nd);
    M.save(s);
    return { id: nd.uid, url: nd.url };
  }
  const d = await vc<any>(`/v13/deployments/${encodeURIComponent(deploymentId)}`);
  const r = await vc<any>("/v13/deployments?forceNew=1", {
    method: "POST",
    json: { name: d.name, deploymentId, target: d.target === "production" ? "production" : undefined, meta: { action: "redeploy", source: "ailab" } },
  });
  return { id: r.id, url: r.url };
}

/** Log build (300 dòng cuối). */
export async function buildLogs(deploymentId: string): Promise<string[]> {
  if (M.codeMock()) {
    const d = M.load().deployments.find((x) => x.uid === deploymentId);
    if (!d) throw new HttpError(404, "Không tìm thấy lần deploy.");
    return d.logs;
  }
  const r = await vc<any[]>(`/v3/deployments/${encodeURIComponent(deploymentId)}/events?builds=1&limit=-1`);
  return (Array.isArray(r) ? r : [])
    .map((e) => e?.payload?.text ?? e?.text ?? "")
    .filter((t: string) => t)
    .slice(-300);
}
