import "server-only";
import { HttpError } from "./http";
import * as M from "./code/mock";

/**
 * GitHub REST (không dùng thư viện). Token GITHUB_TOKEN chỉ nằm trên server.
 * Chỉ commit thẳng vào nhánh mặc định qua Contents API, mỗi lần 1 file.
 */

export type GhRepo = { fullName: string; defaultBranch: string; language: string | null; private: boolean; htmlUrl: string; pushedAt: string | null; description: string | null };
export type GhCommit = { sha: string; message: string; author: string; date: string; htmlUrl: string };
export type GhFile = { path: string; size: number };
export type GhWorkflow = { id: number; name: string; path: string; state: string; dispatchable: boolean };
export type GhRun = { id: number; name: string; status: string; conclusion: string | null; event: string; branch: string; sha: string; createdAt: string; htmlUrl: string };

/** Giới hạn file mở/sửa được. Lớn hơn thì Claude khó viết lại cả file trong một lần. */
export const MAX_FILE_BYTES = 200_000;
const IGNORE = /(^|\/)(node_modules|\.git|\.next|dist|build|out|coverage|\.vercel|\.turbo|vendor)\//;

export const githubConfigured = () => M.codeMock() || !!process.env.GITHUB_TOKEN;
const enc = (p: string) => p.split("/").map(encodeURIComponent).join("/");
const ghUrl = (full: string) => `https://github.com/${full}`;

function mapError(status: number, msg: string, what: string): never {
  if (status === 401) throw new HttpError(502, "GitHub từ chối token. Kiểm tra GITHUB_TOKEN (sai hoặc hết hạn).", "github_auth");
  if (status === 403 && /rate limit/i.test(msg)) throw new HttpError(429, "GitHub tạm chặn vì gọi quá nhiều. Thử lại sau ít phút.", "github_rate");
  if (status === 403) throw new HttpError(403, "Token GitHub không có quyền {what}. Xem README mục 8 để cấp quyền.", "github_perm", { what });
  if (status === 404) throw new HttpError(404, "Không tìm thấy trên GitHub ({what}). Có thể token chưa được cấp quyền repo này.", "github_404", { what });
  if (status === 409 || status === 422) throw new HttpError(409, "File đã thay đổi trên GitHub sau khi bạn mở. Mở lại file rồi sửa lại.", "github_conflict");
  throw new HttpError(502, "GitHub lỗi {status}: {msg}", undefined, { status, msg: msg.slice(0, 200) });
}

