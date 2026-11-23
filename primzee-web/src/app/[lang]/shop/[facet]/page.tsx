import type { Metadata } from "next";

import { Suspense } from "react";

import { getDictionary, getLocale } from "@/app/[lang]/dictionaries";
import { ShopPage } from "@/components/shop/ShopPage";
import { VIEWS } from "@/components/shop/state";
import { getFilters } from "@/lib/catalog";

/** Bestsellers, Offers, colour families and daily/monthly are real landing pages (SEO), prerendered per language. */
export async function generateStaticParams() {
  const filters = await getFilters(await getLocale());
  const facets = filters.attributes
    .filter((a) => a.attribute_code === "color_family" || a.attribute_code === "replacement_schedule")
    .flatMap((a) => a.options.map((o) => o.value));
  return [...VIEWS, ...facets].map((facet) => ({ facet }));
}

export async function generateMetadata({ params }: PageProps<"/[lang]/shop/[facet]">): Promise<Metadata> {
  const [d, { facet }, filters] = await Promise.all([getDictionary(), params, getLocale().then(getFilters)]);
  const views: Record<string, string> = { bestsellers: d.shop.bestTitle, offers: d.shop.offersTitle };
  const label =
    views[facet] ?? filters.attributes.flatMap((a) => a.options).find((o) => o.value === facet)?.value_label ?? facet;
  return {
    title: `${label} · ${d.meta.shop}`,
    alternates: { languages: { en: `/en/shop/${facet}`, ar: `/ar/shop/${facet}` } },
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
