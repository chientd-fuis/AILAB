"use client";
import { useMemo } from "react";
import { highlightLines, langForPath } from "./hl";

export default function CodeView({ code, path }: { code: string; path: string }) {
  const lines = useMemo(() => highlightLines(code.replace(/\n$/, ""), langForPath(path)), [code, path]);
  return (
    <div className="code" role="region" aria-label={`Nội dung ${path}`}>
      <table><tbody>
        {lines.map((l, i) => (
          <tr key={i}><td className="ln">{i + 1}</td><td dangerouslySetInnerHTML={{ __html: l || " " }} /></tr>
        ))}
      </tbody></table>
    </div>
  );
}
