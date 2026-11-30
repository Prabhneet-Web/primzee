/** Admin language: English or Arabic. Switching reloads the page, so every label (even module constants) follows. */
export type Lang = "en" | "ar";
const KEY = "primzee-admin-lang";

export const lang: Lang = (() => {
  try {
    return localStorage.getItem(KEY) === "ar" ? "ar" : "en";
  } catch {
    return "en";
  }
})();

export function setLang(next: Lang) {
  try {
    localStorage.setItem(KEY, next);
  } catch {
    // Private mode: the switch lasts until the reload, which is all we can do.
  }
  location.reload();
}

// Only Arabic sessions download the Arabic text.
const AR: Record<string, string> = lang === "ar" ? (await import("./ar")).AR : {};

/** Latin digits in Arabic too: order numbers and phone numbers must read the same as on labels and receipts. */
export const locale = lang === "ar" ? "ar-QA-u-nu-latn" : "en-GB";

/**
 * `t("Orders")`, `t("Order {number}", { number })`. The English text is the key; a missing Arabic
 * entry falls back to English (`npm run i18n:check` lists them).
 */
export function t(text: string, vars?: Record<string, string | number>): string {
  const s = lang === "ar" ? (AR[text] ?? text) : text;
  return vars ? s.replace(/\{(\w+)\}/g, (_, k: string) => String(vars[k] ?? "")) : s;
}

document.documentElement.lang = lang;
document.documentElement.dir = lang === "ar" ? "rtl" : "ltr";
if (lang === "ar") {
  // IBM Plex Sans Arabic: every weight the admin uses (400–700), drawn for screens; English users never download it.
  const font = document.createElement("link");
  font.rel = "stylesheet";
  font.href = "https://fonts.googleapis.com/css2?family=IBM+Plex+Sans+Arabic:wght@400;500;600;700&display=swap";
  document.head.append(font);
}
