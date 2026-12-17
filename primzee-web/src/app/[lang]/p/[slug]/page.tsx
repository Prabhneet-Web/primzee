import type { Metadata } from "next";
import { Suspense } from "react";

import { getDictionary, getLocale, type Dictionary } from "@/app/[lang]/dictionaries";
import { Reveals } from "@/components/Motion";
import { AskQuestion } from "@/components/pdp/AskQuestion";
import { ItemView, ItemViewFromUrl } from "@/components/pdp/ItemView";
import { ProductView, ProductViewFromUrl } from "@/components/pdp/ProductView";
import { ProductGrid } from "@/components/ProductGrid";
import { RecentlyViewed } from "@/components/RecentlyViewed";
import { FrameDrawing, LengthMap } from "@/components/shapes";
import { NotSold } from "@/components/shop/NotSold";
import { shopUrl } from "@/components/shop/state";
import { Crumbs, Reveal } from "@/components/ui";
import type { ProductDetail } from "@/lib/api";
import { attr, detailLabel, familyOf } from "@/lib/attributes";
import {
  CATEGORY,
  getAppConfig,
  getCategories,
  getOffMessage,
  getProduct,
  getProducts,
  getQuestions,
  getReviews,
} from "@/lib/catalog";
import { deliveryLine, hasSameDay, paymentList, sameDayPrice } from "@/lib/delivery";
import { listOf, money, power, t, whatsappLink } from "@/lib/format";
import { Skeleton } from "@/components/Skeleton";

export async function generateStaticParams() {
  const { results } = await getProducts(await getLocale(), { category: null });
  return results.map((p) => ({ slug: p.product_slug }));
}

export async function generateMetadata({ params }: PageProps<"/[lang]/p/[slug]">): Promise<Metadata> {
  const [{ slug }, lang] = await Promise.all([params, getLocale()]);
  const product = await getProduct(lang, slug);
  if (!product) {
    const title = (await getOffMessage(lang, { product: slug })) || (await getDictionary()).notFound.eyebrow;
    return { title, robots: { index: false } };
  }
  const image = product.media.find((m) => m.media_role === "packshot") ?? product.media[0];
  return {
    title: `${product.brand_name} ${product.product_name}`,
    description: product.short_description,
    alternates: { canonical: `/${lang}/p/${slug}`, languages: { en: `/en/p/${slug}`, ar: `/ar/p/${slug}` } },
    openGraph: { images: image ? [{ url: image.media_url, alt: image.alt_text }] : undefined },
  };
}

/** Schema.org Product + offers, so search results show price and availability. */
function jsonLd(product: ProductDetail, lang: string) {
  const site = process.env.NEXT_PUBLIC_SITE_URL ?? "https://primzee.com";
  return {
    "@context": "https://schema.org",
    "@type": "Product",
    name: `${product.brand_name} ${product.product_name}`,
    description: product.short_description,
    brand: { "@type": "Brand", name: product.brand_name },
    image: product.media.map((m) => new URL(m.media_url, site).toString()),
    url: `${site}/${lang}/p/${product.product_slug}`,
    offers: product.variants.flatMap((v) =>
      v.skus.slice(0, 1).map((s) => ({
        "@type": "Offer",
        sku: s.sku_code,
        price: s.price_amount,
        priceCurrency: s.currency_code,
        availability: v.in_stock ? "https://schema.org/InStock" : "https://schema.org/OutOfStock",
      })),
    ),
    ...(product.rating.count
      ? {
          aggregateRating: {
            "@type": "AggregateRating",
            ratingValue: product.rating.average,
            reviewCount: product.rating.count,
          },
        }
      : {}),
  };
}

// Known slugs are prerendered by generateStaticParams; any other slug streams in behind the fallback
// (an unknown one renders the 404 UI with robots noindex, Next's behaviour for a not-found inside a stream).
export default async function ProductPage({ params }: PageProps<"/[lang]/p/[slug]">) {
  const lang = await getLocale();
  return (
    <Suspense fallback={<Skeleton shape="pdp" lang={lang} />}>
      {params.then(({ slug }) => (
        <Product slug={slug} />
      ))}
    </Suspense>
  );
}

