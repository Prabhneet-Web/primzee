import type { Locale } from "@/lib/api";
import type { components } from "@/lib/api-schema";

export type MenuLink = components["schemas"]["MenuLink"];

/**
 * Menu links staff edit in PRIMZEE Admin › Settings › Website: the Arabic name when there is one, and site paths
 * in the shopper's language ("/about" → "/ar/about", "/#studio" → "/ar#studio"). https:// links stay as they are.
 */
export const siteLinks = (lang: Locale, links: MenuLink[]) =>
  links.map((l) => ({
    label: (lang === "ar" && l.ar) || l.en,
    href: l.href.startsWith("/") ? `/${lang}${l.href.replace(/^\/(?=#|\?|$)/, "")}` : l.href,
  }));
