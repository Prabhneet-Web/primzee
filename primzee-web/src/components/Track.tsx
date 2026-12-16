"use client";

import { useEffect } from "react";

import { client } from "@/lib/client";

import { CONSENT_KEY } from "./CookieBanner";

type ShopEvent =
  "visit" | "product_view" | "checkout" | "tryon_open" | "search_empty" | "power_sold_out" | "category_off";
type Arrival = { utm_source: string; utm_medium: string; utm_campaign: string };

export const LANDING_KEY = "primzee-landing";
const KEEP_MS = 30 * 864e5; // with analytics allowed, the first link or site that brought them counts for 30 days
let landing: Arrival | null = null; // this page's arrival, in memory until the shopper allows analytics

/** The arrival kept in this browser, if it's under 30 days old. */
function kept(): Arrival | null {
  try {
    const saved = JSON.parse(localStorage.getItem(LANDING_KEY) ?? "null") as (Arrival & { at: number }) | null;
    return saved && Date.now() - saved.at < KEEP_MS ? saved : null;
  } catch {
    return null;
  }
}

/** One more of `event` today, for Admin › Analytics › Marketing. Anonymous: nothing about the shopper is sent. */
export function count(event: ShopEvent, productSlug?: string, categorySlug?: string) {
  client
    .POST("/api/v1/store/events", { body: { event, product_slug: productSlug, category_slug: categorySlug } })
    .catch(() => {}); // a count that doesn't arrive is fine
}

function analyticsAllowed(): boolean {
  try {
    return JSON.parse(localStorage.getItem(CONSENT_KEY) ?? "{}").analytics === true;
  } catch {
    return false;
  }
}

/** Keeps this page's arrival once analytics are allowed (also when that happens after landing, from the cookie
 *  banner), so a reload or a return visit within 30 days still credits the link or site that brought them. */
/** Counts `event` once when it shows (a server page's "found nothing" state, say). */
export function CountOnce({ event, product, category }: { event: ShopEvent; product?: string; category?: string }) {
  useEffect(() => count(event, product, category), [event, product, category]);
  return null;
}

export function keepArrival() {
  if (!landing || !analyticsAllowed() || kept()) return;
  try {
    localStorage.setItem(LANDING_KEY, JSON.stringify({ ...landing, at: Date.now() }));
  } catch {
    /* storage blocked: memory still has it for this page */
  }
}

/** Where this shopper came from, sent with their order, only if they allowed analytics cookies (PDPPL). */
export function arrival(): Arrival {
  const none = { utm_source: "", utm_medium: "", utm_campaign: "" };
  if (!analyticsAllowed()) return none;
  const { utm_source = "", utm_medium = "", utm_campaign = "" } = kept() ?? landing ?? none; // the first one
  return { utm_source, utm_medium, utm_campaign };
}

/**
 * Counts a visit when someone arrives from outside (another site, a link, typed in), not on a reload, Back, or the
 * payment page sending them back to their order, and notes the campaign link or site that sent them (the first one
 * in 30 days wins). Renders nothing.
 */
export function Visit() {
  useEffect(() => {
    const nav = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined;
    const host = (h: string) => h.replace(/^www\./, "");
    let from = "";
    try {
      from = document.referrer ? host(new URL(document.referrer).hostname) : "";
    } catch {
      /* an unreadable referrer counts as typed in */
    }
    if (nav?.type === "reload" || nav?.type === "back_forward" || from === host(location.hostname)) return;
    if (/\/order\/|\/gift-cards\/thanks/.test(location.pathname)) return; // back from the payment page
    count("visit");
    const q = new URLSearchParams(location.search);
    const clip = (v: string | null) => (v ?? "").trim().slice(0, 80);
    landing ??= {
      utm_source: clip(q.get("utm_source")) || from || "(direct)",
      utm_medium: clip(q.get("utm_medium")) || (q.get("utm_source") ? "" : from ? "referral" : "(none)"),
      utm_campaign: clip(q.get("utm_campaign")),
    };
    keepArrival();
  }, []);
  return null;
}
