import type { Dictionary } from "@/app/[lang]/dictionaries";

import type { Locale } from "./api";
import { money, t } from "./format";

type Words = Pick<Dictionary, "pdp" | "checkout">;

/** A delivery option as the shop knows it: app-config's list (prices as set) or a bag's quote (prices for it). */
type Option = { carrier_code: string; amount: string; free_from?: string | null; days_max?: number };

const delivered = (options: Option[]) => options.filter((o) => o.carrier_code !== "pickup");

/** What delivery costs, from the options staff set: free, free over an amount, or from a price. Null with none. */
export function deliveryLine(d: Words, lang: Locale, options: Option[], freeFrom?: string | null) {
  const home = delivered(options);
  if (!home.length) return null;
  const cheapest = Math.min(...home.map((o) => Number(o.amount)));
  if (cheapest === 0) return d.pdp.freeDelivery;
  const thresholds = home.flatMap((o) => (o.free_from ? [Number(o.free_from)] : []));
  const over = freeFrom ?? (thresholds.length ? String(Math.min(...thresholds)) : null);
  return over
    ? t(d.pdp.freeOver, { amount: money(over, lang) })
    : t(d.pdp.deliveryFrom, { amount: money(cheapest, lang) });
}

/** A same-day option is on (Admin › Delivery options). */
export const hasSameDay = (options: Option[]) => delivered(options).some((o) => o.days_max === 0);

/** What same-day costs ("QAR 35", or free), so its promise never hides the price. */
export function sameDayPrice(d: Words, lang: Locale, options: Option[]) {
  const prices = delivered(options)
    .filter((o) => o.days_max === 0)
    .map((o) => Number(o.amount));
  const cheapest = Math.min(...prices);
  return cheapest ? money(cheapest, lang) : d.checkout.free;
}

/** "card, Apple Pay or cash on delivery": the payment methods switched on, in the shopper's language. */
export function paymentList(d: Words, lang: Locale, methods: string[]) {
  const lower = (name: string) => (lang === "en" ? name.toLowerCase() : name); // mid-sentence; brands keep case
  const names: Record<string, string> = {
    card: lower(d.checkout.card),
    apple_pay: d.checkout.applePay,
    google_pay: d.checkout.googlePay,
    cash_on_delivery: lower(d.checkout.cod),
  };
  const listed = methods.flatMap((m) => (names[m] ? [names[m]] : []));
  return new Intl.ListFormat(lang, { style: "long", type: "disjunction" }).format(listed);
}
