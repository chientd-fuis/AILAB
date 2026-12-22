"use client";
import hljs from "highlight.js/lib/common";

const EXT: Record<string, string> = {
  ts: "typescript", tsx: "typescript", js: "javascript", jsx: "javascript", mjs: "javascript", cjs: "javascript",
  py: "python", go: "go", rs: "rust", java: "java", kt: "kotlin", rb: "ruby", php: "php", cs: "csharp", swift: "swift",
  css: "css", scss: "scss", less: "less", html: "xml", xml: "xml", vue: "xml", svg: "xml", json: "json", yml: "yaml", yaml: "yaml",
  md: "markdown", sql: "sql", sh: "bash", bash: "bash", toml: "ini", ini: "ini", c: "c", h: "c", cpp: "cpp", dockerfile: "dockerfile",
};
export const langForPath = (p: string) => {
  const base = p.split("/").pop()!.toLowerCase();
  if (base === "dockerfile") return "dockerfile";
  return EXT[base.split(".").pop() ?? ""] ?? null;
};

/** Tô màu từng dòng. hljs tự escape HTML, nên an toàn để chèn. */
export function highlightLines(code: string, lang: string | null): string[] {
  let html: string;
  try {
    html = lang && hljs.getLanguage(lang) ? hljs.highlight(code, { language: lang, ignoreIllegals: true }).value : esc(code);
  } catch {
    html = esc(code);
  }
  // Cắt theo dòng nhưng giữ thẻ span mở xuyên dòng.
  const out: string[] = [];
  let open: string[] = [];
  for (const line of html.split("\n")) {
    const prefix = open.join("");
    const tags = line.match(/<span[^>]*>|<\/span>/g) ?? [];
    for (const t of tags) t.startsWith("</") ? open.pop() : open.push(t);
    out.push(prefix + line + "</span>".repeat(open.length));
  }
  return out;
}
export const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
