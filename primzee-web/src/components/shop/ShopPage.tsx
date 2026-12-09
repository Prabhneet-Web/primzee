import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { getDictionary, getLocale } from "@/app/[lang]/dictionaries";
import { Reveals } from "@/components/Motion";
import { ProductGrid } from "@/components/ProductGrid";
import { CopyCode } from "@/components/home/CopyCode";
import { CountOnce } from "@/components/Track";
import { Crumbs, EmptyState, Icon, Rich } from "@/components/ui";
import { getAppConfig, getBanners, getCategory, getFilters, getProducts } from "@/lib/catalog";
import { money, t } from "@/lib/format";

import { ShopBar } from "./ShopBar";
import { parseShop, VIEWS } from "./state";
import { Skeleton } from "@/components/Skeleton";

type Params = Promise<Record<string, string | string[] | undefined>>;

/** /shop and /shop/{facet}: the header prerenders; filters + results stream with the query string. */
export async function ShopPage({ facet, searchParams }: { facet?: string; searchParams: Params }) {
  const [lang, d, filters] = await Promise.all([getLocale(), getDictionary(), getLocale().then(getFilters)]);
  const [config, category, [banner]] = await Promise.all([
    getAppConfig(lang),
    getCategory(lang),
    getBanners(lang, "category_top"), // Admin › Banners › "Shop: header"
  ]);
  const options = (code: string) => filters.attributes.find((a) => a.attribute_code === code)?.options ?? [];
  const name = (code: string) => filters.attributes.find((a) => a.attribute_code === code)?.attribute_name; // Admin
  const families = options("color_family");
  const wears = options("replacement_schedule");
  const view = VIEWS.find((v) => v === facet);
  const family = families.find((f) => f.value === facet);
  const wear = wears.find((w) => w.value === facet);
  if (facet && !view && !family && !wear) notFound();

  const title =
    view === "offers"
      ? d.shop.offersTitle
      : view === "bestsellers"
        ? d.shop.bestTitle
        : wear
          ? t(d.shop.wearColours, { wear: wear.value_label })
          : family
            ? t(d.shop.familyShades, { family: family.value_label })
            : d.shop.allShades;
  const lede =
    view === "offers"
      ? d.shop.offersLede
      : view === "bestsellers"
        ? d.shop.bestLede
        : (family ?? wear ?? category)?.description; // edited in PRIMZEE Admin (colours and options, categories)
  // The coupon chosen in Admin › Settings › Website, on the Offers page too.
  const offer = view === "offers" ? (config.home_offer ?? null) : null;
  const offerValue =
    offer?.promotion_type === "percentage"
      ? `${Number(offer.discount_value)}%`
      : money(offer?.discount_value ?? 0, lang);
  const price = {
    min: Math.floor(Number(filters.price_min ?? 0) / 5) * 5,
    max: Math.ceil(Number(filters.price_max ?? 0) / 5) * 5,
  };

  return (
    <>
      <section className="pagehead wrap">
        <Crumbs
          label={d.common.shop}
          items={[
            { label: d.common.home, href: `/${lang}` },
            { label: d.common.shop, href: facet ? `/${lang}/shop` : undefined },
            ...(facet ? [{ label: view ? title : (family?.value_label ?? wear?.value_label ?? "") }] : []),
          ]}
        />
        <div className="pagehead__row">
          <h1 className="title title--xl">{title}</h1>
          {lede && <p className="lede">{lede}</p>}
        </div>
        {offer && (
          <div className="offerstrip on-dark">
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
          const wearCodes = wears.map((w) => w.value);
          const state = parseShop(facet, params, wearCodes);
          const attributes: Record<string, string> = {};
          if (state.family) attributes.color_family = state.family;
          if (state.wear && wearCodes.includes(state.wear)) attributes.replacement_schedule = state.wear;
          if (state.effect) attributes.effect_intensity = state.effect;
          if (state.dark) attributes.suits_dark_eyes = "true";
          if (state.power) attributes.lens_power = state.power;
          const sort = (Object.keys(d.shop.sort).includes(state.sort ?? "") ? state.sort : "featured") as "featured";
          const { results, count } = await getProducts(lang, {
            attributes,
            q: state.q,
            sort,
            price_max: state.max,
            on_sale: state.view === "offers" || undefined,
            page_size: 48, // ponytail: one page until the catalogue passes 48
          });
          return (
            <>
              <ShopBar
                lang={lang}
                d={d.shop}
                state={state}
                count={count}
                styles={{ one: d.common.style, many: d.common.styles }}
                families={families}
                wears={wears}
                effects={options("effect_intensity")}
                powers={options("lens_power")}
                names={{
                  wear: name("replacement_schedule"),
                  effect: name("effect_intensity"),
                  power: name("lens_power"),
                }}
                darkLabel={options("suits_dark_eyes").length ? name("suits_dark_eyes") : undefined}
                price={price}
              />
              <div className="wrap section-sm">
                <div className="grid" id="shopgrid">
                  {results.length ? (
                    <ProductGrid products={results} d={d} />
                  ) : (
                    <>
                      {/* A search that found nothing is demand the shop missed (Analytics); not filters alone. */}
                      {state.q && <CountOnce event="search_empty" />}
                      <EmptyState
                        eyebrow={d.shop.emptyEyebrow}
                        title={d.shop.emptyTitle}
                        text={d.shop.emptyText}
                        action={
                          <Link className="btn btn--ghost" href={`/${lang}/shop${view ? `/${view}` : ""}`}>
                            {d.shop.clear} <Icon name="arrow" size={16} />
                          </Link>
                        }
                      />
                    </>
                  )}
                </div>
              </div>
              <Reveals />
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
