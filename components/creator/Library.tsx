"use client";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { api, errMsg, fmtTime } from "@/lib/client";
import BusinessBar, { BizTag, type Biz, useCurrentBiz } from "./BusinessBar";
import { PLATFORM_COLOR, STATUS } from "./status";
import { useT } from "@/components/I18n";

type Item = { id: string; title: string; kind: string; platform: string; status: string; campaign: string | null; businessId: string | null; updatedAt: string; requester: string | null };
const COLUMNS = ["pending", "drafting", "in_review", "changes_requested", "approved", "scheduled", "published"];

export default function Library({ owner, businesses }: { owner: boolean; businesses: Biz[] }) {
  const { t, locale } = useT();
  const [biz, setBiz] = useCurrentBiz(businesses);
  const [items, setItems] = useState<Item[]>([]);
  const [platform, setPlatform] = useState("");
  const [q, setQ] = useState("");
  const [err, setErr] = useState("");

  useEffect(() => {
    const timer = setTimeout(() => {
      const sp = new URLSearchParams();
      if (platform) sp.set("platform", platform);
      if (q.trim()) sp.set("q", q.trim());
      if (biz) sp.set("business", biz);
      api(`/api/creator/contents?${sp}`).then((r) => setItems(r.contents)).catch((e) => setErr(errMsg(e)));
    }, 200);
    return () => clearTimeout(timer);
  }, [platform, q, biz]);

  const platforms = useMemo(() => ["TikTok", "Facebook", "Instagram"], []);
  const byId = useMemo(() => new Map(businesses.map((b) => [b.id, b])), [businesses]);
  const cur = byId.get(biz);

  return (
    <>
      <header className="row between" style={{ alignItems: "flex-end" }}>
        <div className="stack" style={{ gap: 6 }}><span className="eyebrow">AI Creator{cur ? ` · ${cur.name}` : ""}</span><h1>{t("Thư viện content")}</h1>{cur?.description && <span className="muted">{cur.description}</span>}</div>
        <div className="row">
          <label htmlFor="lib-q" style={{ position: "absolute", width: 1, height: 1, overflow: "hidden", clip: "rect(0 0 0 0)" }}>{t("Tìm bài")}</label>
          <input id="lib-q" className="input" style={{ width: 240 }} placeholder={t("Tìm theo tiêu đề, chiến dịch…")} value={q} onChange={(e) => setQ(e.target.value)} />
          <Link className="btn" href="/creator/calendar">{t("Lịch đăng")}</Link>
          {owner && <Link className="btn" href="/creator/templates">{t("Mẫu")}</Link>}
          {owner && <Link className="btn" href="/creator/skills">AI Skill</Link>}
          <Link className="btn primary" href="/creator/new">{t("+ Tạo yêu cầu")}</Link>
        </div>
      </header>
      <BusinessBar list={businesses} current={biz} onChange={setBiz} owner={owner} />
      <div className="chips" role="group" aria-label={t("Lọc theo nền tảng")}>
        <button className={`chip ${!platform ? "on" : ""}`} onClick={() => setPlatform("")}>{t("Tất cả")}</button>
        {platforms.map((p) => <button key={p} className={`chip ${platform === p ? "on" : ""}`} onClick={() => setPlatform(p)}>{p}</button>)}
      </div>
      {err && <div className="error">{err}</div>}
      <div className="kanban">
        {COLUMNS.map((s) => {
          const list = items.filter((i) => i.status === s || (s === "approved" && ["scheduled", "published"].includes(i.status)));
          return (
            <section key={s} className="col" aria-label={t(STATUS[s].label)}>
              <div className="col-head" style={{ color: STATUS[s].color }}><span>{t(STATUS[s].label).toUpperCase()}</span><span>{list.length}</span></div>
              {list.length === 0 && <span className="muted" style={{ fontSize: 13, padding: "4px" }}>{t("Trống")}</span>}
              {list.map((i) => (
                <Link key={i.id} href={`/creator/${i.id}`} className="kcard">
                  <span className="plat" style={{ color: PLATFORM_COLOR[i.platform] ?? "var(--muted)" }}>{i.platform.toUpperCase()} · {i.kind === "video_script" ? t("KỊCH BẢN") : t("BÀI")}</span>
                  <span style={{ fontWeight: 500, lineHeight: 1.4 }}>{i.title}</span>
                  {!biz && businesses.length > 0 && <BizTag biz={byId.get(i.businessId ?? "")} />}
                  <span className="muted" style={{ fontSize: 12 }}>{i.requester ?? "—"}{i.campaign ? ` · ${i.campaign}` : ""} · {fmtTime(i.updatedAt, locale)}</span>
                </Link>
              ))}
            </section>
          );
        })}
      </div>
    </>
  );
}
