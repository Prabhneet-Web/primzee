import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { Suspense } from "react";

import { getDictionary, getLocale, type Dictionary } from "@/app/[lang]/dictionaries";
import { ProductGrid } from "@/components/ProductGrid";
import { OptionPic } from "@/components/shapes";
import { CopyCode } from "@/components/home/CopyCode";
import { CountOnce } from "@/components/Track";
import { Crumbs, EmptyState, Icon, Rich } from "@/components/ui";
import type { Locale } from "@/lib/api";
import {
  CATEGORY,
  getAppConfig,
  getBanners,
  getCategories,
  getFilters,
  getOffMessage,
  getProducts,
} from "@/lib/catalog";
import { money, t } from "@/lib/format";
import { alternates } from "@/lib/seo";

import { NotSold } from "./NotSold";
import { ShopBar } from "./ShopBar";
import { fits, leadOf, parseShop, shopUrl, VIEWS, type ShopState } from "./state";
import { Skeleton } from "@/components/Skeleton";

type Params = Promise<Record<string, string | string[] | undefined>>;

const SIZE = 48; // products on screen before "Show more"

type Categories = Awaited<ReturnType<typeof getCategories>>;

/** What an address under /shop shows: a menu view, a category and the choice in its first filter row (state.ts).
 *  `missing` is the slug the shop isn't selling now, or doesn't know. */
export async function shelfOf(lang: Locale, categories: Categories, facet?: string, sub?: string) {
  const view = VIEWS.find((v) => v === facet);
  const several = categories.length > 1;
  const named = categories.find((c) => c.category_slug === (view ? sub : facet))?.category_slug;
  // A view looks through everything the shop sells; while that's only Lenses, with the lens filters.
  const slug = named ?? (view && several ? undefined : CATEGORY);
  const ranges = await Promise.all(
    (slug ? [slug] : categories.map((c) => c.category_slug)).map((c) => getFilters(lang, c)),
  );
  const filters = slug ? ranges[0].attributes.filter((f) => f.filter_place) : [];
  const rest = [facet, sub].filter((part) => part && part !== view && part !== named);
  const picked =
    view || rest.length !== 1
      ? undefined
      : filters
          .filter((f) => f === leadOf(filters) || f.attribute_code === "replacement_schedule") // /shop/daily
          .flatMap((f) => f.options.map((o) => ({ ...o, code: f.attribute_code })))
          .find((o) => o.value === rest[0]);
  const state: ShopState = {
    view,
    category: view || named !== CATEGORY ? named : undefined,
    pick: picked ? { [picked.code]: picked.value } : {},
  };
  const prices = (key: "price_min" | "price_max") => ranges.map((r) => Number(r[key] ?? 0));
  return {
    state,
    slug,
    several,
    category: categories.find((c) => c.category_slug === slug),
    filters,
    picked,
    missing: picked ? undefined : rest[0],
    price: {
      min: Math.floor(Math.min(...prices("price_min")) / 5) * 5,
      max: Math.ceil(Math.max(...prices("price_max")) / 5) * 5,
    },
  };
}

/** The page's name: the view, the category, or the choice in its first filter row. */
export function shelfTitle(d: Dictionary["shop"], shelf: Awaited<ReturnType<typeof shelfOf>>): string {
  const { state, picked, category, several } = shelf;
  if (state.view) return { offers: d.offersTitle, bestsellers: d.bestTitle, search: d.searchTitle }[state.view];
  if (state.category)
    return picked
      ? t(d.categoryOption, { category: category!.category_name, option: picked.value_label })
      : category!.category_name;
  if (picked?.code === "replacement_schedule") return t(d.wearColours, { wear: picked.value_label });
  if (picked) return t(d.familyShades, { family: picked.value_label });
  return several && category ? category.category_name : d.allShades;
}

/** The browser tab and search result of any page under /shop. */
export async function shopMetadata(facet?: string, sub?: string): Promise<Metadata> {
  const [lang, d] = await Promise.all([getLocale(), getDictionary()]);
  const shelf = await shelfOf(lang, await getCategories(lang), facet, sub);
  const { state, picked, category, several, filters, missing } = shelf;
  if (missing)
    return { title: (await getOffMessage(lang, { category: missing })) || d.meta.shop, robots: { index: false } };
  const title = shelfTitle(d.shop, shelf);
  const name = state.view ? title : picked?.value_label;
  return {
    title: state.category && !state.view ? title : name ? `${name} · ${d.meta.shop}` : several ? title : d.meta.shop,
    // Always one (an explicit undefined would drop the site's): the value's, its category's, else the site's.
    description: (state.category && (picked?.description || category?.description)) || d.meta.description,
    alternates: alternates(lang, shopUrl(lang, state, leadOf(filters)?.attribute_code).slice(3)),
    robots: state.view === "search" ? { index: false } : undefined,
  };
}

