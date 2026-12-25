import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";

import { getDictionary, getLocale } from "@/app/[lang]/dictionaries";
import { Reveals } from "@/components/Motion";
import { ProductGrid } from "@/components/ProductGrid";
import { CountOnce } from "@/components/Track";
import { EmptyState, Icon } from "@/components/ui";
import type { Locale } from "@/lib/api";
import { CATEGORY, getBanners, getCategories, getFilters, getOffMessage, getProducts, getThings } from "@/lib/catalog";
import { plural, t } from "@/lib/format";
import { alternates } from "@/lib/seo";

import { NotSold } from "./NotSold";
import { PAGE } from "./rhythm";
import { ShopBar } from "./ShopBar";
import { ShopGrid } from "./ShopGrid";
import { fits, leadOf, parseShop, placeOf, shopUrl, titleOf } from "./state";

type Params = Promise<Record<string, string | string[] | undefined>>;

type Categories = Awaited<ReturnType<typeof getCategories>>;

/** What an address under /shop shows (state.ts), with every filter of its category and the prices to choose from. */
async function shelfOf(lang: Locale, categories: Categories, facet?: string, sub?: string) {
  const shelves = await Promise.all(
    categories.map(async (c) => {
      const { attributes, price_min, price_max } = await getFilters(lang, c.category_slug);
      return { ...c, filters: attributes.filter((f) => f.filter_place), price_min, price_max };
    }),
  );
  const place = placeOf(shelves, facet, sub);
  const ranges = place.category ? [place.category] : shelves;
  const prices = (key: "price_min" | "price_max") => ranges.map((r) => Number(r[key] ?? 0));
  return {
    ...place,
    filters: place.category?.filters ?? [],
    price: {
      min: Math.floor(Math.min(...prices("price_min")) / 5) * 5,
      max: Math.ceil(Math.max(...prices("price_max")) / 5) * 5,
    },
  };
}

/** The browser tab and search result of any page under /shop. */
export async function shopMetadata(facet?: string, sub?: string): Promise<Metadata> {
  const [lang, d] = await Promise.all([getLocale(), getDictionary()]);
  const shelf = await shelfOf(lang, await getCategories(lang), facet, sub);
  const { state, picked, category, several, filters, missing } = shelf;
  if (missing)
    return { title: (await getOffMessage(lang, { category: missing })) || d.meta.shop, robots: { index: false } };
  const title = titleOf(d.shop, shelf);
  const name = state.view || picked ? title : undefined;
  return {
    title: state.category && !state.view ? title : name ? `${name} · ${d.meta.shop}` : several ? title : d.meta.shop,
    // Always one (an explicit undefined would drop the site's): the value's, its category's, else the site's.
    description:
      (!state.view && (picked?.description || category?.description)) ||
      t(d.meta.description, { things: (await getThings(lang, d.common.onlyLenses)).list }),
    alternates: alternates(lang, shopUrl(lang, state, leadOf(filters)?.attribute_code).slice(3)),
    robots: state.view === "search" ? { index: false } : undefined,
  };
}

/** The products of any page under /shop, below the band (ShopBand): the toolbar and the list, streamed with the query
 *  string. */
