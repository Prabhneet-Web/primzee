import "server-only";

import { cacheLife, cacheTag } from "next/cache";

import { api, clientHeaders, type Locale } from "./api";

export type ProductQuery = {
  category?: string;
  q?: string;
  sort?: "featured" | "price_asc" | "price_desc" | "newest" | "bestselling" | "name_asc";
  price_min?: number;
  price_max?: number;
  on_sale?: boolean; // only shades below their was-price (the Offers page)
  exclude?: string;
  attributes?: Record<string, string>;
  page?: number;
  page_size?: number;
};

export const CATEGORY = "coloured-lenses"; // ponytail: one vertical at launch; the nav reads categories when a second lands

function fail(what: string, error: unknown): never {
  throw new Error(`PRIMZEE API: ${what} failed: ${JSON.stringify(error)}`);
}

/** Catalogue reads are shared by every visitor: cached per language and query, refreshed every minute. */
export async function getProducts(lang: Locale, query: ProductQuery = {}) {
  "use cache";
  cacheLife("minutes");
  cacheTag("catalog");
  const { data, error } = await api.GET("/api/v1/store/products", {
    params: { query: { category: CATEGORY, page_size: 100, ...query } },
    headers: clientHeaders(lang),
  });
  return data ?? fail("products", error);
}

export async function getProduct(lang: Locale, slug: string) {
  "use cache";
  cacheLife("minutes");
  cacheTag("catalog");
  const { data, error, response } = await api.GET("/api/v1/store/products/{product_slug}", {
    params: { path: { product_slug: slug } },
    headers: clientHeaders(lang),
  });
  if (response.status === 404) return null;
  return data ?? fail("product", error);
}

export async function getReviews(lang: Locale, slug: string) {
  "use cache";
  cacheLife("minutes");
  cacheTag("catalog");
  const { data, error } = await api.GET("/api/v1/store/products/{product_slug}/reviews", {
    params: { path: { product_slug: slug } },
    headers: clientHeaders(lang),
  });
  return data ?? fail("reviews", error);
}

export async function getQuestions(lang: Locale, slug: string) {
  "use cache";
  cacheLife("minutes");
  cacheTag("catalog");
  const { data, error } = await api.GET("/api/v1/store/products/{product_slug}/questions", {
    params: { path: { product_slug: slug } },
    headers: clientHeaders(lang),
  });
  return data ?? fail("questions", error);
}

export async function getFilters(lang: Locale) {
  "use cache";
  cacheLife("minutes");
  cacheTag("catalog");
  const { data, error } = await api.GET("/api/v1/store/filters", {
    params: { query: { category: CATEGORY } },
    headers: clientHeaders(lang),
  });
  return data ?? fail("filters", error);
}

/** The shop's category as staff set it up in Admin › Categories (its name and description lead "All shades"). */
export async function getCategory(lang: Locale) {
  "use cache";
  cacheLife("minutes");
  cacheTag("catalog");
  const { data, error } = await api.GET("/api/v1/store/categories", { headers: clientHeaders(lang) });
  type Node = NonNullable<typeof data>[number];
  const find = (nodes: Node[]): Node | undefined =>
    nodes.reduce<Node | undefined>(
      (hit, n) => hit ?? (n.category_slug === CATEGORY ? n : find(n.children ?? [])),
      undefined,
    );
  return find(data ?? fail("categories", error)) ?? null;
}

export async function getBanners(lang: Locale, placement: "home_hero" | "home_strip" | "category_top") {
  "use cache";
  cacheLife("minutes");
  cacheTag("catalog");
  const { data, error } = await api.GET("/api/v1/store/banners", {
    params: { query: { placement } },
    headers: clientHeaders(lang),
  });
  return data ?? fail("banners", error);
}

/** Staff edits to website text (PRIMZEE Admin). Tagged "content": the admin refreshes it on save. */
export async function getSiteText(lang: Locale): Promise<Record<string, string>> {
  "use cache";
  cacheLife("minutes");
  cacheTag("content");
  const { data, error } = await api.GET("/api/v1/store/site-text", { headers: clientHeaders(lang) });
  return data?.texts ?? fail("site-text", error);
}

export async function getPages(lang: Locale) {
  "use cache";
  cacheLife("minutes");
  cacheTag("content");
  const { data, error } = await api.GET("/api/v1/store/pages", { headers: clientHeaders(lang) });
  return data ?? fail("pages", error);
}

/** A help or legal page, or null when there's no published page at that address. */
export async function getPage(lang: Locale, slug: string) {
  "use cache";
  cacheLife("minutes");
  cacheTag("content");
  const { data, error, response } = await api.GET("/api/v1/store/pages/{slug}", {
    params: { path: { slug } },
    headers: clientHeaders(lang),
  });
  if (response.status === 404) return null;
  return data ?? fail("page", error);
}

export async function getAppConfig(lang: Locale) {
  "use cache";
  cacheLife("minutes");
  cacheTag("settings");
  const { data, error } = await api.GET("/api/v1/store/app-config", { headers: clientHeaders(lang) });
  return data ?? fail("app-config", error);
}

/** This year, for the footer's copyright line (kept a day, so pages stay prerendered). */
export async function getYear() {
  "use cache";
  cacheLife("days");
  return new Date().getFullYear();
}
