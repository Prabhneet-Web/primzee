import type { MetadataRoute } from "next";

import { facetPages, leadOf } from "@/components/shop/state";
import { CATEGORY, getCategories, getFilters, getPages, getProducts } from "@/lib/catalog";
import { SITE } from "@/lib/seo";

/** Every page a shopper can land on from a search, in English and Arabic, each naming its other-language twin.
 *  Refreshed with the catalogue and pages (their cache tags), so a new shade, category or help page shows up by itself. */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const [{ results: products }, pages, filters, categories] = await Promise.all([
    getProducts("en", { category: null }), // ponytail: the first 100; page through when the range grows past that
    getPages("en"),
    getFilters("en"),
    getCategories("en"),
  ]);
  // Every other category on sale, with a page per choice in its first filter row (/shop/glasses/round).
  const shelves = await Promise.all(
    categories
      .filter((c) => c.category_slug !== CATEGORY)
      .map(async ({ category_slug: slug }) => {
        const { attributes } = await getFilters("en", slug);
        return [`/shop/${slug}`, ...(leadOf(attributes)?.options ?? []).map((o) => `/shop/${slug}/${o.value}`)];
      }),
  );
  const paths = [
    "",
    "/shop",
    ...facetPages(filters.attributes).map((f) => `/shop/${f}`),
    ...shelves.flat(),
    ...products.map((p) => `/p/${p.product_slug}`),
    "/gift-cards",
    "/about",
    "/contact",
    "/track",
    ...pages.map((p) => `/${p.slug}`),
  ];
  return paths.flatMap((path) =>
    (["en", "ar"] as const).map((lang) => ({
      url: `${SITE}/${lang}${path}`,
      alternates: { languages: { en: `${SITE}/en${path}`, ar: `${SITE}/ar${path}` } },
    })),
  );
}
