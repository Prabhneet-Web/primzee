import type { Locale } from "./api";

/** "Only {n} left" + {n: 2} -> "Only 2 left". Dictionaries are trusted; values are inserted as text. */
export const t = (template: string, vars: Record<string, string | number> = {}) =>
  template.replace(/\{(\w+)\}/g, (_, key: string) => String(vars[key] ?? `{${key}}`));

const moneyFormats = {
  en: new Intl.NumberFormat("en-QA", { style: "currency", currency: "QAR", maximumFractionDigits: 2 }),
  // Gulf retail uses Latin digits for prices; Arabic-Indic digits read as unusual there.
  ar: new Intl.NumberFormat("ar-QA-u-nu-latn", { style: "currency", currency: "QAR", maximumFractionDigits: 2 }),
};

/** "129.000" -> "QAR 129" (en) or "129 ر.ق." (ar). Amounts arrive as strings from the API (no float drift). */
export function money(amount: string | number | null | undefined, lang: Locale): string {
  if (amount === null || amount === undefined || amount === "") return "";
  const value = Number(amount);
  return moneyFormats[lang].format(value).replace(/\.00(?=\D*$)/, "");
}

/**
 * "-2" -> "−2.00", "0" -> "0.00", "1.5" -> "+1.50" (dioptres, as printed on lens boxes). Wrapped in a
 * left-to-right isolate so Arabic text doesn't reorder it into "2.00−" (works inside <option> too).
 */
export function power(value: string): string {
  const n = Number(value);
  const fixed = Math.abs(n).toFixed(2);
  return `\u2066${n < 0 ? `−${fixed}` : n > 0 ? `+${fixed}` : fixed}\u2069`;
}