/** Everything under /shop: the header prerenders; filters + results stream with the query string. */
export async function ShopPage({ facet, sub, searchParams }: { facet?: string; sub?: string; searchParams: Params }) {
  const [lang, d] = await Promise.all([getLocale(), getDictionary()]);
  const [config, categories, [banner]] = await Promise.all([
    getAppConfig(lang),
    getCategories(lang),
    getBanners(lang, "category_top"), // Admin › Banners › "Shop: header"
  ]);
  const shelf = await shelfOf(lang, categories, facet, sub);
  const { slug, several, category, filters, picked, price } = shelf;
  const { view } = shelf.state;
  if (shelf.missing) return <NotSold where={{ category: shelf.missing }} />;

  const title = shelfTitle(d.shop, shelf);
  const photo = view ? undefined : picked?.image_url || category?.image_url; // both from PRIMZEE Admin
  const shades = slug === CATEGORY; // lenses keep their own words
  const lede =
    view === "offers"
      ? d.shop[shades ? "offersLede" : "offersLedeAny"]
      : view === "bestsellers"
        ? d.shop[shades ? "bestLede" : "bestLedeAny"]
        : view
          ? undefined
          : (picked ?? category)?.description; // edited in PRIMZEE Admin (colours and options, categories)
  // The coupon chosen in Admin › Settings › Website, on the Offers page too.
  const offer = view === "offers" ? (config.home_offer ?? null) : null;
  const offerValue =
    offer?.promotion_type === "percentage"
      ? `${Number(offer.discount_value)}%`
      : money(offer?.discount_value ?? 0, lang);
  const lead = leadOf(filters);
  // Where to go from here, in the header: the other categories (once the shop sells more than one; on wide screens the
  // menu already has them, so only a view shows them there), then this one's main filter as pictures. Links, so each
  // choice is a page of its own; they carry over what's in the address.
  const ways = (state: ShopState) => (
    <>
      {several && (
        <nav className={`shelves${view ? "" : " shelves--menu"}`} aria-label={d.shop.categories}>
          {[...(view ? [undefined] : []), ...categories].map((c) => {
            const to = c && (view || c.category_slug !== CATEGORY) ? c.category_slug : undefined;
            return (
              <Link
                key={to ?? "all"}
                href={shopUrl(lang, { view, category: to, pick: {}, sort: state.sort, q: view && state.q })}
                aria-current={c?.category_slug === slug ? "page" : undefined}
              >
                {c ? c.category_name : d.shop.all}
              </Link>
            );
          })}
        </nav>
      )}
      {lead && (
        <nav className="looks" aria-label={t(d.shop.filterBy, { name: lead.attribute_name })}>
          {[undefined, ...lead.options].map((o) => (
            <Link
              key={o?.value ?? "all"}
              scroll={false}
              href={shopUrl(
                lang,
                { ...state, page: undefined, pick: { ...state.pick, [lead.attribute_code]: o?.value } },
                lead.attribute_code,
              )}
              aria-current={state.pick[lead.attribute_code] === o?.value ? "true" : undefined}
            >
              <span className="looks__pic">
                {o ? <OptionPic of={lead.attribute_code} option={o} /> : <Icon name="grid" size={24} />}
              </span>
              {o ? o.value_label : d.shop.all}
            </Link>
          ))}
        </nav>
      )}
    </>
  );
  // With several categories each is a top level of its own (/shop is Lenses, not a page above the others).
  const base = shopUrl(lang, { category: shelf.state.category, pick: {} });
  const crumbs = several
    ? view
      ? [{ label: title, href: slug && `/${lang}/shop/${view}` }, ...(slug ? [{ label: category!.category_name }] : [])]
      : [{ label: category?.category_name ?? d.common.shop, href: picked && base }]
    : [
        { label: d.common.shop, href: view || picked ? `/${lang}/shop` : undefined },
        ...(view ? [{ label: title }] : []),
      ];

  return (
    <>
      <section className="shophead on-dark">
        {photo && (
          <Image
            className="shophead__pic"
            src={photo}
            alt=""
            width={1000}
            height={640}
            sizes="(max-width: 760px) 70vw, 48vw"
            priority
          />
        )}
        <div className="wrap shophead__in">
          <Crumbs
            label={d.common.shop}
            items={[
              { label: d.common.home, href: `/${lang}` },
              ...crumbs,
              ...(picked ? [{ label: picked.value_label }] : []),
            ]}
          />
          <h1 className="title title--xl">{title}</h1>
          {lede && <p className="lede">{lede}</p>}
          {offer && (
            <div className="offerstrip">
              <p>
                <b>
                  {offer.promotion_type === "free_shipping"
                    ? d.home.offerFreeDelivery
                    : t(d.home.offerBig, { value: offerValue })}
                </b>{" "}
                <Rich text={t(d.home.offerText, { code: offer.code })} />
              </p>
              <CopyCode
                code={offer.code}
                label={d.home.copyCode}
                copied={t(d.home.codeCopied, { code: offer.code })}
                fallback={t(d.home.codeUse, { code: offer.code })}
              />
            </div>
          )}
          <Suspense fallback={ways(shelf.state)}>
            {searchParams.then((params) => ways(parseShop(shelf.state, params, filters)))}
          </Suspense>
        </div>
      </section>
      {banner && <ShopBanner lang={lang} banner={banner} />}
      <Suspense
        fallback={
          // Same height as the toolbar and a screen of products: the footer never shows then jumps away (CLS).
          <>
            <div className="shopbar" aria-hidden="true">
              <div className="wrap shopbar__in shopbar__in--wait" />
            </div>
            <div className="wrap section-sm">
              <p className="sr-only" role="status">
                {d.shop.loading}
              </p>
              <div className="grid--wait" aria-hidden="true">
                <Skeleton shape="grid" lang={lang} />
              </div>
            </div>
          </>
        }
      >
        {searchParams.then(async (params) => {
          const state = parseShop(shelf.state, params, filters);
          const sort = (Object.keys(d.shop.sort).includes(state.sort ?? "") ? state.sort : "featured") as "featured";
          const query = {
            category: slug ?? null,
            attributes: state.pick as Record<string, string>,
            q: state.q,
            sort,
            price_max: state.max,
            on_sale: view === "offers" || undefined,
            page_size: SIZE,
          };
          const { results: start, count } = await getProducts(lang, query);
          const pages = Math.min(state.page ?? 1, Math.ceil(count / SIZE));
          const more = await Promise.all(
            Array.from({ length: Math.max(0, pages - 1) }, (_, i) => getProducts(lang, { ...query, page: i + 2 })),
          );
          const results = [...start, ...more.flatMap((m) => m.results)];
          // Filters, a search or a price narrowed the list: its Try on buttons open the try-on on just these (sdk.js).
          const narrowed = Object.values(state.pick).some(Boolean) || state.q || state.max;
          const tryOnly = narrowed
            ? results.flatMap((p) => p.variants.filter((v) => v.vto_available && fits(state.pick, v)))
            : [];
          return (
            <>
              <ShopBar
                lang={lang}
                d={d.shop}
                state={state}
                count={count}
                styles={{ one: d.common.style, many: d.common.styles }}
                filters={filters}
                price={price}
              />
              <div className="wrap section-sm">
                <div
                  className={`grid${category && !shades ? " grid--wide" : ""}`}
                  id="shopgrid"
                  data-vto-only={tryOnly.map((v) => v.variant_code).join(" ") || undefined}
                >
                  {results.length ? (
                    <ProductGrid products={results} d={d} pick={state.pick} />
                  ) : (
                    <>
                      {/* A search that found nothing is demand the shop missed (Analytics); not filters alone. */}
                      {state.q && <CountOnce event="search_empty" />}
                      <EmptyState
                        eyebrow={d.shop.emptyEyebrow}
                        title={d.shop[shades ? "emptyTitle" : "emptyTitleAny"]}
                        text={d.shop[shades ? "emptyText" : "emptyTextAny"]}
                        action={
                          <Link
                            className="btn btn--ghost"
                            href={shopUrl(lang, { view, category: shelf.state.category, pick: {} })}
                          >
                            {d.shop.clear} <Icon name="arrow" size={16} />
                          </Link>
                        }
                      />
                    </>
                  )}
                </div>
                {results.length < count && (
                  <p className="showmore">
                    <Link
                      className="btn btn--ghost"
                      scroll={false}
                      href={shopUrl(lang, { ...state, page: pages + 1 }, leadOf(filters)?.attribute_code)}
                    >
                      {d.shop.showMore}
                    </Link>
                  </p>
                )}
              </div>
            </>
          );
        })}
      </Suspense>
    </>
  );
}

