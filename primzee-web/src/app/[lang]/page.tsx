import { Bestsellers, type BestTab } from "@/components/home/Bestsellers";
import { Hero } from "@/components/home/Hero";
import { Categories, Families, Offer, Spotlights, Ticker, TryBand, type Spot } from "@/components/home/Sections";
import { Reveals } from "@/components/Motion";
import { RecentlyViewed } from "@/components/RecentlyViewed";
import { leadOf } from "@/components/shop/state";
import { attr, shadesOf, tryOnTarget } from "@/lib/attributes";
import { CATEGORY, getAppConfig, getBanners, getCategories, getFilters, getProducts, getShelves } from "@/lib/catalog";
import { t } from "@/lib/format";
import { alternates } from "@/lib/seo";

import type { Metadata } from "next";
import { Fragment, type ReactNode } from "react";

import { getDictionary, getLocale } from "./dictionaries";

export async function generateMetadata(): Promise<Metadata> {
  return { alternates: alternates(await getLocale()) };
}

export default async function Home() {
  const [lang, d] = await Promise.all([getLocale(), getDictionary()]);
  const [{ results: products }, heroBanners, filters, config, shelves] = await Promise.all([
    getProducts(lang, { sort: "bestselling" }),
    getBanners(lang, "home_hero"),
    getFilters(lang),
    getAppConfig(lang),
    getShelves(lang),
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

  // Bestsellers by category once there are several; by wear (daily, monthly…) while the shop sells only Lenses.
  const top = (category: string | null) =>
    getProducts(lang, { category, sort: "bestselling", page_size: 8 }).then((r) => r.results);
  const wears = filters.attributes.find((a) => a.attribute_code === "replacement_schedule")?.options ?? [];
  const tabs: BestTab[] = shelves.length
    ? [
        {
          value: "all",
          label: d.home.tabAll,
          products: await top(null),
          href: `/${lang}/shop/bestsellers`,
          cta: d.home.bestCtaAny,
        },
        ...(await Promise.all(
          shelves.map(async (c) => ({
            value: c.slug,
            label: c.label,
            products: await top(c.slug),
            href: `/${lang}/shop/bestsellers/${c.slug}`,
            cta: t(d.home.bestCtaCategory, {
              category: lang === "ar" ? c.label : c.label.toLowerCase(),
            }),
          })),
        )),
      ]
    : [
        {
          value: "all",
          label: d.home.tabAll,
          products: products.slice(0, 8),
          href: `/${lang}/shop`,
          cta: d.home.bestCtaAll,
        },
        ...wears.map((o) => ({
          value: o.value,
          label: o.value_label,
          products: products.filter((p) => attr(p.attributes, "replacement_schedule")?.value === o.value),
          href: `/${lang}/shop/${o.value}`,
          cta: t(d.home.bestCtaWear, { wear: lang === "ar" ? o.value_label : o.value_label.toLowerCase() }),
        })),
      ];

  // Every category besides Lenses gets a band of its own: its facts, its main filter as pictures and its top three.
  const spots: Spot[] =
    shelves.length && config.home_sections.includes("spotlights")
      ? await Promise.all(
          (await getCategories(lang))
            .filter((c) => c.category_slug !== CATEGORY)
            .map(async (category) => {
              const filters = await getFilters(lang, category.category_slug);
              const products = tabs.find((tab) => tab.value === category.category_slug)?.products ?? [];
              return { category, lead: leadOf(filters.attributes), from: filters.price_min, products };
            }),
        )
      : [];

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
        cards={d}
        eyebrow={d.home.bestEyebrow}
        title={shelves.length ? d.home.bestTitleAny : d.home.bestTitle}
        label={shelves.length ? d.home.bestTabsAny : d.home.bestTabs}
        tabs={tabs}
      />
    ),
    categories: <Categories d={d.home} categories={shelves} />,
    spotlights: <Spotlights lang={lang} d={d} spots={spots} />,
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
