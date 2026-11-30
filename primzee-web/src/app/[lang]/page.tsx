import { Bestsellers } from "@/components/home/Bestsellers";
import { Hero } from "@/components/home/Hero";
import { Families, Offer, Ticker, TryBand } from "@/components/home/Sections";
import { Reveals } from "@/components/Motion";
import { RecentlyViewed } from "@/components/RecentlyViewed";
import { shadesOf, tryOnTarget } from "@/lib/attributes";
import { getAppConfig, getBanners, getFilters, getProducts } from "@/lib/catalog";
import { alternates } from "@/lib/seo";

import type { Metadata } from "next";
import { Fragment, type ReactNode } from "react";

import { getDictionary, getLocale } from "./dictionaries";

export async function generateMetadata(): Promise<Metadata> {
  return { alternates: alternates(await getLocale()) };
}

export default async function Home() {
  const [lang, d] = await Promise.all([getLocale(), getDictionary()]);
  const [{ results: products }, heroBanners, filters, config] = await Promise.all([
    getProducts(lang, { sort: "bestselling" }),
    getBanners(lang, "home_hero"),
    getFilters(lang),
    getAppConfig(lang),
  ]);
  const bySlug = new Map(products.map((p) => [p.product_slug, p]));
  // The hero picker cycles the products its banners link to (admin-curated); first five if none are set.
  const heroProducts = heroBanners
    .map((b) => bySlug.get(b.link_url.split("/p/")[1] ?? ""))
    .filter((p) => p !== undefined);
  const shades = shadesOf(products);
  const familyOptions = filters.attributes.find((a) => a.attribute_code === "color_family")?.options ?? [];
  const tryOn = tryOnTarget(lang, products);
  const prices = products.map((p) => Number(p.price_from)).filter((n) => !Number.isNaN(n));

  // Staff choose which sections show and their order (Admin › Settings › Website › Home page sections).
  const sections: Record<string, ReactNode> = {
    hero: (
      <Hero
        lang={lang}
        d={d.home}
        products={heroProducts.length ? heroProducts : products.slice(0, 5)}
        image={{
          src: heroBanners[0]?.image_url || d.media.heroFallback,
          alt: heroBanners[0]?.banner_title || d.home.heroAlt,
        }}
        facts={{
          shades: products.reduce((n, p) => n + p.variants.length, 0),
          families: familyOptions.length,
          from: prices.length ? String(Math.min(...prices)) : null,
        }}
      />
    ),
    ticker: <Ticker shades={shades} />,
    bestsellers: (
      <Bestsellers
        lang={lang}
        d={d.home}
        cards={d}
        products={products}
        wears={(filters.attributes.find((a) => a.attribute_code === "replacement_schedule")?.options ?? []).map(
          (o) => ({ value: o.value, label: o.value_label }),
        )}
      />
    ),
    families: (
      <Families
        lang={lang}
        d={d.home}
        families={familyOptions.map((o) => ({
          value: o.value,
          label: o.value_label,
          image: o.image_url,
          products: o.product_count,
          tones: shades.filter((s) => s.family === o.value).length,
        }))}
      />
    ),
    tryon: <TryBand lang={lang} d={d.home} media={d.media} tryOn={tryOn} />,
    offer: <Offer lang={lang} d={d.home} offer={config.home_offer ?? null} />,
    recent: <RecentlyViewed d={d} />,
  };

  return (
    <>
      {config.home_sections.map((key) => (
        <Fragment key={key}>{sections[key]}</Fragment>
      ))}
      <Reveals />
    </>
  );
}
