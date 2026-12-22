#!/usr/bin/env node
// Giả lập lệnh `claude -p --output-format json` để kiểm thử AILAB Worker mà không cần Claude Code thật.
import { existsSync, readFileSync } from "node:fs";
const args = process.argv.slice(2);
if (args[0] === "--version") { console.log("9.9.9 (Claude Code giả lập)"); process.exit(0); }
const val = (f) => (args.includes(f) ? args[args.indexOf(f) + 1] : null);
let prompt = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (d) => (prompt += d));
process.stdin.on("end", async () => {
  const problems = [];
  if (!args.includes("-p")) problems.push("thiếu -p");
  if (val("--output-format") !== "json") problems.push("thiếu --output-format json");
  if (val("--max-turns") !== "1") problems.push("thiếu --max-turns 1");
  if (!val("--disallowedTools")?.includes("Bash")) problems.push("chưa chặn tool");
  if (process.env.ANTHROPIC_API_KEY) problems.push("còn ANTHROPIC_API_KEY trong env");
  const sysFile = val("--system-prompt-file");
  const system = sysFile && existsSync(sysFile) ? readFileSync(sysFile, "utf8") : "";
  if (problems.length) return out({ type: "result", subtype: "success", is_error: true, result: "KIỂM TRA THẤT BẠI: " + problems.join(", ") });
  if (prompt.includes("FAIL_LIMIT")) return out({ type: "result", subtype: "success", is_error: true, result: "Claude AI usage limit reached|1766300000" });
  if (prompt.includes("SLOW")) await new Promise((r) => setTimeout(r, 4000));
  let result = `OK từ máy tại nhà | model=${val("--model")} | maxTok=${process.env.CLAUDE_CODE_MAX_OUTPUT_TOKENS} | sys=${system.length} | ${prompt.slice(0, 80).replace(/\n/g, " ")}`;
  if (system.includes("AILAB_CODE_EDIT")) {
    const m = prompt.match(/<current_file[^>]*>\n?([\s\S]*?)\n?<\/current_file>/);
    result = `<summary>Sửa bởi máy tại nhà.</summary>\n<ailab_file>\n${m ? m[1] : ""}\n// máy tại nhà\n</ailab_file>`;
  }
  out({ type: "result", subtype: "success", is_error: false, result, usage: { input_tokens: 100, cache_read_input_tokens: 20, output_tokens: 42 }, total_cost_usd: 0.01 });
});
function out(o) { process.stdout.write(JSON.stringify(o) + "\n"); }
