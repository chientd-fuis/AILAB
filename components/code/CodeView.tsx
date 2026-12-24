"use client";
import { useMemo } from "react";
import { useT } from "@/components/I18n";
import { highlightLines, langForPath } from "./hl";

export default function CodeView({ code, path }: { code: string; path: string }) {
  const { t } = useT();
  const lines = useMemo(() => highlightLines(code.replace(/\n$/, ""), langForPath(path)), [code, path]);
  return (
    <div className="code" role="region" aria-label={t("Nội dung {path}", { path })}>
      <table><tbody>
        {lines.map((l, i) => (
          <tr key={i}><td className="ln">{i + 1}</td><td dangerouslySetInnerHTML={{ __html: l || " " }} /></tr>
        ))}
      </tbody></table>
    </div>
  );
}
