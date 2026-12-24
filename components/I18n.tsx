"use client";
import { useRouter } from "next/navigation";
import { createContext, useContext, useMemo } from "react";
import { DEFAULT_LANG, LANG_COOKIE, localeOf, makeT, type Lang } from "@/lib/i18n";

const Ctx = createContext<Lang>(DEFAULT_LANG);

export function LangProvider({ lang, children }: { lang: Lang; children: React.ReactNode }) {
  return <Ctx.Provider value={lang}>{children}</Ctx.Provider>;
}

/** const { t, lang, locale } = useT(); t("Chữ tiếng Việt", { n: 3 }) */
export function useT() {
  const lang = useContext(Ctx);
  return useMemo(() => ({ t: makeT(lang), lang, locale: localeOf(lang) }), [lang]);
}

/** Nút EN / VI: lưu cookie một năm rồi tải lại dữ liệu trang. */
export function LangSwitch({ className = "" }: { className?: string }) {
  const { lang, t } = useT();
  const router = useRouter();
  const set = (l: Lang) => {
    if (l === lang) return;
    document.cookie = `${LANG_COOKIE}=${l}; path=/; max-age=31536000; samesite=lax`;
    document.documentElement.lang = l;
    router.refresh();
  };
  return (
    <div className={`lang-switch ${className}`} role="group" aria-label={t("Ngôn ngữ")}>
      {(["en", "vi"] as const).map((l) => (
        <button key={l} type="button" className={l === lang ? "on" : ""} aria-pressed={l === lang} onClick={() => set(l)}>
          {l.toUpperCase()}
        </button>
      ))}
    </div>
  );
}
