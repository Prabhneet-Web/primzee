import { Bestsellers, type BestTab } from "@/components/home/Bestsellers";
import { Hero, type Act } from "@/components/home/Hero";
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
  const [{ results: products }, heroBanners, filters, config, shelves, categories] = await Promise.all([
    getProducts(lang, { sort: "bestselling" }),
    getBanners(lang, "home_hero"),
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

  // Every category besides Lenses, once there are several: an act in the hero, a band of its own, its looks in the ticker.
  const others = shelves.length
    ? await Promise.all(
        categories
          .filter((c) => c.category_slug !== CATEGORY)
          .map(async (category) => ({ category, filters: await getFilters(lang, category.category_slug) })),
      )
    : [];
  const topOf = (slug: string) => tabs.find((tab) => tab.value === slug)?.products ?? [];

  // Its band: its facts, its main filter as pictures and its top three.
  const spots: Spot[] = config.home_sections.includes("spotlights")
    ? others.map(({ category, filters }) => ({
        category,
        lead: leadOf(filters.attributes),
        from: filters.price_min,
        products: topOf(category.category_slug),
      }))
    : [];

  // The hero: Lenses, then each other category in Admin's order, as long as it has a picture. A banner linking to a
  // product puts it (and the banner's picture) in its category's act; any other banner belongs to Lenses, as it always did.
  const everything = shelves.length
    ? (await getProducts(lang, { category: null, sort: "bestselling" })).results
    : products;
  const bySlug = new Map(everything.map((p) => [p.product_slug, p]));
  // The product a banner links to, from a link as staff paste it: with ?shade=…, #…, or the full https address.
  const slugOf = (link: string) => new URL(link || "/", "https://primzee.com").pathname.split("/p/")[1]?.split("/")[0];
  const linked = heroBanners.map((banner) => ({ banner, product: bySlug.get(slugOf(banner.link_url) ?? "") }));
  const lensBanners = linked.filter(({ product }) => !product || product.product_kind === "lenses");
  const lensProducts = lensBanners.flatMap(({ product }) => product ?? []);
  const shadeCount = products.reduce((n, p) => n + p.variants.length, 0);
  const lower = (s: string) => (lang === "ar" ? s : s.toLowerCase());
  const acts: Act[] = [
    {
      slug: CATEGORY,
      name: categories.find((c) => c.category_slug === CATEGORY)?.category_name ?? "",
      word: d.home.heroWord.lenses,
      tag: t(d.home.heroTag, { n: shadeCount }),
      lede: d.home.heroLede,
      count: shadeCount,
      things: d.home.factShades,
      shop: { label: d.home.shopAll, href: `/${lang}/shop` },
      second: { label: d.home.tryShade, href: `/${lang}#try` },
      image: {
        src: lensBanners[0]?.banner.image_url || d.media.heroFallback,
        alt: lensBanners[0]?.banner.banner_title || d.home.heroAlt,
      },
      products: lensProducts.length ? lensProducts : products.slice(0, 5),
      lens: true,
    },
    // ponytail: banners join an act by product kind; two categories of one kind would share them.
    ...others.flatMap(({ category: c, filters }): Act[] => {
      const mine = linked.filter(({ product }) => product?.product_kind === c.product_kind);
      const pictured = mine.find(({ banner }) => banner.image_url)?.banner;
      const chosen = mine.flatMap(({ product }) => product ?? []);
      const list = chosen.length ? chosen : topOf(c.category_slug).slice(0, 3);
      const src = pictured?.image_url || c.image_url;
      if (!src || !list.length) return [];
      const lead = leadOf(filters.attributes);
      const things = d.home.heroCount[c.product_kind];
      const page = `/${lang}/shop/${c.category_slug}`;
      return [
        {
          slug: c.category_slug,
          name: c.category_name,
          word: d.home.heroWord[c.product_kind],
          tag: t(d.home.heroTagAny, { n: c.product_count, things }),
          lede: c.description,
          count: c.product_count,
          things,
          shop: { label: t(d.home.bestCtaCategory, { category: lower(c.category_name) }), href: page },
          // To its band's shapes or styles on this page; its own page when the bands are hidden.
          second: lead && {
            label: t(d.home.heroChoose, { filter: lower(lead.attribute_name) }),
            href: spots.length ? `/${lang}#spot-${c.category_slug}` : page,
          },
          image: { src, alt: pictured?.banner_title ?? "" },
          products: list,
          lens: false,
        },
      ];
    }),
  ];

  // Staff choose which sections show and their order (Admin › Settings › Website › Home page sections).
  const sections: Record<string, ReactNode> = {
    hero: (
      <Hero
        lang={lang}
        d={d.home}
        acts={acts}
        facts={{
          shades: shadeCount,
          families: familyOptions.length,
          from: prices.length ? String(Math.min(...prices)) : null,
        }}
      />
    ),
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
