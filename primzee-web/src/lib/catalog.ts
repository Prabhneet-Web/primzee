import "server-only";

import { cacheLife, cacheTag } from "next/cache";

import { api, clientHeaders, type Locale } from "./api";

export type ProductQuery = {
  category?: string | null; // Lenses unless said; null: everything the shop sells ("use cache" drops an undefined)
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

/** Lenses: always on, and at /shop itself. Every other category is at /shop/{slug} (getCategories). */
export const CATEGORY = "coloured-lenses";

function fail(what: string, error: unknown): never {
  throw new Error(`PRIMZEE API: ${what} failed: ${JSON.stringify(error)}`);
}

/** Catalogue reads are shared by every visitor: cached per language and query, refreshed every minute. */
export async function getProducts(lang: Locale, { category = CATEGORY, ...query }: ProductQuery = {}) {
  "use cache";
  cacheLife("minutes");
  cacheTag("catalog");
  const { data, error } = await api.GET("/api/v1/store/products", {
    params: { query: { category: category ?? undefined, page_size: 100, ...query } },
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

export async function getFilters(lang: Locale, category = CATEGORY) {
  "use cache";
  cacheLife("minutes");
  cacheTag("catalog");
  const { data, error } = await api.GET("/api/v1/store/filters", {
    params: { query: { category } },
    headers: clientHeaders(lang),
  });
  return data ?? fail("filters", error);
}

/** What the shop sells now, in Admin's order: categories switched on in Admin › Categories with a live product. */
export async function getCategories(lang: Locale) {
  "use cache";
  cacheLife("minutes");
  cacheTag("catalog");
  const { data, error } = await api.GET("/api/v1/store/categories", { headers: clientHeaders(lang) });
  return data ?? fail("categories", error);
}

/** The same as links for menus and tiles. None while the shop sells only Lenses, so nothing about it changes then. */
export async function getShelves(lang: Locale) {
  const categories = await getCategories(lang);
  return categories.length < 2
    ? []
    : categories.map((c) => ({
        slug: c.category_slug,
        label: c.category_name,
        href: `/${lang}/shop${c.category_slug === CATEGORY ? "" : `/${c.category_slug}`}`,
        image: c.image_url,
        kind: c.product_kind,
        count: c.product_count,
      }));
}

/** What the shop sells, from the categories switched on in Admin: a line under the logo ("Lenses · Glasses") and a list
 *  for search engines ("Colour Contact Lenses, Glasses and Eyelashes": "Lenses" alone is also a camera's).
 *  `onlyLenses` while it's Lenses alone. */
export async function getThings(lang: Locale, onlyLenses: string) {
  const shelves = await getShelves(lang);
  if (!shelves.length) return { line: onlyLenses, list: onlyLenses };
  const list = shelves.map((c) => (c.slug === CATEGORY ? onlyLenses : c.label));
  return {
    line: shelves.map((c) => c.label).join(" · "),
    list: new Intl.ListFormat(lang === "ar" ? "ar" : "en-GB").format(list),
  };
}

/** Why an address has nothing: the API's words when its category is switched off, or "" when there's no such page. */
export async function getOffMessage(lang: Locale, where: { category: string } | { product: string }) {
  "use cache";
  cacheLife("minutes");
  cacheTag("catalog");
  const { error } =
    "product" in where
      ? await api.GET("/api/v1/store/products/{product_slug}", {
          params: { path: { product_slug: where.product } },
          headers: clientHeaders(lang),
        })
      : await api.GET("/api/v1/store/filters", {
          params: { query: { category: where.category } },
          headers: clientHeaders(lang),
        });
  const reason = (error as { error?: { code: string; message: string } } | undefined)?.error;
  return reason?.code === "category_off" ? reason.message : "";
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