export async function ShopPage({ facet, sub, searchParams }: { facet?: string; sub?: string; searchParams: Params }) {
  const [lang, d, params] = await Promise.all([getLocale(), getDictionary(), searchParams]);
  const [categories, [banner]] = await Promise.all([
    getCategories(lang),
    getBanners(lang, "category_top").catch(() => []), // Admin › Banners › "Shop: header"; the list is there without it
  ]);
  const shelf = await shelfOf(lang, categories, facet, sub);
  if (shelf.missing) return <NotSold where={{ category: shelf.missing }} />;

  const { slug, category, price } = shelf;
  const { view } = shelf.state;
  // Under a view's category words there's no second row of pictures (Band): that filter is in the panel there.
  const filters =
    view && shelf.several
      ? shelf.filters.map((f) => (f.filter_place === "lead" ? { ...f, filter_place: "main" as const } : f))
      : shelf.filters;
  const shades = slug === CATEGORY; // lenses keep their own words
  const state = parseShop(shelf.state, params, filters);
  const sort = (Object.keys(d.shop.sort).includes(state.sort ?? "") ? state.sort : "featured") as "featured";
  const query = {
    category: slug ?? null,
    attributes: state.pick as Record<string, string>,
    q: state.q,
    sort,
    price_max: state.max,
    on_sale: view === "offers" || undefined,
    page_size: PAGE,
  };
  const { results: start, count } = await getProducts(lang, query);
  const pages = Math.min(state.page ?? 1, Math.ceil(count / PAGE));
  const more = await Promise.all(
    Array.from({ length: Math.max(0, pages - 1) }, (_, i) => getProducts(lang, { ...query, page: i + 2 })),
  );
  const results = [...start, ...more.flatMap((m) => m.results)];
  // Filters, a search or a price narrowed the list: its Try on buttons open the try-on on just these (sdk.js).
  const narrowed = Object.values(state.pick).some(Boolean) || state.max;
  const tryOnly =
    narrowed || state.q ? results.flatMap((p) => p.variants.filter((v) => v.vto_available && fits(state.pick, v))) : [];
  // Nothing matched: what others buy, so the page isn't a dead end.
  const instead = results.length
    ? []
    : (await getProducts(lang, { category: slug ?? null, sort: "bestselling", page_size: 4 })).results;
  const grid = `grid${!category ? " grid--square" : shades ? "" : " grid--wide"}`;

  return (
    <>
      {banner && <ShopBanner lang={lang} banner={banner} />}
      <div className="shoplist">
        <ShopBar
          lang={lang}
          d={d.shop}
          state={state}
          count={count}
          styles={plural(d.common.styles, count, lang)}
          filters={filters}
          price={price}
          slug={slug}
          turn={
            !category || !results.length
              ? undefined // a mix has no one word for its second photos
              : shades
                ? [d.shop.showFace, d.shop.showEye]
                : [d.shop.showProduct, d.shop.showOn]
          }
        />
        <div className="wrap section-sm">
          {results.length ? (
            <div
              className={grid}
              id="shopgrid"
              data-vto-only={tryOnly.map((v) => v.variant_code).join(" ") || undefined}
            >
              <ShopGrid products={results} d={d} pick={state.pick} wide={Boolean(category) && !shades} />
            </div>
          ) : (
            <>
              {/* A search that found nothing is demand the shop missed (Analytics); not filters alone. */}
              {state.q && <CountOnce event="search_empty" />}
              <EmptyState
                as="h2"
                icon="search"
                title={d.shop[shades && narrowed ? "emptyTitle" : "emptyTitleAny"]}
                text={
                  !narrowed && state.q
                    ? t(d.shop.emptySearch, { q: `\u2068${state.q}\u2069` }) // her words keep their own direction
                    : !narrowed && view === "offers"
                      ? d.shop.emptyOffers
                      : d.shop[shades ? "emptyText" : "emptyTextAny"]
                }
                action={
                  narrowed && (
                    <Link className="btn" href={shopUrl(lang, { view, category: shelf.state.category, pick: {} })}>
                      {d.shop.clear}
                    </Link>
                  )
                }
              />
              <h2 className="shopinstead">{d.shop.bestTitle}</h2>
              <div className={grid}>
                <ProductGrid products={instead} d={d} />
              </div>
            </>
          )}
          {results.length < count && (
            <p className="showmore">
              <span className="showmore__n muted">{t(d.shop.shownOf, { n: results.length, total: count })}</span>
              <Link
                className="btn btn--ghost"
                scroll={false}
                replace // Back leaves the list, not its second page
                // #p2: where a whole page load lands (no scripts, or the request failed), at the products it brings
                href={`${shopUrl(lang, { ...state, page: pages + 1 }, leadOf(filters)?.attribute_code)}#p${pages + 1}`}
              >
                {d.shop.showMore}
              </Link>
            </p>
          )}
        </div>
      </div>
      <Reveals />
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
