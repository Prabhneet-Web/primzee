import type { Metadata } from "next";

import { Suspense } from "react";

import { getDictionary, getLocale } from "@/app/[lang]/dictionaries";
import { ShopPage } from "@/components/shop/ShopPage";
import { facetPages } from "@/components/shop/state";
import { getFilters } from "@/lib/catalog";
import { alternates } from "@/lib/seo";

/** Bestsellers, Offers, colour families and daily/monthly are real landing pages (SEO), prerendered per language. */
export async function generateStaticParams() {
  return facetPages(await getFilters(await getLocale())).map((facet) => ({ facet }));
}

export async function generateMetadata({ params }: PageProps<"/[lang]/shop/[facet]">): Promise<Metadata> {
  const [d, { facet }, lang] = await Promise.all([getDictionary(), params, getLocale()]);
  const filters = await getFilters(lang);
  const views: Record<string, string> = { bestsellers: d.shop.bestTitle, offers: d.shop.offersTitle };
  const label =
    views[facet] ?? filters.attributes.flatMap((a) => a.options).find((o) => o.value === facet)?.value_label ?? facet;
  return {
    title: `${label} · ${d.meta.shop}`,
    alternates: alternates(lang, `/shop/${facet}`),
  };
}

// Every valid facet is prerendered; an unknown one streams the 404 UI (robots noindex) behind the fallback.
// The fallback is the page head's empty frame: with nothing there, Next found no top of the page to scroll to, and a
// page opened from halfway down another one landed partway down.
export default function ShopFacet({ params, searchParams }: PageProps<"/[lang]/shop/[facet]">) {
  return (
    <Suspense fallback={<section className="pagehead wrap" aria-hidden />}>
      {params.then(({ facet }) => (
        <ShopPage facet={facet} searchParams={searchParams} />
      ))}
    </Suspense>
  );
}
