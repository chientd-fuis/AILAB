import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

/**
 * CODE_MOCK=1: giả lập GitHub + Vercel bằng một file JSON trên máy,
 * để chạy thử và kiểm thử mảng Code khi không có mạng / token.
 * Không bao giờ bật trên Vercel.
 */
export const codeMock = () => process.env.CODE_MOCK === "1" && !process.env.VERCEL;

type Commit = { sha: string; parent: string | null; message: string; date: string; files: Record<string, string> };
type Run = { id: number; workflowId: number; name: string; status: string; conclusion: string | null; event: string; branch: string; sha: string; createdAt: string };
type Repo = {
  fullName: string; defaultBranch: string; language: string; private: boolean; protected: boolean; description: string;
  heads: Record<string, string>; commits: Commit[]; workflows: { id: number; name: string; path: string }[]; runs: Run[];
};
type Deployment = { uid: string; projectId: string; url: string; state: string; target: string; createdAt: number; sha: string; message: string; logs: string[] };
type State = { repos: Repo[]; projects: { id: string; name: string; org: string; repo: string; framework: string }[]; deployments: Deployment[]; seq: number };

const FILE = () => path.resolve(process.env.CODE_MOCK_DIR || ".data/code-mock", "state.json");
export const blobSha = (s: string) => createHash("sha1").update(`blob ${Buffer.byteLength(s)}\0`).update(s).digest("hex");
const hex = () => randomBytes(20).toString("hex");
const now = () => new Date().toISOString();

const DEMO_FILES: Record<string, string> = {
  "README.md": "# ailab-demo\n\nỨng dụng mẫu để thử mảng Code của AILAB.\n",
  "package.json": '{\n  "name": "ailab-demo",\n  "version": "1.0.0",\n  "scripts": { "build": "tsc" }\n}\n',
  "src/index.ts": 'import { formatPrice } from "./utils/format";\n\nexport function main() {\n  console.log(formatPrice(120000));\n}\n\nmain();\n',
  "src/utils/format.ts": 'export function formatPrice(n: number) {\n  return n.toLocaleString("vi-VN") + " đ";\n}\n',
  ".github/workflows/deploy.yml": "name: Deploy\non:\n  push:\n    branches: [main]\n  workflow_dispatch:\njobs:\n  build:\n    runs-on: ubuntu-latest\n    steps:\n      - uses: actions/checkout@v4\n",
  ".github/workflows/test.yml": "name: Test\non: [push]\njobs:\n  test:\n    runs-on: ubuntu-latest\n    steps:\n      - run: echo ok\n",
  "public/logo.png": "\u0089PNG\r\n\u001a\n\u0000\u0000\u0000",
};

function seed(): State {
  const mk = (fullName: string, branch: string, language: string, prot: boolean, files: Record<string, string>, wf: Repo["workflows"]): Repo => {
    const c: Commit = { sha: hex(), parent: null, message: "Khởi tạo", date: new Date(Date.now() - 86400e3).toISOString(), files };
    return { fullName, defaultBranch: branch, language, private: true, protected: prot, description: "", heads: { [branch]: c.sha }, commits: [c], workflows: wf, runs: [] };
  };
  const demo = mk("chien/ailab-demo", "main", "TypeScript", false, DEMO_FILES, [
    { id: 101, name: "Deploy", path: ".github/workflows/deploy.yml" },
    { id: 102, name: "Test", path: ".github/workflows/test.yml" },
  ]);
  demo.runs.push({ id: 9001, workflowId: 102, name: "Test", status: "completed", conclusion: "success", event: "push", branch: "main", sha: demo.heads.main, createdAt: demo.commits[0].date });
  return {
    repos: [
      demo,
      mk("chien/landing", "master", "HTML", true, { "index.html": "<!doctype html>\n<title>Landing</title>\n<h1>Xin chào</h1>\n" }, []),
      mk("chien/notes", "main", "Markdown", false, { "README.md": "# Ghi chú\n" }, []),
    ],
    projects: [{ id: "prj_demo", name: "ailab-demo", org: "chien", repo: "ailab-demo", framework: "nextjs" }],
    deployments: [{ uid: "dpl_init", projectId: "prj_demo", url: "ailab-demo-init.vercel.app", state: "READY", target: "production", createdAt: Date.now() - 86000e3, sha: demo.heads.main, message: "Khởi tạo", logs: ["Cloning github.com/chien/ailab-demo", "Running \"npm run build\"", "Build Completed"] }],
    seq: 1,
  };
}

export function load(): State {
  const f = FILE();
  if (!existsSync(f)) {
    mkdirSync(path.dirname(f), { recursive: true });
    const s = seed();
    writeFileSync(f, JSON.stringify(s));
    return s;
  }
  return JSON.parse(readFileSync(f, "utf8"));
}
export function save(s: State) {
  writeFileSync(FILE(), JSON.stringify(s));
}
export function repoOf(s: State, fullName: string) {
  const r = s.repos.find((x) => x.fullName.toLowerCase() === fullName.toLowerCase());
  if (!r) throw Object.assign(new Error("Not Found"), { status: 404 });
  return r;
}
export function commitAt(r: Repo, ref: string) {
  const sha = r.heads[ref] ?? ref;
  const c = r.commits.find((x) => x.sha === sha);
  if (!c) throw Object.assign(new Error("No commit found for the ref"), { status: 404 });
  return c;
}

/** Tạo commit mới trên nhánh; nếu repo nối Vercel thì sinh luôn một lần deploy. */
export function commit(s: State, r: Repo, branch: string, message: string, change: (files: Record<string, string>) => void) {
  const head = commitAt(r, branch);
  const files = { ...head.files };
  change(files);
  const c: Commit = { sha: hex(), parent: head.sha, message, date: now(), files };
  r.commits.push(c);
  r.heads[branch] = c.sha;
  const [org, name] = r.fullName.split("/");
  const p = s.projects.find((x) => x.org === org && x.repo === name);
  if (p && branch === r.defaultBranch) {
    s.seq++;
    const failed = /\bfail\b|lỗi build/i.test(message);
    s.deployments.push({
      uid: `dpl_${s.seq}${randomBytes(3).toString("hex")}`, projectId: p.id, url: `${p.name}-${c.sha.slice(0, 7)}.vercel.app`,
      state: failed ? "ERROR" : "READY", target: "production", createdAt: Date.now(), sha: c.sha, message: message.split("\n")[0],
      logs: ["Cloning github.com/" + r.fullName, 'Running "npm run build"', ...(failed ? ["src/index.ts(3,1): error TS2304: Cannot find name 'x'.", "Error: Command \"npm run build\" exited with 1"] : ["Build Completed"])],
    });
  }
  if (r.workflows.some((w) => w.id === 101) && branch === r.defaultBranch) {
    s.seq++;
    r.runs.push({ id: 9000 + s.seq, workflowId: 101, name: "Deploy", status: "completed", conclusion: "success", event: "push", branch, sha: c.sha, createdAt: now() });
  }
  return c;
}
export const nextSeq = (s: State) => ++s.seq;
export type { State as MockState, Repo as MockRepo };