async function gh<T = any>(pathname: string, init: RequestInit & { json?: unknown } = {}, what = "thao tác này"): Promise<T> {
  const token = process.env.GITHUB_TOKEN;
  if (!token) throw new HttpError(400, "Chưa đặt GITHUB_TOKEN trong biến môi trường.", "github_missing");
  const res = await fetch(`https://api.github.com${pathname}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
      "User-Agent": "AILAB",
      ...(init.json !== undefined ? { "Content-Type": "application/json" } : {}),
    },
    body: init.json !== undefined ? JSON.stringify(init.json) : init.body,
    cache: "no-store",
  });
  if (res.status === 204) return undefined as T;
  const text = await res.text();
  if (!res.ok) {
    let msg = text;
    try { msg = JSON.parse(text).message ?? text; } catch {}
    mapError(res.status, msg, what);
  }
  return text ? JSON.parse(text) : (undefined as T);
}

/** Chạy hàm giả lập, đổi lỗi kiểu GitHub sang HttpError giống bản thật. */
function mock<T>(what: string, fn: (s: M.MockState) => T, write = false): T {
  const s = M.load();
  try {
    const r = fn(s);
    if (write) M.save(s);
    return r;
  } catch (e: any) {
    if (e?.status && !(e instanceof HttpError)) mapError(e.status, e.message, what);
    throw e;
  }
}

const toRepo = (r: any): GhRepo => ({ fullName: r.full_name, defaultBranch: r.default_branch, language: r.language, private: r.private, htmlUrl: r.html_url, pushedAt: r.pushed_at, description: r.description });
const mockRepo = (r: M.MockRepo): GhRepo => ({ fullName: r.fullName, defaultBranch: r.defaultBranch, language: r.language, private: r.private, htmlUrl: ghUrl(r.fullName), pushedAt: M.commitAt(r, r.defaultBranch).date, description: r.description });

export async function listRepos(): Promise<GhRepo[]> {
  if (M.codeMock()) return mock("liệt kê repo", (s) => s.repos.map(mockRepo));
  const out: GhRepo[] = [];
  for (let page = 1; page <= 5; page++) {
    const rows = await gh<any[]>(`/user/repos?per_page=100&sort=pushed&page=${page}&affiliation=owner,collaborator,organization_member`, {}, "liệt kê repo");
    out.push(...rows.map(toRepo));
    if (rows.length < 100) break;
  }
  return out;
}

export async function getRepo(full: string): Promise<GhRepo> {
  if (M.codeMock()) return mock("đọc repo", (s) => mockRepo(M.repoOf(s, full)));
  return toRepo(await gh(`/repos/${full}`, {}, "đọc repo"));
}

/** Nhánh có bật bảo vệ không (bảo vệ sẽ chặn commit thẳng). */
export async function isProtected(full: string, branch: string): Promise<boolean> {
  if (M.codeMock()) return mock("đọc nhánh", (s) => M.repoOf(s, full).protected);
  const b = await gh<any>(`/repos/${full}/branches/${encodeURIComponent(branch)}`, {}, "đọc nhánh");
  return !!b.protected;
}

export async function listCommits(full: string, branch: string, n = 10): Promise<GhCommit[]> {
  if (M.codeMock())
    return mock("đọc commit", (s) => {
      const r = M.repoOf(s, full);
      const out: GhCommit[] = [];
      let c: ReturnType<typeof M.commitAt> | undefined = M.commitAt(r, branch);
      while (c && out.length < n) {
        out.push({ sha: c.sha, message: c.message, author: "chien", date: c.date, htmlUrl: `${ghUrl(full)}/commit/${c.sha}` });
        c = c.parent ? r.commits.find((x) => x.sha === c!.parent) : undefined;
      }
      return out;
    });
  const rows = await gh<any[]>(`/repos/${full}/commits?sha=${encodeURIComponent(branch)}&per_page=${n}`, {}, "đọc commit");
  return rows.map((c) => ({ sha: c.sha, message: c.commit.message, author: c.author?.login ?? c.commit.author?.name ?? "", date: c.commit.author?.date ?? c.commit.committer?.date, htmlUrl: c.html_url }));
}

export async function getTree(full: string, branch: string): Promise<{ files: GhFile[]; truncated: boolean }> {
  if (M.codeMock())
    return mock("đọc cây thư mục", (s) => {
      const c = M.commitAt(M.repoOf(s, full), branch);
      return { files: Object.entries(c.files).map(([p, v]) => ({ path: p, size: Buffer.byteLength(v) })).sort((a, b) => a.path.localeCompare(b.path)), truncated: false };
    });
  const t = await gh<any>(`/repos/${full}/git/trees/${encodeURIComponent(branch)}?recursive=1`, {}, "đọc cây thư mục");
  const files = (t.tree as any[])
    .filter((x) => x.type === "blob" && !IGNORE.test(x.path))
    .slice(0, 8000)
    .map((x) => ({ path: x.path as string, size: x.size as number }));
  return { files, truncated: !!t.truncated || t.tree.length > 8000 };
}

const looksBinary = (b: Buffer) => b.subarray(0, 8000).includes(0);

/** Đọc file văn bản. Trả null nếu file chưa tồn tại. */
export async function readFile(full: string, filePath: string, ref: string): Promise<{ content: string; sha: string; size: number } | null> {
  let buf: Buffer, sha: string;
  if (M.codeMock()) {
    const r = mock("đọc file", (s) => {
      const c = M.commitAt(M.repoOf(s, full), ref);
      return filePath in c.files ? c.files[filePath] : null;
    });
    if (r === null) return null;
    buf = Buffer.from(r, "utf8");
    sha = M.blobSha(r);
  } else {
    let f: any;
    try {
      f = await gh(`/repos/${full}/contents/${enc(filePath)}?ref=${encodeURIComponent(ref)}`, {}, "đọc file");
    } catch (e) {
      if (e instanceof HttpError && e.code === "github_404") return null;
      throw e;
    }
    if (Array.isArray(f) || f.type !== "file") throw new HttpError(400, "Đường dẫn này là thư mục, không phải file.");
    if (f.size > MAX_FILE_BYTES || !f.content) throw new HttpError(413, "File lớn hơn {kb} KB, AILAB chưa mở được.", "too_big", { kb: MAX_FILE_BYTES / 1000 });
    buf = Buffer.from(f.content, "base64");
    sha = f.sha;
  }
  if (buf.length > MAX_FILE_BYTES) throw new HttpError(413, "File lớn hơn {kb} KB, AILAB chưa mở được.", "too_big", { kb: MAX_FILE_BYTES / 1000 });
  if (looksBinary(buf)) throw new HttpError(415, "Đây là file nhị phân (ảnh, font…), không sửa bằng AILAB được.", "binary");
  return { content: buf.toString("utf8"), sha, size: buf.length };
}

type CommitResult = { commitSha: string; parentSha: string | null; blobSha: string | null; htmlUrl: string };

/** Tạo hoặc cập nhật 1 file, commit thẳng vào nhánh. sha = blob cũ (bắt buộc khi cập nhật, để chống ghi đè). */
export async function putFile(full: string, o: { path: string; content: string; message: string; branch: string; sha: string | null }): Promise<CommitResult> {
  if (M.codeMock())
    return mock("ghi file", (s) => {
      const r = M.repoOf(s, full);
      if (r.protected) throw Object.assign(new Error("Protected branch"), { status: 403 });
      const head = M.commitAt(r, o.branch);
      const cur = head.files[o.path];
      if ((cur === undefined) !== (o.sha === null) || (cur !== undefined && M.blobSha(cur) !== o.sha)) throw Object.assign(new Error("sha mismatch"), { status: 409 });
      const c = M.commit(s, r, o.branch, o.message, (f) => { f[o.path] = o.content; });
      return { commitSha: c.sha, parentSha: c.parent, blobSha: M.blobSha(o.content), htmlUrl: `${ghUrl(full)}/commit/${c.sha}` };
    }, true);
  const r = await gh<any>(`/repos/${full}/contents/${enc(o.path)}`, {
    method: "PUT",
    json: { message: o.message, content: Buffer.from(o.content, "utf8").toString("base64"), branch: o.branch, ...(o.sha ? { sha: o.sha } : {}) },
  }, "ghi vào repo (cần quyền Contents: Read and write)");
  return { commitSha: r.commit.sha, parentSha: r.commit.parents?.[0]?.sha ?? null, blobSha: r.content?.sha ?? null, htmlUrl: r.commit.html_url };
}

/**
 * Ghi nhiều file trong MỘT commit (Git Data API). `sha` là blob lúc AILAB đọc file (null = file mới):
 * nếu bất kỳ file nào đã đổi trên GitHub thì dừng, không ghi gì cả.
 */
export async function putFiles(full: string, o: { files: { path: string; content: string; sha: string | null }[]; message: string; branch: string }) {
  const changed = (p: string) => new HttpError(409, "{path} đã thay đổi trên GitHub sau khi Claude đọc. Bỏ bản nháp của file này rồi nhờ Claude sửa lại.", "github_conflict", { path: p });
  if (M.codeMock())
    return mock("ghi file", (s) => {
      const r = M.repoOf(s, full);
      if (r.protected) throw Object.assign(new Error("Protected branch"), { status: 403 });
      const head = M.commitAt(r, o.branch);
      for (const f of o.files) if ((f.path in head.files ? M.blobSha(head.files[f.path]) : null) !== f.sha) throw changed(f.path);
      const c = M.commit(s, r, o.branch, o.message, (all) => { for (const f of o.files) all[f.path] = f.content; });
      return { commitSha: c.sha, parentSha: c.parent as string | null, htmlUrl: `${ghUrl(full)}/commit/${c.sha}` };
    }, true);
  const what = "ghi vào repo (cần quyền Contents: Read and write)";
  const head: string = (await gh<any>(`/repos/${full}/git/ref/heads/${enc(o.branch)}`, {}, what)).object.sha;
  const baseTree: string = (await gh<any>(`/repos/${full}/git/commits/${head}`, {}, what)).tree.sha;
  const cur = await gh<any>(`/repos/${full}/git/trees/${baseTree}?recursive=1`, {}, what);
  const byPath = new Map<string, any>((cur.tree as any[]).map((x) => [x.path, x]));
  for (const f of o.files) {
    let sha: string | null = byPath.get(f.path)?.sha ?? null;
    if (sha === null && cur.truncated) sha = (await readFile(full, f.path, head))?.sha ?? null;
    if (sha !== f.sha) throw changed(f.path);
  }
  const tree = await gh<any>(`/repos/${full}/git/trees`, {
    method: "POST",
    json: { base_tree: baseTree, tree: o.files.map((f) => ({ path: f.path, mode: byPath.get(f.path)?.mode ?? "100644", type: "blob", content: f.content })) },
  }, what);
  const c = await gh<any>(`/repos/${full}/git/commits`, { method: "POST", json: { message: o.message, tree: tree.sha, parents: [head] } }, what);
  // force=false: có người vừa push thì GitHub từ chối, không ghi đè.
  await gh(`/repos/${full}/git/refs/heads/${enc(o.branch)}`, { method: "PATCH", json: { sha: c.sha, force: false } }, what);
  return { commitSha: c.sha as string, parentSha: head as string | null, htmlUrl: c.html_url as string };
}

export async function deleteFile(full: string, o: { path: string; message: string; branch: string; sha: string }): Promise<CommitResult> {
  if (M.codeMock())
    return mock("xoá file", (s) => {
      const r = M.repoOf(s, full);
      const head = M.commitAt(r, o.branch);
      const cur = head.files[o.path];
      if (cur === undefined || M.blobSha(cur) !== o.sha) throw Object.assign(new Error("sha mismatch"), { status: 409 });
      const c = M.commit(s, r, o.branch, o.message, (f) => { delete f[o.path]; });
      return { commitSha: c.sha, parentSha: c.parent, blobSha: null, htmlUrl: `${ghUrl(full)}/commit/${c.sha}` };
    }, true);
  const r = await gh<any>(`/repos/${full}/contents/${enc(o.path)}`, { method: "DELETE", json: { message: o.message, branch: o.branch, sha: o.sha } }, "xoá file");
  return { commitSha: r.commit.sha, parentSha: r.commit.parents?.[0]?.sha ?? null, blobSha: null, htmlUrl: r.commit.html_url };
}

/* ---------- GitHub Actions ---------- */

export async function listWorkflows(full: string, branch: string): Promise<GhWorkflow[]> {
  if (M.codeMock())
    return mock("đọc workflow", (s) => {
      const r = M.repoOf(s, full);
      const files = M.commitAt(r, branch).files;
      return r.workflows.map((w) => ({ ...w, state: "active", dispatchable: /workflow_dispatch/.test(files[w.path] ?? "") }));
    });
  const r = await gh<any>(`/repos/${full}/actions/workflows?per_page=50`, {}, "đọc workflow (cần quyền Actions: Read)");
  return Promise.all(
    (r.workflows as any[]).map(async (w) => {
      let dispatchable = false;
      try {
        const f = await readFile(full, w.path, branch);
        dispatchable = !!f && /^\s*workflow_dispatch\s*:?/m.test(f.content);
      } catch {}
      return { id: w.id, name: w.name, path: w.path, state: w.state, dispatchable };
    })
  );
}

export async function listRuns(full: string, n = 10): Promise<GhRun[]> {
  if (M.codeMock())
    return mock("đọc lần chạy", (s) =>
      [...M.repoOf(s, full).runs].reverse().slice(0, n).map((x) => ({ id: x.id, name: x.name, status: x.status, conclusion: x.conclusion, event: x.event, branch: x.branch, sha: x.sha, createdAt: x.createdAt, htmlUrl: `${ghUrl(full)}/actions/runs/${x.id}` }))
    );
  const r = await gh<any>(`/repos/${full}/actions/runs?per_page=${n}`, {}, "đọc lần chạy");
  return (r.workflow_runs as any[]).map((x) => ({ id: x.id, name: x.name, status: x.status, conclusion: x.conclusion, event: x.event, branch: x.head_branch, sha: x.head_sha, createdAt: x.created_at, htmlUrl: x.html_url }));
}

export async function dispatchWorkflow(full: string, workflowId: number, ref: string) {
  if (M.codeMock())
    return mock("chạy workflow", (s) => {
      const r = M.repoOf(s, full);
      const w = r.workflows.find((x) => x.id === workflowId);
      if (!w) throw Object.assign(new Error("Not Found"), { status: 404 });
      r.runs.push({ id: 9000 + M.nextSeq(s), workflowId, name: w.name, status: "queued", conclusion: null, event: "workflow_dispatch", branch: ref, sha: r.heads[ref], createdAt: new Date().toISOString() });
    }, true);
  await gh(`/repos/${full}/actions/workflows/${workflowId}/dispatches`, { method: "POST", json: { ref } }, "chạy workflow (cần quyền Actions: Read and write)");
}
