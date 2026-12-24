import "server-only";
import { cookies } from "next/headers";
import { asLang, LANG_COOKIE, localeOf, makeT, type Lang } from "./index";

/** Ngôn ngữ của người đang xem (server component, route). */
export async function getLang(): Promise<Lang> {
  return asLang((await cookies()).get(LANG_COOKIE)?.value);
}

/** const { t, lang, locale } = await getT(); t("Chữ tiếng Việt") */
export async function getT() {
  const lang = await getLang();
  return { t: makeT(lang), lang, locale: localeOf(lang) };
}
