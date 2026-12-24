/** Khung xương hiện ngay khi bấm menu, trong lúc server đang chuẩn bị trang (dùng trong loading.tsx). */
import { getT } from "@/lib/i18n/server";

function Bar({ w = "100%", h = 14 }: { w?: number | string; h?: number }) {
  return <span className="sk" style={{ width: w, height: h }} />;
}

function Head({ eyebrow, title }: { eyebrow: string; title: string }) {
  return (
    <header className="stack" style={{ gap: 6 }}>
      <span className="eyebrow">{eyebrow}</span>
      <h1>{title}</h1>
    </header>
  );
}

function Cards({ n, lines = 3 }: { n: number; lines?: number }) {
  return (
    <div className="grid">
      {Array.from({ length: n }, (_, i) => (
        <section key={i} className="card" aria-hidden="true">
          <Bar w="40%" h={12} />
          <Bar w="70%" h={22} />
          {Array.from({ length: lines }, (_, j) => <Bar key={j} w={`${90 - j * 15}%`} />)}
        </section>
      ))}
    </div>
  );
}

export type SkeletonKind = "overview" | "list" | "detail" | "chat" | "settings";

export default async function Skeleton({ kind, eyebrow, title }: { kind: SkeletonKind; eyebrow: string; title: string }) {
  const { t } = await getT();
  return (
    <div className="stack sk-page" role="status" aria-live="polite" aria-busy="true">
      <span className="sr-only">{t("Đang tải {title}…", { title })}</span>
      <Head eyebrow={t(eyebrow)} title={t(title)} />
      {kind === "overview" && <><Cards n={3} lines={1} /><Cards n={2} lines={4} /></>}
      {kind === "list" && <Cards n={6} />}
      {kind === "settings" && (
        <>
          <div className="row" aria-hidden="true">{[90, 110, 80, 100, 70].map((w, i) => <Bar key={i} w={w} h={34} />)}</div>
          <Cards n={2} lines={5} />
        </>
      )}
      {kind === "detail" && (
        <div className="split main-first" aria-hidden="true">
          <aside className="side stack" style={{ gap: 16 }}><Cards n={2} lines={3} /></aside>
          <section className="main card"><Bar w="30%" h={20} />{Array.from({ length: 9 }, (_, i) => <Bar key={i} w={`${95 - (i % 3) * 12}%`} />)}</section>
        </div>
      )}
      {kind === "chat" && (
        <div className="split" aria-hidden="true">
          <aside className="side card">{Array.from({ length: 6 }, (_, i) => <Bar key={i} h={32} />)}</aside>
          <section className="main card" style={{ minHeight: 360 }}><Bar w="60%" h={40} /><Bar w="45%" h={40} /><Bar w="70%" h={40} /></section>
        </div>
      )}
    </div>
  );
}
