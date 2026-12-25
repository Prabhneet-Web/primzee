import type { Dictionary } from "@/app/[lang]/dictionaries";
import type { Schemas } from "@/lib/api";
import type { CATEGORY } from "@/lib/catalog";
import { t } from "@/lib/format";

/**
 * Shop filters live in the URL: /shop is Lenses, /shop/{category} any other category, then the choice in the first
 * filter row (/shop/green, /shop/glasses/round) and ?{filter}=&max=&q=&sort=&page=. The menu views (/shop/bestsellers,
 * /shop/offers) and /shop/search look through everything the shop sells, or /{category} under them.
 */
export const VIEWS = ["bestsellers", "offers", "search"] as const;
export type View = (typeof VIEWS)[number];
export type Filter = Schemas["Filter"];

/** Short names for lens filters (their links are out there already); any other filter goes by its own code. */
const SHORT: Record<string, string> = {
  color_family: "family",
  replacement_schedule: "wear",
  effect_intensity: "effect",
  suits_dark_eyes: "dark",
  lens_power: "power",
};
/** A filter's name in the address. */
export const nameOf = (f: Filter) => SHORT[f.attribute_code] ?? f.attribute_code;
const PATHS = ["color_family", "replacement_schedule"]; // lenses: a colour has its own page, and so does daily/monthly

/** A shade fits the filters when each of its own details that's filtered on is the one chosen (a lens's colour family:
 *  a collection on the Blue page can have violet shades too). Product details were matched by the API. */
export const fits = (pick: ShopState["pick"], v: { attributes: { attribute_code: string; value: string }[] }) =>
  v.attributes.every((a) => !pick[a.attribute_code] || a.value === pick[a.attribute_code]);

/** The first filter row's attribute: colour family, frame shape, lash style. */
export const leadOf = (filters: Filter[]) => filters.find((f) => f.filter_place === "lead");

/** Lenses, at /shop itself. lib/catalog.ts has it for server code; the type keeps the two the same. */
const LENSES: typeof CATEGORY = "coloured-lenses";

/** A category, with at least the filters that have pages of their own. */
export type Shelf = { category_slug: string; category_name: string; description: string; filters: Filter[] };

/** What an address under /shop shows: a menu view, a category and the choice in its first filter row.
 *  `missing` is the slug the shop isn't selling now, or doesn't know. */
export function placeOf<S extends Shelf>(shelves: S[], facet?: string, sub?: string) {
  const view = VIEWS.find((v) => v === facet);
  const named = shelves.find((c) => c.category_slug === (view ? sub : facet))?.category_slug;
  // A view looks through everything the shop sells; while that's only Lenses, with the lens filters.
  const slug = named ?? (view && shelves.length > 1 ? undefined : LENSES);
  const category = shelves.find((c) => c.category_slug === slug);
  const filters = category?.filters ?? [];
  const rest = [facet, sub].filter((part) => part && part !== view && part !== named);
  const picked =
    view || rest.length !== 1
      ? undefined
      : filters
          .filter((f) => f === leadOf(filters) || f.attribute_code === "replacement_schedule") // /shop/daily
          .flatMap((f) => f.options.map((o) => ({ ...o, code: f.attribute_code })))
          .find((o) => o.value === rest[0]);
  const state: ShopState = {
    view,
    category: view || named !== LENSES ? named : undefined,
    pick: picked ? { [picked.code]: picked.value } : {},
  };
  return { state, slug, category, picked, several: shelves.length > 1, missing: picked ? undefined : rest[0] };
}
export type Place = ReturnType<typeof placeOf>;

/** The page's name: the view, the category, or the choice in its first filter row. */
export function titleOf(d: Dictionary["shop"], { state, picked, category, several }: Place): string {
  if (state.view) return { offers: d.offersTitle, bestsellers: d.bestTitle, search: d.searchTitle }[state.view];
  if (state.category)
    return picked
      ? t(d.categoryOption, { category: category!.category_name, option: picked.value_label })
      : category!.category_name;
  if (picked?.code === "replacement_schedule") return t(d.wearColours, { wear: picked.value_label });
  if (picked) return t(d.familyShades, { family: picked.value_label });
  return several && category ? category.category_name : d.allShades;
}

