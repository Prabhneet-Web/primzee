import type { Locale } from "./api";

/** "Only {n} left" + {n: 2} -> "Only 2 left". Dictionaries are trusted; values are inserted as text. */
export const t = (template: string, vars: Record<string, string | number> = {}) =>
  template.replace(/\{(\w+)\}/g, (_, key: string) => String(vars[key] ?? `{${key}}`));

/** "45 styles": the words for a number, in the form it takes. Arabic has its own for 1, 2, 3 to 10 and 11 to 99. */
export const plural = (
  forms: { other: string } & Partial<Record<Intl.LDMLPluralRule, string>>,
  n: number,
  lang: Locale,
) => t(forms[new Intl.PluralRules(lang).select(n)] ?? forms.other, { n });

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

/** "−QAR 20", "+1,250": what is taken off or put in. In Arabic the sign and its number are kept left to right, or the
 * sign lands behind the number. */
export const signed = (sign: "+" | "−", figure: string, lang: Locale) =>
  lang === "ar" ? figure.replace(/[\p{Nd},.٬٫]*\p{Nd}/u, (n) => `\u2066${sign}${n}\u2069`) : sign + figure;

/**
 * "-2" -> "−2.00", "0" -> "0.00", "1.5" -> "+1.50" (dioptres, as printed on lens boxes). Wrapped in a
 * left-to-right isolate so Arabic text doesn't reorder it into "2.00−" (works inside <option> too).
 */
export function power(value: string): string {
  const n = Number(value);
  const fixed = Math.abs(n).toFixed(2);
  return `\u2066${n < 0 ? `−${fixed}` : n > 0 ? `+${fixed}` : fixed}\u2069`;
}

/** What a bag or order line's item is, short: "−2.00", "52-18-145", "C · 12 mm" (left to right in Arabic too, as
 * power() above); a lens without power says so. */
export const itemLabel = (line: { item_label: string }, lensPower?: string, noPower = "") =>
  lensPower === "0" ? noPower : `\u2066${line.item_label}\u2069`;

/** "10 mm, 12 mm": each value isolated, so a list of Latin measurements keeps its order inside Arabic; a number and its
 * unit stay on one line. */
export const listOf = (lang: Locale, values: string[]) =>
  values.map((v) => `\u2068${v.replace(/(\d) /g, "$1\u00a0")}\u2069`).join(lang === "ar" ? "، " : ", ");

/** Arabic-Indic and Persian digits (an Arabic keyboard) as 0-9, as the API reads them. */
export const latinDigits = (raw: string) =>
  raw.replace(/[\u0660-\u0669\u06F0-\u06F9]/g, (c) => String(c.charCodeAt(0) & 0xf));

/** A WhatsApp chat with the store, the message ready to send; "" when Settings has no number (the link hides). */
export const whatsappLink = (number: string, text: string) => {
  const digits = number.replace(/\D/g, "");
  return digits ? `https://wa.me/${digits}?text=${encodeURIComponent(text)}` : "";
};

/** The payment methods staff switched on that this browser can use: Apple Pay only where Safari offers it, no
 * Google Pay on an iPhone or iPad. A wallet the device can't use would end on the payment page with nothing to pay
 * with. Run in the browser (before then, every method). */
export function onThisDevice<T extends string>(methods: T[]): T[] {
  if (typeof window === "undefined") return methods;
  const apple = "ApplePaySession" in window;
  const ios =
    /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && /Mac/.test(navigator.userAgent));
  return methods.filter((m) => (m === "apple_pay" ? apple : m === "google_pay" ? !ios : true));
}
