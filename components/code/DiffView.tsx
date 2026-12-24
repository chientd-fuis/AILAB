"use client";
import { diffLines } from "diff";
import { Fragment, useMemo, useState } from "react";
import { useT } from "@/components/I18n";
import { highlightLines, langForPath } from "./hl";

type Row = { kind: "add" | "del" | "ctx"; a: number | null; b: number | null; html: string };
const CONTEXT = 3;

/** Diff dạng gộp (unified), có số dòng cũ/mới, tô màu, thu gọn phần không đổi. */
export default function DiffView({ before, after, path }: { before: string; after: string; path: string }) {
  const { t } = useT();
  const [expand, setExpand] = useState<Set<number>>(new Set());
  const { rows, adds, dels } = useMemo(() => {
    const lang = langForPath(path);
    const parts = diffLines(before, after);
    const rows: Row[] = [];
    let a = 1, b = 1, adds = 0, dels = 0;
    for (const p of parts) {
      const text = p.value.replace(/\n$/, "");
      const hl = highlightLines(text, lang);
      for (const h of hl) {
        if (p.added) { rows.push({ kind: "add", a: null, b: b++, html: h }); adds++; }
        else if (p.removed) { rows.push({ kind: "del", a: a++, b: null, html: h }); dels++; }
        else rows.push({ kind: "ctx", a: a++, b: b++, html: h });
      }
    }
    return { rows, adds, dels };
  }, [before, after, path]);

  // Đánh dấu dòng cần hiện: dòng thay đổi ± CONTEXT
  const show = useMemo(() => {
    const s = new Array(rows.length).fill(false);
    rows.forEach((r, i) => {
      if (r.kind !== "ctx") for (let j = Math.max(0, i - CONTEXT); j <= Math.min(rows.length - 1, i + CONTEXT); j++) s[j] = true;
    });
    return s;
  }, [rows]);

  if (!adds && !dels) return <div className="notice">{t("Không có thay đổi nào so với bản hiện tại.")}</div>;

  const out: React.ReactNode[] = [];
  let i = 0;
  while (i < rows.length) {
    if (show[i] || expand.has(i)) {
      const r = rows[i];
      out.push(
        <tr key={i} className={r.kind === "ctx" ? "" : r.kind}>
          <td className="ln">{r.a ?? ""}</td><td className="ln">{r.b ?? ""}</td>
          <td className="sign">{r.kind === "add" ? "+" : r.kind === "del" ? "−" : " "}</td>
          <td dangerouslySetInnerHTML={{ __html: r.html || " " }} />
        </tr>
      );
      i++;
    } else {
      const start = i;
      while (i < rows.length && !show[i] && !expand.has(i)) i++;
      const n = i - start;
      out.push(
        <tr key={`g${start}`} className="gap">
          <td colSpan={4}>
            <button className="btn sm" onClick={() => setExpand((e) => { const x = new Set(e); for (let k = start; k < start + n; k++) x.add(k); return x; })}>
              {t("Hiện {n} dòng không đổi", { n })}
            </button>
          </td>
        </tr>
      );
    }
  }
  return (
    <div className="stack" style={{ gap: 8 }}>
      <div className="diffstat"><span className="a">+{adds}</span> <span className="d">−{dels}</span> <span className="muted">{t("dòng")} · {path}</span></div>
      <div className="code" role="region" aria-label={t("Thay đổi ở {path}", { path })}><table><tbody>{out.map((x, k) => <Fragment key={k}>{x}</Fragment>)}</tbody></table></div>
    </div>
  );
}
