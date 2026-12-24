"use client";
import { useEffect, useState } from "react";
import { api, errMsg, fmtTime } from "@/lib/client";
import { useT } from "@/components/I18n";

type Log = { id: number; action: string; detail: Record<string, unknown> | null; ip: string | null; createdAt: string; name: string | null };

export default function LogTab() {
  const { t, locale } = useT();
  const [logs, setLogs] = useState<Log[]>([]);
  const [err, setErr] = useState("");
  useEffect(() => { api("/api/audit").then((r) => setLogs(r.logs)).catch((e) => setErr(errMsg(e))); }, []);
  return (
    <section className="card">
      <h2>{t("Nhật ký hoạt động (100 dòng gần nhất)")}</h2>
      {err && <div className="error">{err}</div>}
      <div className="scroll-x"><table className="t">
        <thead><tr><th>{t("THỜI GIAN")}</th><th>{t("NGƯỜI")}</th><th>{t("HÀNH ĐỘNG")}</th><th>IP</th></tr></thead>
        <tbody>{logs.map((l) => (
          <tr key={l.id}><td className="mono">{fmtTime(l.createdAt, locale)}</td><td>{l.name ?? "—"}</td><td className="mono">{l.action}</td><td className="mono">{l.ip}</td></tr>
        ))}</tbody>
      </table></div>
    </section>
  );
}
