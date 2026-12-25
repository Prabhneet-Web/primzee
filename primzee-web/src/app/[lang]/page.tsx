import { Bestsellers, type BestTab } from "@/components/home/Bestsellers";
import { Hero, type Act } from "@/components/home/Hero";
import { Categories, Families, Offer, Spotlights, Ticker, TryBand, type Spot } from "@/components/home/Sections";
import { Reveals } from "@/components/Motion";
import { RecentlyViewed } from "@/components/RecentlyViewed";
import { leadOf } from "@/components/shop/state";
import { getLooks } from "@/components/Splash";
import { Rich } from "@/components/ui";
import { attr, shadesOf, tryOnTarget } from "@/lib/attributes";
import { CATEGORY, getAppConfig, getCategories, getFilters, getProducts, getShelves } from "@/lib/catalog";
import { money, t } from "@/lib/format";
import { alternates } from "@/lib/seo";

import type { Metadata } from "next";
import { Fragment, type ReactNode } from "react";

import { getDictionary, getLocale } from "./dictionaries";

export async function generateMetadata(): Promise<Metadata> {
  return { alternates: alternates(await getLocale()) };
}

export default async function Home() {
  const [lang, d] = await Promise.all([getLocale(), getDictionary()]);
  const [{ results: products }, looks, filters, config, shelves, categories] = await Promise.all([
    getProducts(lang, { sort: "bestselling" }),
    getLooks(lang),
    getFilters(lang),
    getAppConfig(lang),
    getShelves(lang),
    getCategories(lang),
  ]);
  const shades = shadesOf(products);
  const familyOptions = filters.attributes.find((a) => a.attribute_code === "color_family")?.options ?? [];
  const tryOn = tryOnTarget(lang, products);
  const prices = products.map((p) => Number(p.price_from)).filter((n) => !Number.isNaN(n));

  // Bestsellers by category once there are several; by wear (daily, monthly…) while the shop sells only Lenses.
  const picks: BestTab[] = await Promise.all(
    shelves.map(async (c) => ({
      value: c.slug,
      label: c.label,
      products: (await getProducts(lang, { category: c.slug, sort: "bestselling", page_size: 8 })).results,
      href: `/${lang}/shop/bestsellers/${c.slug}`,
      cta: t(d.home.bestCtaCategory, { category: lang === "ar" ? c.label : c.label.toLowerCase() }),
    })),
  );
  const wears = filters.attributes.find((a) => a.attribute_code === "replacement_schedule")?.options ?? [];
  const tabs: BestTab[] = shelves.length
    ? [
        {
          value: "all",
          label: d.home.tabAll,
          // The best of each in turn (a lens, a frame, a lash…), so "All" shows everything the shop sells.
          products: Array.from({ length: 8 }, (_, i) => picks.flatMap((p) => p.products[i] ?? []))
            .flat()
            .slice(0, 8),
          href: `/${lang}/shop/bestsellers`,
          cta: d.home.bestCtaAny,
        },
        ...picks,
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

  // Every category besides Lenses, once there are several: an act in the hero, a band of its own, its looks in the ticker.
  const others = shelves.length
    ? await Promise.all(
        categories
          .filter((c) => c.category_slug !== CATEGORY)
          .map(async (category) => ({ category, filters: await getFilters(lang, category.category_slug) })),
      )
    : [];

  // Its panel: its picture, facts and main filter.
  const spots: Spot[] = config.home_sections.includes("spotlights")
    ? await Promise.all(
        others.map(async ({ category, filters }) => ({
          category,
          lead: leadOf(filters.attributes),
          from: filters.price_min,
          products: (await getProducts(lang, { category: category.category_slug, sort: "bestselling" })).results,
        })),
      )
    : [];

  // The opening: Lenses, then each other category in Admin's order, as long as somebody wears it in a photo.
  const shadeCount = products.reduce((n, p) => n + p.variants.length, 0);
  const lower = (s: string) => (lang === "ar" ? s : s.toLowerCase());
  const acts: Act[] = looks.map(({ category: c, looks }) => {
    const lens = c.category_slug === CATEGORY;
    const from = lens
      ? Math.min(...prices)
      : others.find(({ category }) => category.category_slug === c.category_slug)?.filters.price_min;
    return {
      slug: c.category_slug,
      name: c.category_name,
      word: d.home.heroWord[c.product_kind],
      lede: lens ? d.home.heroLede : c.description,
      count: `${lens ? shadeCount : c.product_count} ${d.home.heroCount[c.product_kind]}`,
      from: t(d.home.heroFrom, { price: money(from, lang) }),
      shop: {
        label: lens ? d.home.shopAll : t(d.home.bestCtaCategory, { category: lower(c.category_name) }),
        href: `/${lang}/shop${lens ? "" : `/${c.category_slug}`}`,
      },
      tryLabel: d.home.heroTry[c.product_kind],
      looks,
    };
  });

  // Staff choose which sections show and their order (Admin › Settings › Website › Home page sections).
  const sections: Record<string, ReactNode> = {
    hero: acts.length > 0 && <Hero lang={lang} d={d.home} acts={acts} />,
    ticker: <Ticker shades={shades} more={others.flatMap(({ filters }) => leadOf(filters.attributes) ?? [])} />,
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
        d={d}
        families={familyOptions.map((o) => ({ value: o.value, label: o.value_label, image: o.image_url }))}
        products={products}
      />
    ),
    tryon: (
      <TryBand lang={lang} d={d.home} media={d.media} tryOn={tryOn} products={products} several={shelves.length > 0} />
    ),
    offer: <Offer lang={lang} d={d.home} offer={config.home_offer ?? null} />,
    recent: <RecentlyViewed d={d} />,
  };

  // No opening (staff switched it off, or nobody is photographed yet): the page still says what it is.
  const plain = !acts.length || !config.home_sections.includes("hero");
  const kinds = ["lenses" as const, ...others.map(({ category }) => category.product_kind)];
  const any = new Intl.ListFormat(lang === "ar" ? "ar" : "en-GB", { type: "disjunction" });

  return (
    <>
      {plain && (
        <section className="pagehead wrap">
          <h1 className="h-lg">
            <Rich text={t(d.home.heroTitleAny, { word: any.format(new Set(kinds.map((k) => d.home.heroWord[k]))) })} />
          </h1>
        </section>
      )}
      {config.home_sections.map((key) => (
        <Fragment key={key}>{sections[key]}</Fragment>
      ))}
      <Reveals />
    </>
  );
}
