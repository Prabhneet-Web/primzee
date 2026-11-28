import type { MetadataRoute } from "next";

import { facetPages } from "@/components/shop/state";
import { getFilters, getPages, getProducts } from "@/lib/catalog";
import { SITE } from "@/lib/seo";

/** Every page a shopper can land on from a search, in English and Arabic, each naming its other-language twin.
 *  Refreshed with the catalogue and pages (their cache tags), so a new shade or help page shows up by itself. */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const [{ results: products }, pages, filters] = await Promise.all([
    getProducts("en"), // ponytail: the first 100 shades; page through when the range grows past that
    getPages("en"),
    getFilters("en"),
  ]);
  const paths = [
    "",
    "/shop",
    ...facetPages(filters).map((f) => `/shop/${f}`),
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
