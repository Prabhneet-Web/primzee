import { notFound } from "next/navigation";
import { lang } from "next/root-params";

import type { Locale } from "@/lib/api";
import { getSiteText } from "@/lib/catalog";

import type en from "./dictionaries/en.json";

export type Dictionary = typeof en;

const dictionaries: Record<Locale, () => Promise<Dictionary>> = {
  en: () => import("./dictionaries/en.json").then((m) => m.default),
  ar: () => import("./dictionaries/ar.json").then((m) => m.default), // typed as Dictionary: missing keys fail the build
};

export const LOCALES: Locale[] = ["en", "ar"];
export const hasLocale = (value: string): value is Locale => value in dictionaries;

export async function getLocale(): Promise<Locale> {
  const value = await lang();
  if (!hasLocale(value)) notFound();
  return value;
}

/** The built-in copy with staff edits from PRIMZEE Admin applied on top (both languages). */
export async function getDictionary(): Promise<Dictionary> {
  const locale = await getLocale();
  const [base, edits] = await Promise.all([dictionaries[locale](), getSiteText(locale)]);
  return withEdits(base, edits);
}

/** Applies "home.heroTitle" -> "…" edits. Only existing text keys change, so an edit can't break the page's shape. */
export function withEdits<T extends object>(base: T, edits: Record<string, string>): T {
  const copy = structuredClone(base);
  for (const [key, value] of Object.entries(edits)) {
    const path = key.split(".");
    const parent = path.slice(0, -1).reduce<unknown>((node, part) => (node as Record<string, unknown>)?.[part], copy);
    const leaf = path.at(-1) as string;
    if (parent && typeof (parent as Record<string, unknown>)[leaf] === "string")
      (parent as Record<string, unknown>)[leaf] = value;
  }
  return copy;
}
