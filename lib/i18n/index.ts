// Đa ngôn ngữ: chữ tiếng Việt trong code là khoá, lib/i18n/en/* là bản tiếng Anh.
// Mặc định tiếng Anh; người dùng đổi bằng nút EN/VI (cookie ailab_lang).
import { EN } from "./en";

export type Lang = "en" | "vi";
export type Vars = Record<string, string | number | null | undefined>;
export const DEFAULT_LANG: Lang = "en";
export const LANG_COOKIE = "ailab_lang";
export const asLang = (v?: string | null): Lang => (v === "vi" ? "vi" : v === "en" ? "en" : DEFAULT_LANG);
export const localeOf = (l: Lang) => (l === "vi" ? "vi-VN" : "en-US");

/** Dịch một chuỗi tiếng Việt. `{tên}` trong chuỗi được thay bằng vars (giá trị chữ cũng được dịch nếu có trong từ điển). */
export function translate(lang: Lang, vi: string, vars?: Vars): string {
  let s = lang === "en" ? (EN[vi] ?? vi) : vi;
  if (vars) {
    s = s.replace(/\{(\w+)\}/g, (m, k: string) => {
      const v = vars[k];
      if (v === undefined || v === null) return m;
      return typeof v === "string" && lang === "en" ? (EN[v] ?? v) : String(v);
    });
  }
  return s;
}

export type T = (vi: string, vars?: Vars) => string;
export const makeT = (lang: Lang): T => (vi, vars) => translate(lang, vi, vars);

/** Đọc ngôn ngữ từ header Cookie của request (API route). */
export function langFromCookieHeader(cookie: string | null | undefined): Lang {
  const m = (cookie || "").match(new RegExp(`(?:^|;\\s*)${LANG_COOKIE}=(\\w+)`));
  return asLang(m?.[1]);
}