/** A lens's power range, base curve, diameter and shades, under its details. */
function lensSpecs(d: Dictionary, product: ProductDetail): [string, string][] {
  const first = product.variants[0];
  const powers = first?.skus.map((s) => Number(s.attributes.lens_power)).filter((n) => !Number.isNaN(n)) ?? [];
  const range = `${power(String(Math.max(...powers)))} … ${power(String(Math.min(...powers)))}`;
  return [
    ...(powers.length ? [[d.pdp.power, range] as [string, string]] : []),
    ...Object.entries(first?.skus[0]?.attributes ?? {})
      .filter(([code]) => code !== "lens_power")
      .map(([code, value]): [string, string] => [
        { base_curve: "BC", lens_diameter: "DIA", pack_quantity: d.pdp.boxes }[code] ?? code,
        value,
      ]),
    [d.pdp.shade, product.variants.map((v) => v.variant_name).join(", ")],
  ];
}

const FRAME_LETTERS: Record<string, string> = {
  frame_lens_width: "A",
  frame_bridge: "B",
  frame_temple: "C",
  frame_lens_height: "D",
  frame_total_width: "E",
};
const LASH_MAP = ["lash_inner_length", "lash_center_length", "lash_outer_length"];

async function Product({ slug }: { slug: string }) {
  const [lang, d] = await Promise.all([getLocale(), getDictionary()]);
  const product = await getProduct(lang, slug);
  if (!product) return <NotSold where={{ product: slug }} />;
  const { category, product_kind: kind } = product;
  const [config, reviews, questions, { results: all }, categories] = await Promise.all([
    getAppConfig(lang),
    getReviews(lang, slug),
    getQuestions(lang, slug),
    getProducts(lang, { category: category.category_slug }),
    getCategories(lang),
  ]);

  const first = product.variants[0];
  const family = first && familyOf(first);
  // More of the same: a lens in this colour family, a frame of this shape, a lash in this style first.
  const alike = (p: (typeof all)[number]) =>
    family
      ? Number(p.variants.some((v) => familyOf(v)?.value === family.value))
      : product.highlights.filter((code) => {
          const value = attr(product.attributes, code)?.value;
          return value && attr(p.attributes, code)?.value === value;
        }).length;
  const related = all
    .filter((p) => p.product_slug !== slug)
    .sort((a, b) => alike(b) - alike(a))
    .slice(0, 4);
  const lengths = LASH_MAP.map((code) => attr(product.attributes, code));
  const lengthMap = lengths.every((l) => l) ? (lengths.map((l) => Number(l!.value)) as [number, number, number]) : null;
  // One row per detail; one that can hold several answers (occasions, what's in the box) lists them.
  const facts = new Map<string, string[]>();
  for (const a of product.attributes)
    if (a.attribute_code !== "merch_badge" && !(lengthMap && LASH_MAP.includes(a.attribute_code)))
      facts.set(a.attribute_name, [...(facts.get(a.attribute_name) ?? []), a.value_label]);
  const specs: [string, string][] = [
    ...[...facts].map(([name, values]): [string, string] => [name, listOf(lang, values)]),
    ...(kind === "lenses"
      ? lensSpecs(d, product)
      : kind === "glasses" // measured in the size table
        ? []
        : product.item_details.map((i): [string, string] => [
            i.attribute_name,
            listOf(
              lang,
              i.values.map((v) => detailLabel(d.pdp, i.attribute_code, v)),
            ),
          ])),
    ...(kind !== "lenses" && product.variants.length > 1
      ? [
          [
            kind === "glasses" ? d.pdp.frameColour : d.pdp.version,
            listOf(
              lang,
              product.variants.map((v) => v.variant_name),
            ),
          ] as [string, string],
        ]
      : []),
  ];
  const sizes = kind === "glasses" ? (first?.skus ?? []) : [];
  const measured = product.item_details.filter((i) => sizes.some((s) => s.attributes[i.attribute_code]));
  const care = { lenses: d.pdp.careText, glasses: d.pdp.careGlasses, lashes: d.pdp.careLashes, general: "" }[kind];

  const details = (
    <div className="acc">
      <details open>
        <summary>{d.pdp.details}</summary>
        <div className="acc__body">
          <p>{product.long_description || product.short_description}</p>
          {category.safety_note && <p className="note">{category.safety_note}</p>}
        </div>
      </details>
      {sizes.length > 0 && (
        <details>
          <summary>{d.pdp.measures}</summary>
          <div className="acc__body">
            <FrameDrawing letters={measured.map((m) => FRAME_LETTERS[m.attribute_code])} />
            <div className="sizes">
              <table>
                <thead>
                  <tr>
                    <th scope="col">{d.pdp.size}</th>
                    {sizes.map((s) => (
                      <th scope="col" key={s.sku_code}>
                        <bdi>{s.item_label}</bdi>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {measured.map((m) => (
                    <tr key={m.attribute_code}>
                      <th scope="row">
                        {FRAME_LETTERS[m.attribute_code] && <b>{FRAME_LETTERS[m.attribute_code]} </b>}
                        {m.attribute_name}
                      </th>
                      {sizes.map((s) => (
                        <td key={s.sku_code}>
                          <bdi>
                            {m.values.find((v) => v.value === s.attributes[m.attribute_code])?.value_label ?? "–"}
                          </bdi>
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </details>
      )}
      {lengthMap && (
        <details>
          <summary>{d.pdp.lengthMap}</summary>
          <div className="acc__body">
            <LengthMap lengths={lengthMap} />
            <dl className="lashmap__key">
              {lengths.map((l) => (
                <div key={l!.attribute_code}>
                  <dt>{l!.attribute_name}</dt>
                  <dd>
                    <bdi>{l!.value_label}</bdi>
                  </dd>
                </div>
              ))}
            </dl>
          </div>
        </details>
      )}
      <details>
        <summary>{d.pdp.specs}</summary>
        <div className="acc__body">
          <dl className="specs">
            {specs.map(([k, v]) => (
              <div key={k} style={{ display: "contents" }}>
                <dt>{k}</dt>
                <dd>{v}</dd>
              </div>
            ))}
          </dl>
        </div>
      </details>
      {care && (
        <details>
          <summary>{kind === "lashes" ? d.pdp.careLashesTitle : d.pdp.care}</summary>
          <div className="acc__body">
            <p>{care}</p>
          </div>
        </details>
      )}
      <details>
        <summary>{d.pdp.delivery}</summary>
        <div className="acc__body">
          <ul>
            {config.delivery_options.map((o) => (
              <li key={o.method_code}>
                {t(d.pdp.optionLine, {
                  name: o.method_name,
                  price: Number(o.amount) ? money(o.amount, lang) : d.checkout.free,
                  days:
                    o.days_max === 0
                      ? d.pdp.sameDayShort
                      : o.days_max === 1
                        ? d.checkout.nextDay
                        : t(d.checkout.days, { min: o.days_min, max: o.days_max }),
                })}
                {o.free_from && Number(o.amount)
                  ? ` · ${t(d.pdp.freeOverShort, { amount: money(o.free_from, lang) })}`
                  : ""}
              </li>
            ))}
          </ul>
          <p>
            {kind === "lenses"
              ? t(d.pdp.returnsText, { days: config.return_window_days })
              : `${t(d.pdp.returnsDays, { days: config.return_window_days })} ${category.return_condition}`}
          </p>
        </div>
      </details>
      <details>
        <summary>
          {d.pdp.reviews} ({product.rating.count})
        </summary>
        <div className="acc__body">
          {reviews.results.length ? (
            reviews.results.map((r, i) => (
              <figure key={i} className="review">
                <p aria-label={`${r.rating} / 5`}>
                  {"★".repeat(r.rating)}
                  {"☆".repeat(5 - r.rating)}
                </p>
                {r.review_title && <b>{r.review_title}</b>}
                <blockquote>
                  <p>{r.review_body}</p>
                </blockquote>
                <figcaption className="note">
                  {r.reviewer_name}
                  {r.verified_purchase ? ` · ${d.pdp.verified}` : ""}
                </figcaption>
              </figure>
            ))
          ) : (
            <p className="note">{d.pdp.noReviews}</p>
          )}
        </div>
      </details>
      <details>
        <summary>
          {d.pdp.questions} ({questions.count})
        </summary>
        <div className="acc__body">
          {questions.results.length ? (
            questions.results.map((q, i) => (
              <figure key={i} className="review">
                <b>{q.question_text}</b>
                <blockquote>
                  <p>{q.answer_text}</p>
                </blockquote>
                <figcaption className="note">
                  {q.asker_name ? `${t(d.pdp.askedBy, { name: q.asker_name })} · ` : ""}
                  {d.pdp.answeredBy}
                </figcaption>
              </figure>
            ))
          ) : (
            <p className="note">{d.pdp.noQuestions}</p>
          )}
          <AskQuestion lang={lang} slug={slug} d={d} />
        </div>
      </details>
    </div>
  );
  // Promises only what staff have set: same day while that option is on, the real delivery price, the payments on.
  const delivery = deliveryLine(d, lang, config.delivery_options);
  const assure = [
    ...(hasSameDay(config.delivery_options)
      ? [
          {
            icon: "truck" as const,
            text: t(d.pdp.sameDay, {
              time: config.same_day_cutoff,
              price: sameDayPrice(d, lang, config.delivery_options),
            }),
          },
        ]
      : []),
    ...(delivery ? [{ icon: "truck" as const, text: delivery }] : []),
    { icon: "shield" as const, text: t(d.pdp.secure, { methods: paymentList(d, lang, config.payment_methods) }) },
    // "Which shade on dark brown eyes?": asked on WhatsApp, the way shoppers here ask (shown once a number is set).
    ...(config.support_whatsapp
      ? [
          {
            icon: "chat" as const,
            text: d.info.whatsapp,
            href: whatsappLink(config.support_whatsapp, t(d.common.whatsappAbout, { about: product.product_name })),
          },
        ]
      : []),
  ];
  const view = { lang, d, product, assure, details };
  const several = categories.length > 1;
  const shelf = shopUrl(lang, {
    category: category.category_slug === CATEGORY ? undefined : category.category_slug,
    pick: {},
  });

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd(product, lang)).replace(/</g, "\\u003c") }}
      />
      <div className="wrap pagehead" style={{ paddingBottom: 0 }}>
        <Crumbs
          label={d.common.shop}
          items={[
            { label: d.common.home, href: `/${lang}` },
            { label: several ? category.category_name : d.common.shop, href: shelf },
            ...(family ? [{ label: family.value_label, href: `/${lang}/shop/${family.value}` }] : []),
            { label: product.product_name },
          ]}
        />
      </div>
      {kind === "lenses" ? (
        <Suspense fallback={<ProductView {...view} />}>
          <ProductViewFromUrl {...view} />
        </Suspense>
      ) : (
        <Suspense fallback={<ItemView {...view} />}>
          <ItemViewFromUrl {...view} />
        </Suspense>
      )}
      {related.length > 0 && (
        <section className="section section--alt">
          <div className="wrap">
            <div className="shead">
              <div>
                <p className="eyebrow" data-reveal>
                  {d.pdp.moreEyebrow}
                </p>
                <Reveal className="h2" text={kind === "lenses" ? d.pdp.moreTitle : d.pdp.moreLike} />
              </div>
            </div>
            <div className="grid">
              <ProductGrid products={related} d={d} />
            </div>
          </div>
        </section>
      )}
      <RecentlyViewed d={d} exclude={slug} />
      <Reveals />
    </>
  );
}
