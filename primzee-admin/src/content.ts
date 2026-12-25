// The website's built-in copy: the defaults staff edit on top of. ponytail: read from the web project in this
// monorepo; publish it as a package if the apps ever move to separate repositories.
import ar from "../../primzee-web/src/app/[lang]/dictionaries/ar.json";
import en from "../../primzee-web/src/app/[lang]/dictionaries/en.json";
import { t } from "./i18n";

export type TextEntry = { key: string; section: string; en: string; ar: string };

/** Where each group of text appears, in staff words. */
export const SECTIONS: Record<string, string> = {
  meta: t("Search engines and browser tab"),
  common: t("Shared words"),
  nav: t("Header and menus"),
  footer: t("Footer"),
  home: t("Home page"),
  card: t("Product cards"),
  shop: t("Shop and filters"),
  pdp: t("Product page"),
  compare: t("Compare"),
  about: t("About page"),
  toast: t("Little pop-up messages"),
  notFound: t("Page not found"),
  error: t("Error page"),
  bag: t("Bag"),
  checkout: t("Checkout"),
  order: t("Order confirmation and tracking"),
  account: t("Account and sign-in"),
  track: t("Track an order"),
  wishlist: t("Wishlist"),
  notSold: t("A category that's off"),
  cookies: t("Cookie banner"),
  info: t("Contact page and page notices"),
  media: t("Images"),
};

type Tree = { [key: string]: string | Tree };

function flatten(tree: Tree, prefix = ""): [string, string][] {
  return Object.entries(tree).flatMap(([k, v]) =>
    typeof v === "string" ? [[`${prefix}${k}`, v] as [string, string]] : flatten(v, `${prefix}${k}.`),
  );
}

const english = new Map(flatten(en as Tree));
const arabic = new Map(flatten(ar as Tree));

/** Every website string, in the order the website lists them. Arabic counts in more forms than English
 *  ("common.styles.few"): those are only in its file, and come last. */
export const ENTRIES: TextEntry[] = [...new Set([...english.keys(), ...arabic.keys()])].map((key) => ({
  key,
  section: key.split(".")[0],
  en: english.get(key) ?? "",
  ar: arabic.get(key) ?? "",
}));

export const isImage = (key: string) => key.startsWith("media.");

/** {name}-style placeholders the website fills in: an edit must keep every one, or the page misses that part.
 *  {things} (the categories that are on) may go, so staff can write a fixed line of their own. */
export const placeholders = (text: string) => new Set(text.match(/\{\w+\}/g) ?? []);

export function textProblem(original: string, edit: string): string {
  if (!edit) return "";
  const missing = [...placeholders(original)].filter((p) => p !== "{things}" && !edit.includes(p));
  if (missing.length) return t("Keep {value}: the website fills it in.", { value: missing.join(", ") });
  if (/<(?!\/?(em|b)>)[^>]*>/.test(edit)) return t("Only <em>…</em> (accent style) and <b>…</b> (bold) are allowed.");
  return "";
}
