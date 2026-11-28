import type { Locale } from "./api";

export const SITE = process.env.NEXT_PUBLIC_SITE_URL ?? "https://primzee.com";

/** A page's own address (canonical) and the same page in the other language (hreflang). `path` follows the language. */
export function alternates(lang: Locale, path = "") {
  return {
    canonical: `/${lang}${path}`,
    languages: { en: `/en${path}`, ar: `/ar${path}`, "x-default": `/en${path}` },
  };
}
