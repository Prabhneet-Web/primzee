import type { Metadata } from "next";

import { getDictionary, getLocale } from "@/app/[lang]/dictionaries";
import { Crumbs } from "@/components/ui";
import { WishlistView } from "@/components/WishlistView";
import { getCategories, getProducts } from "@/lib/catalog";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getDictionary()).nav.wishlist, robots: { index: false } };
}

export default async function Wishlist() {
  const [lang, d] = await Promise.all([getLocale(), getDictionary()]);
  // ponytail: first 100 products of each category; filter by variant server-side when the range outgrows it
  const ranges = (await getCategories(lang)).map((c) => getProducts(lang, { category: c.category_slug }));
  const results = (await Promise.all(ranges)).flatMap((r) => r.results);
  return (
    <WishlistView
      products={results}
      d={d}
      crumbs={
        <Crumbs label={d.common.shop} items={[{ label: d.common.home, href: `/${lang}` }, { label: d.nav.wishlist }]} />
      }
    />
  );
}
