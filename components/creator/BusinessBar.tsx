"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useT } from "@/components/I18n";

export type Biz = { id: string; slug: string; name: string; description: string; color: string; isDefault: boolean };

/** Business đang chọn, nhớ trên máy này (theo `key`). "" = tất cả / chung. Chưa chọn lần nào thì lấy business mặc định. */
export function useCurrentBiz(list: Biz[], key = "ailab:biz"): [string, (id: string) => void] {
  const fallback = list.find((b) => b.isDefault)?.id ?? "";
  const [cur, setCur] = useState(fallback);
  useEffect(() => {
    try {
      const saved = localStorage.getItem(key);
      if (saved !== null && (saved === "" || saved === "none" || list.some((b) => b.id === saved))) setCur(saved);
      else setCur(fallback); // danh sách có thể tải sau (khung chat nhỏ): lúc đó mới biết business mặc định
    } catch { setCur(fallback); }
  }, [list, key, fallback]);
  const set = (id: string) => {
    setCur(id);
    try { localStorage.setItem(key, id); } catch {}
  };
  return [cur, set];
}

/** Dải chọn business ở đầu AI Creator: mỗi business là một không gian riêng. */
export default function BusinessBar({ list, current, onChange, owner }: { list: Biz[]; current: string; onChange: (id: string) => void; owner: boolean }) {
  const { t } = useT();
  if (!list.length) {
    return owner ? (
      <div className="card row between" style={{ padding: "12px 16px" }}>
        <span className="muted">{t("Chưa có business nào. Tạo business để mỗi thương hiệu có không gian và giọng AI riêng.")}</span>
        <Link className="btn sm primary" href="/creator/businesses">{t("Tạo business")}</Link>
      </div>
    ) : null;
  }
  return (
    <nav className="biz-bar" aria-label={t("Chọn business")}>
      {list.map((b) => (
        <button key={b.id} className={`biz ${current === b.id ? "on" : ""}`} style={{ "--biz": b.color } as React.CSSProperties} aria-pressed={current === b.id} onClick={() => onChange(b.id)} title={b.description || b.name}>
          <i aria-hidden="true" />{b.name}{b.isDefault && <span className="sub">{t("chính")}</span>}
        </button>
      ))}
      <button className={`biz ${current === "" ? "on" : ""}`} aria-pressed={current === ""} onClick={() => onChange("")}>{t("Tất cả")}</button>
      {owner && <Link className="biz add" href="/creator/businesses">{t("+ Business / quản lý")}</Link>}
    </nav>
  );
}

/** Nhãn nhỏ tên business trên thẻ bài. */
export function BizTag({ biz }: { biz: Biz | null | undefined }) {
  const { t } = useT();
  if (!biz) return <span className="biz-tag" style={{ "--biz": "#9db3d6" } as React.CSSProperties}>{t("Chung")}</span>;
  return <span className="biz-tag" style={{ "--biz": biz.color } as React.CSSProperties}>{biz.name}</span>;
}