/** Every /shop/{facet} landing page of Lenses: the menu views, each colour family and daily/monthly. */
export const facetPages = (filters: Filter[]) => [
  ...VIEWS.filter((v) => v !== "search"),
  ...filters.filter((a) => PATHS.includes(a.attribute_code)).flatMap((a) => a.options.map((o) => o.value)),
];
const DEFAULT_SORT: Record<View, string> = { bestsellers: "bestselling", offers: "featured", search: "featured" };

export type ShopState = {
  view?: View;
  category?: string; // the slug in the address: none for Lenses, or for a view that shows everything
  pick: Record<string, string | undefined>; // what's chosen, by attribute code
  max?: number;
  q?: string;
  sort?: string;
  page?: number; // how many pages of results are on screen ("Show more")
};

/** `lead`: the first filter row's attribute, for a category other than Lenses. */
export function shopUrl(lang: string, s: ShopState, lead = ""): string {
  // A view keeps its own path; a colour or wear chosen inside it rides along as a filter.
  const own = s.view ? undefined : (s.category ? [lead] : PATHS).find((code) => s.pick[code]);
  const path = ["shop", s.view, s.category, own && s.pick[own]].filter(Boolean).join("/");
  const query = new URLSearchParams();
  for (const [code, value] of Object.entries(s.pick))
    if (value && code !== own) query.set(SHORT[code] ?? code, value === "true" ? "1" : value);
  if (s.max) query.set("max", String(s.max));
  if (s.q) query.set("q", s.q);
  if (s.sort && s.sort !== (s.view ? DEFAULT_SORT[s.view] : "featured")) query.set("sort", s.sort);
  if (s.page && s.page > 1) query.set("page", String(s.page));
  const qs = query.toString();
  return `/${lang}/${path}${qs ? `?${qs}` : ""}`;
}

/** Another choice in the first filter row. The rest of what's in the address (a sort, a price) comes along. */
export function leadUrl(lang: string, s: ShopState, lead: Filter, value: string | undefined, query: URLSearchParams) {
  const [path, own] = shopUrl(
    lang,
    { ...s, pick: { ...s.pick, [lead.attribute_code]: value } },
    lead.attribute_code,
  ).split("?");
  const all = new URLSearchParams(query);
  all.delete("page");
  all.delete(nameOf(lead));
  new URLSearchParams(own).forEach((v, k) => all.set(k, v));
  const rest = all.toString();
  return `${path}${rest ? `?${rest}` : ""}`;
}

type Params = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) || undefined;

/** `where`: what the path itself says. Only values the category has now count, so an old link never filters by
 *  something the bar can't show. */
export function parseShop(where: ShopState, params: Params, filters: Filter[]): ShopState {
  const pick: ShopState["pick"] = {};
  for (const f of filters) {
    const raw = one(params[nameOf(f)]);
    const value = f.data_type === "boolean" && raw === "1" ? "true" : raw;
    if (f.options.some((o) => o.value === value)) pick[f.attribute_code] = value;
  }
  const max = Number(one(params.max));
  const page = Math.floor(Number(one(params.page)));
  return {
    ...where,
    pick: { ...pick, ...where.pick },
    max: Number.isFinite(max) && max > 0 ? max : undefined,
    q: one(params.q)?.slice(0, 100),
    sort: one(params.sort) ?? (where.view ? DEFAULT_SORT[where.view] : "featured"),
    page: page > 1 ? page : undefined,
  };
}

/** The list says it's working while its next products are on their way (globals.css dims it if that takes a while).
 *  Gives back how to stop. */
export function markBusy() {
  const lists = document.querySelectorAll(".shoplist .grid");
  lists.forEach((list) => list.setAttribute("aria-busy", "true"));
  return () => lists.forEach((list) => list.removeAttribute("aria-busy"));
}
