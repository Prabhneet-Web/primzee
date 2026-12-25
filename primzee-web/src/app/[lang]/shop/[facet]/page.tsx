import type { Metadata } from "next";

import { getLocale } from "@/app/[lang]/dictionaries";
import { shopMetadata, ShopPage } from "@/components/shop/ShopPage";
import { facetPages } from "@/components/shop/state";
import { getFilters } from "@/lib/catalog";

/** Bestsellers, Offers, colour families and daily/monthly are real landing pages (SEO), prerendered per language. */
export async function generateStaticParams() {
  const { attributes } = await getFilters(await getLocale());
  return facetPages(attributes).map((facet) => ({ facet }));
}

export async function generateMetadata({ params }: PageProps<"/[lang]/shop/[facet]">): Promise<Metadata> {
  return shopMetadata((await params).facet);
}

// Every lens facet is prerendered; another category, or an unknown address (the 404 UI, robots noindex), streams in
// (shop/layout.tsx waits for it).
export default async function ShopFacet({ params, searchParams }: PageProps<"/[lang]/shop/[facet]">) {
  return <ShopPage facet={(await params).facet} searchParams={searchParams} />;
}
