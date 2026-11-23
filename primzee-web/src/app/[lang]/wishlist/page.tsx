import type { Metadata } from "next";

import { getDictionary, getLocale } from "@/app/[lang]/dictionaries";
import { Crumbs } from "@/components/ui";
import { WishlistView } from "@/components/WishlistView";
import { getProducts } from "@/lib/catalog";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getDictionary()).nav.wishlist, robots: { index: false } };
}

export default async function Wishlist() {
  const [lang, d] = await Promise.all([getLocale(), getDictionary()]);
  const { results } = await getProducts(lang); // ponytail: first 100 products; filter by variant server-side when the range outgrows it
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
