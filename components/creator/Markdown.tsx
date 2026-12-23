"use client";
import { Fragment } from "react";

/** Hiển thị Markdown tối giản (tiêu đề, bảng, danh sách, in đậm) – không dùng HTML thô. */
function inline(text: string, key: string) {
  const parts = text.split(/(`[^`]+`|\*\*[^*]+\*\*)/g);
  return parts.map((p, i) =>
    p.length > 2 && p.startsWith("`") && p.endsWith("`") ? <code key={`${key}-${i}`} className="md-code">{p.slice(1, -1)}</code> :
    p.startsWith("**") && p.endsWith("**") ? <b key={`${key}-${i}`} style={{ color: "var(--accent-2)" }}>{p.slice(2, -2)}</b> : <Fragment key={`${key}-${i}`}>{p}</Fragment>
  );
}

export default function Markdown({ text }: { text: string }) {
  const lines = text.replace(/\r/g, "").split("\n");
  const out: React.ReactNode[] = [];
  let i = 0;
  while (i < lines.length) {
    const l = lines[i];
    if (/^\s*```/.test(l)) {
      const buf: string[] = [];
      i++;
      while (i < lines.length && !/^\s*```\s*$/.test(lines[i])) buf.push(lines[i++]);
      i++;
      out.push(<pre key={`k${i}`} className="logbox" style={{ margin: "6px 0" }}>{buf.join("\n")}</pre>);
      continue;
    }
    if (/^\s*\|.*\|\s*$/.test(l)) {
      const rows: string[][] = [];
      while (i < lines.length && /^\s*\|.*\|\s*$/.test(lines[i])) {
        const cells = lines[i].trim().slice(1, -1).split("|").map((c) => c.trim());
        if (!cells.every((c) => /^:?-{2,}:?$/.test(c))) rows.push(cells);
        i++;
      }
      const [head, ...body] = rows;
      out.push(
        <div key={`t${i}`} className="scroll-x">
          <table className="t md-table">
            <thead><tr>{head.map((c, j) => <th key={j}>{inline(c, `h${i}${j}`)}</th>)}</tr></thead>
            <tbody>{body.map((r, k) => <tr key={k}>{r.map((c, j) => <td key={j}>{inline(c, `c${i}${k}${j}`)}</td>)}</tr>)}</tbody>
          </table>
        </div>
      );
      continue;
    }
    const h = l.match(/^(#{1,4})\s+(.*)$/);
    if (h) {
      out.push(<div key={i} className="md-h" style={{ fontSize: h[1].length <= 2 ? 15 : 14 }}>{inline(h[2], `h${i}`)}</div>);
      i++;
      continue;
    }
    if (/^\s*[-*]\s+/.test(l)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*[-*]\s+/.test(lines[i])) items.push(lines[i++].replace(/^\s*[-*]\s+/, ""));
      out.push(<ul key={`u${i}`} style={{ margin: "4px 0", paddingLeft: 20 }}>{items.map((t, j) => <li key={j}>{inline(t, `l${i}${j}`)}</li>)}</ul>);
      continue;
    }
    if (l.trim()) out.push(<p key={i} style={{ margin: "4px 0" }}>{inline(l, `p${i}`)}</p>);
    i++;
  }
  return <div className="md">{out}</div>;
}
