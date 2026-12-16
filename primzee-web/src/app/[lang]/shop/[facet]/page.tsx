import type { Metadata } from "next";
import { Suspense } from "react";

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
// behind the fallback: the page head's empty frame. With nothing there, Next found no top of the page to scroll to,
// and a page opened from halfway down another one landed partway down. A screen's height, so the footer never jumps.
export default function ShopFacet({ params, searchParams }: PageProps<"/[lang]/shop/[facet]">) {
  return (
    <Suspense
      fallback={
        <>
          <section className="shophead on-dark" aria-hidden />
          <div className="grid--wait" aria-hidden />
        </>
      }
    >
      {params.then(({ facet }) => (
        <ShopPage facet={facet} searchParams={searchParams} />
      ))}
    </Suspense>
  );
}
