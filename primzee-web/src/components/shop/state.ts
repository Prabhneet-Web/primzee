import type { Schemas } from "@/lib/api";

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
const PATHS = ["color_family", "replacement_schedule"]; // lenses: a colour has its own page, and so does daily/monthly

/** A shade fits the filters when each of its own details that's filtered on is the one chosen (a lens's colour family:
 *  a collection on the Blue page can have violet shades too). Product details were matched by the API. */
export const fits = (pick: ShopState["pick"], v: { attributes: { attribute_code: string; value: string }[] }) =>
  v.attributes.every((a) => !pick[a.attribute_code] || a.value === pick[a.attribute_code]);

/** The first filter row's attribute: colour family, frame shape, lash style. */
export const leadOf = (filters: Filter[]) => filters.find((f) => f.filter_place === "lead");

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

type Params = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) || undefined;

/** `where`: what the path itself says. Only values the category has now count, so an old link never filters by
 *  something the bar can't show. */
export function parseShop(where: ShopState, params: Params, filters: Filter[]): ShopState {
  const pick: ShopState["pick"] = {};
  for (const f of filters) {
    const raw = one(params[SHORT[f.attribute_code] ?? f.attribute_code]);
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
