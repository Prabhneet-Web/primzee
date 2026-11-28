/** Shop filters live in the URL: /shop/{family|daily|monthly|bestsellers|offers}?wear=&effect=&dark=1&power=&max=&q=&sort= */
export const VIEWS = ["bestsellers", "offers"] as const; // menu destinations: most sold first; only what's on sale
export type View = (typeof VIEWS)[number];

type Filters = { attributes: { attribute_code: string; options: { value: string }[] }[] };
/** Every /shop/{facet} landing page: the menu views, each colour family and daily/monthly. */
export const facetPages = (filters: Filters) => [
  ...VIEWS,
  ...filters.attributes
    .filter((a) => a.attribute_code === "color_family" || a.attribute_code === "replacement_schedule")
    .flatMap((a) => a.options.map((o) => o.value)),
];
const DEFAULT_SORT: Record<View, string> = { bestsellers: "bestselling", offers: "featured" };

export type ShopState = {
  view?: View;
  family?: string;
  wear?: string;
  effect?: string;
  dark?: boolean;
  power?: string;
  max?: number;
  q?: string;
  sort?: string;
};

export function shopUrl(lang: string, s: ShopState): string {
  // A view keeps its own path; a colour or wear chosen inside it rides along as a filter.
  const path = s.view ? `/shop/${s.view}` : s.family ? `/shop/${s.family}` : s.wear ? `/shop/${s.wear}` : "/shop";
  const query = new URLSearchParams();
  if (s.view && s.family) query.set("family", s.family);
  if ((s.view || s.family) && s.wear) query.set("wear", s.wear);
  if (s.effect) query.set("effect", s.effect);
  if (s.dark) query.set("dark", "1");
  if (s.power) query.set("power", s.power);
  if (s.max) query.set("max", String(s.max));
  if (s.q) query.set("q", s.q);
  if (s.sort && s.sort !== (s.view ? DEFAULT_SORT[s.view] : "featured")) query.set("sort", s.sort);
  const qs = query.toString();
  return `/${lang}${path}${qs ? `?${qs}` : ""}`;
}

type Params = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) || undefined;

/** `wears`: the wear options in the catalogue (daily, monthly…), so /shop/{facet} knows a wear from a family. */
export function parseShop(facet: string | undefined, params: Params, wears: string[]): ShopState {
  const view = VIEWS.find((v) => v === facet);
  const wearFacet = facet && wears.includes(facet) ? facet : undefined;
  const max = Number(one(params.max));
  return {
    view,
    family: view ? one(params.family) : wearFacet ? undefined : facet,
    wear: wearFacet ?? one(params.wear),
    effect: one(params.effect),
    dark: one(params.dark) === "1",
    power: one(params.power),
    max: Number.isFinite(max) && max > 0 ? max : undefined,
    q: one(params.q)?.slice(0, 100),
    sort: one(params.sort) ?? (view ? DEFAULT_SORT[view] : "featured"),
  };
}