type Banner = Awaited<ReturnType<typeof getBanners>>[number];

/** The "Shop: header" banner staff place in Admin: a wide image (its phone version on phones) or a text strip. */
function ShopBanner({ lang, banner }: { lang: string; banner: Banner }) {
  const href = banner.link_url.startsWith("/") ? `/${lang}${banner.link_url}` : banner.link_url;
  const body = banner.image_url ? (
    <>
      <Image
        className={banner.mobile_image_url ? "shopbanner__wide" : undefined}
        src={banner.image_url}
        alt={banner.banner_title}
        fill
        sizes="(max-width: 1440px) 100vw, 1376px"
      />
      {banner.mobile_image_url && (
        <Image
          className="shopbanner__phone"
          src={banner.mobile_image_url}
          alt={banner.banner_title}
          fill
          sizes="100vw"
        />
      )}
    </>
  ) : (
    <>
      <span>{banner.banner_title}</span>
      {href && <Icon name="arrow" size={18} />}
    </>
  );
  const className = `shopbanner${banner.image_url ? "" : " shopbanner--text on-dark"}`;
  return (
    <div className="wrap shopbanner-wrap">
      {href ? (
        <Link className={className} href={href}>
          {body}
        </Link>
      ) : (
        <div className={className}>{body}</div>
      )}
    </div>
  );
}
