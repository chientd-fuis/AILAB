#!/usr/bin/env node
// AILAB Worker — máy chạy AI tại nhà.
// Hỏi AILAB "có việc AI không?", chạy Claude Code (`claude -p`) bằng gói Claude Pro/Max đã đăng nhập
// trên máy này, rồi gửi kết quả về. Không cần thư viện ngoài, chỉ cần Node.js 18+ và Claude Code.
//
// Cấu hình: file config.json cạnh file này (install.ps1 tạo), hoặc biến môi trường:
//   AILAB_URL, AILAB_WORKER_TOKEN, CLAUDE_PATH, AILAB_CONCURRENCY, AILAB_POLL_MS
// Chạy tay: node ailab-worker.mjs [--config đường-dẫn] [--once]

import { spawn, execFileSync } from "node:child_process";
import { appendFileSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const VERSION = "1.0.0";
const HERE = path.dirname(fileURLToPath(import.meta.url));
const argv = process.argv.slice(2);
const cfgPath = argv.includes("--config") ? argv[argv.indexOf("--config") + 1] : path.join(HERE, "config.json");
const ONCE = argv.includes("--once");

function loadConfig() {
  let c = {};
  if (existsSync(cfgPath)) c = JSON.parse(readFileSync(cfgPath, "utf8").replace(/^\uFEFF/, "")); // PowerShell 5 ghi kèm BOM
  const url = (process.env.AILAB_URL || c.url || "").replace(/\/+$/, "");
  const token = process.env.AILAB_WORKER_TOKEN || c.token || "";
  if (!url || !token) {
    console.error("Thiếu url hoặc token. Chạy lại install.ps1 hoặc đặt AILAB_URL và AILAB_WORKER_TOKEN.");
    process.exit(2);
  }
  return {
    url,
    token,
    claudePath: process.env.CLAUDE_PATH || c.claudePath || "",
    concurrency: Math.max(1, Math.min(4, Number(process.env.AILAB_CONCURRENCY || c.concurrency || 2))),
    pollIdleMs: Math.max(2000, Number(process.env.AILAB_POLL_MS || c.pollMs || 6000)),
    pollBusyMs: 1500,
    jobTimeoutMs: Number(c.jobTimeoutMs || 270_000),
    logFile: c.logFile || path.join(path.dirname(cfgPath), "worker.log"),
  };
}
const C = loadConfig();
const HOST = os.hostname().slice(0, 40);

/* ---------- log có xoay vòng 2 MB ---------- */
function log(...a) {
  const line = `[${new Date().toISOString()}] ${a.map((x) => (typeof x === "string" ? x : JSON.stringify(x))).join(" ")}`;
  console.log(line);
  try {
    if (existsSync(C.logFile) && statSync(C.logFile).size > 2 * 1024 * 1024) renameSync(C.logFile, C.logFile + ".1");
    appendFileSync(C.logFile, line + "\n");
  } catch {}
}

/* ---------- tìm lệnh claude ---------- */
function findClaude() {
  if (C.claudePath) return C.claudePath;
  try {
    const out = execFileSync(process.platform === "win32" ? "where" : "which", ["claude"], { encoding: "utf8" }).split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
    // Ưu tiên claude.exe (bộ cài native), rồi claude.cmd (cài qua npm)
    return out.find((p) => /\.exe$/i.test(p)) || out.find((p) => /\.cmd$/i.test(p)) || out[0];
  } catch {
    // Chưa có trong PATH: thử các chỗ bộ cài hay đặt
    const home = os.homedir();
    const guess = [path.join(home, ".local", "bin", process.platform === "win32" ? "claude.exe" : "claude"), path.join(process.env.APPDATA || "", "npm", "claude.cmd")];
    const hit = guess.find((p) => existsSync(p));
    if (hit) return hit;
    log("Không tìm thấy lệnh claude. Cài Claude Code và đăng nhập bằng gói Pro/Max trước.");
    process.exit(3);
  }
}
const CLAUDE = findClaude();

const q = (a) => (/[\s"&|<>^%]/.test(a) ? `"${a.replace(/"/g, '\\"')}"` : a);
function spawnClaude(args, opts) {
  if (process.platform === "win32" && /\.(cmd|bat)$/i.test(CLAUDE)) {
    // .cmd phải chạy qua cmd.exe
    return spawn(process.env.ComSpec || "cmd.exe", ["/d", "/s", "/c", `"${[CLAUDE, ...args].map(q).join(" ")}"`], { ...opts, windowsVerbatimArguments: true, windowsHide: true });
  }
  return spawn(CLAUDE, args, { ...opts, windowsHide: true });
}

function claudeVersion() {
  return new Promise((resolve) => {
    let out = "";
    const p = spawnClaude(["--version"], { stdio: ["ignore", "pipe", "ignore"] });
    p.stdout.on("data", (d) => (out += d));
    p.on("close", () => resolve(out.trim().slice(0, 60)));
    p.on("error", () => resolve(""));
  });
}

/* ---------- gọi AILAB ---------- */
async function call(method, pathname, json) {
  const res = await fetch(C.url + pathname, {
    method,
    headers: { Authorization: `Bearer ${C.token}`, ...(json ? { "Content-Type": "application/json" } : {}) },
    body: json ? JSON.stringify(json) : undefined,
    signal: AbortSignal.timeout(30_000),
  });
  if (res.status === 401) throw Object.assign(new Error("Token máy tại nhà sai hoặc đã bị thu hồi. Tạo token mới trong AILAB rồi chạy lại install.ps1."), { auth: true });
  if (!res.ok) throw new Error(`AILAB trả lỗi ${res.status}`);
  return res.json();
}

/* ---------- chạy một việc ---------- */
const DISALLOWED = "Bash,Edit,MultiEdit,Write,Read,Glob,Grep,LS,WebFetch,WebSearch,NotebookEdit,NotebookRead,Task,TodoWrite";

function runClaude(job) {
  return new Promise((resolve) => {
    const dir = path.join(os.tmpdir(), "ailab-worker", job.id);
    mkdirSync(dir, { recursive: true });
    const args = ["-p", "--output-format", "json", "--model", job.model, "--max-turns", "1", "--disallowedTools", DISALLOWED];
    if (job.system) {
      const f = path.join(dir, "system.txt");
      writeFileSync(f, job.system, "utf8");
      args.push("--system-prompt-file", f);
    }
    const env = { ...process.env, CLAUDE_CODE_MAX_OUTPUT_TOKENS: String(job.maxTokens || 8000) };
    delete env.ANTHROPIC_API_KEY; // bắt buộc dùng gói subscription đã đăng nhập, không dùng API key
    delete env.ANTHROPIC_AUTH_TOKEN;
    const t0 = Date.now();
    let out = "", err = "", done = false;
    const p = spawnClaude(args, { cwd: dir, env, stdio: ["pipe", "pipe", "pipe"] });
    const finish = (r) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      try { rmSync(dir, { recursive: true, force: true }); } catch {}
      resolve({ ...r, durationMs: Date.now() - t0 });
    };
    const timer = setTimeout(() => { p.kill(); finish({ error: "Claude Code chạy quá lâu, đã dừng." }); }, C.jobTimeoutMs);
    p.stdout.on("data", (d) => (out += d));
    p.stderr.on("data", (d) => (err += d));
    p.on("error", (e) => finish({ error: `Không chạy được claude: ${e.message}` }));
    p.on("close", (code) => {
      let j = null;
      try { j = JSON.parse(out.trim().split(/\r?\n/).filter(Boolean).at(-1)); } catch {}
      if (!j) return finish({ error: `Claude Code thoát mã ${code}. ${(err || out).trim().slice(0, 500)}` });
      const text = typeof j.result === "string" ? j.result : "";
      if (j.is_error || j.subtype !== "success") {
        const limit = /limit|quota|rate/i.test(text) ? " (có thể đã hết lượt của gói Claude, thử lại sau)" : "";
        return finish({ error: `${text || j.subtype || "Lỗi"}${limit}`.slice(0, 1000) });
      }
      const u = j.usage || {};
      finish({
        text,
        inputTokens: (u.input_tokens || 0) + (u.cache_creation_input_tokens || 0) + (u.cache_read_input_tokens || 0),
        outputTokens: u.output_tokens || 0,
      });
    });
    p.stdin.end(job.prompt, "utf8");
  });
}

/* ---------- vòng lặp chính ---------- */
let running = 0;
let busyUntil = 0;
let backoff = 0;

async function handle(job) {
  running++;
  log(`Nhận việc ${job.id.slice(0, 8)} (${job.feature}, ${job.model})`);
  try {
    const r = await runClaude(job);
    if (r.error) log(`Việc ${job.id.slice(0, 8)} lỗi: ${r.error}`);
    else log(`Xong ${job.id.slice(0, 8)} trong ${(r.durationMs / 1000).toFixed(1)}s`);
    for (let i = 0; i < 3; i++) {
      try { await call("POST", `/api/worker/jobs/${job.id}`, r); break; } catch (e) { log("Gửi kết quả lỗi, thử lại:", e.message); await sleep(2000 * (i + 1)); }
    }
  } finally {
    running--;
    busyUntil = Date.now() + 3 * 60_000;
  }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function heartbeat() {
  try { await call("POST", "/api/worker/heartbeat", { host: HOST, version: VERSION, claude: await claudeVersion() }); } catch (e) { if (!e.cause) log("Heartbeat lỗi:", e.message); }
}

async function tick() {
  if (running >= C.concurrency) return;
  const s = await call("GET", "/api/worker/signal");
  if (!s.pending) return;
  const { jobs } = await call("POST", "/api/worker/claim", { host: HOST, max: C.concurrency - running });
  for (const j of jobs) handle(j);
}

async function main() {
  log(`AILAB Worker ${VERSION} · ${C.url} · claude: ${CLAUDE} · song song ${C.concurrency}`);
  await heartbeat();
  setInterval(heartbeat, 30 * 60_000);
  for (;;) {
    try {
      await tick();
      backoff = 0;
    } catch (e) {
      if (e.auth) { log(e.message); await sleep(5 * 60_000); continue; }
      backoff = Math.min(backoff ? backoff * 2 : 5000, 60_000);
      const code = e.cause?.code || e.cause?.errors?.[0]?.code || "";
      const why = code === "ECONNREFUSED" ? `AILAB chưa chạy ở ${C.url} (chưa mở chay-local.ps1, hoặc đang build)`
        : code === "ENOTFOUND" ? `không tìm thấy địa chỉ ${C.url}`
        : /CERT|SSL|TLS/i.test(code) ? `lỗi chứng chỉ HTTPS (${code}), có thể do proxy/antivirus của máy`
        : `${e.message}${code ? ` · ${code}` : ""}`;
      log(`Không kết nối được AILAB: ${why}. Thử lại sau ${backoff / 1000}s`);
      await sleep(backoff);
      continue;
    }
    if (ONCE && running === 0) { await sleep(500); if (running === 0) break; }
    await sleep(Date.now() < busyUntil || running ? C.pollBusyMs : C.pollIdleMs);
  }
}
main();
