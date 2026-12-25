import type { Metadata } from "next";
import { Suspense } from "react";

import { getDictionary, getLocale } from "@/app/[lang]/dictionaries";
import { Reveals } from "@/components/Motion";
import { AskQuestion } from "@/components/pdp/AskQuestion";
import { ItemView, ItemViewFromUrl } from "@/components/pdp/ItemView";
import { factOf, Facts, frameSizes, lashLengths, lensAcross, type Fact } from "@/components/pdp/Measures";
import { ProductView, ProductViewFromUrl } from "@/components/pdp/ProductView";
import { ProductGrid } from "@/components/ProductGrid";
import { RecentlyViewed } from "@/components/RecentlyViewed";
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
import { listOf, money, t, whatsappLink } from "@/lib/format";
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
  // What the drawing beside them says already, and what the card has: not again.
  const said = [
    "merch_badge",
    ...(kind === "lenses" && lensAcross(product) ? ["lens_diameter"] : []),
    ...(kind === "lashes" ? lashLengths(product).map((l) => l.attribute_code) : []),
    ...(kind === "glasses" && first?.skus[0] && frameSizes(product, first.skus[0]).length ? ["frame_fit"] : []),
  ];
  // One fact per detail, what Admin highlights first; one that can hold several answers (occasions) lists them.
  const answers = Map.groupBy(product.attributes, (a) => a.attribute_code);
  const facts: Fact[] = [...new Set([...product.highlights, ...answers.keys()])]
    .filter((code) => answers.has(code) && !said.includes(code))
    .flatMap((code) =>
      factOf(product, code).map((f) => ({
        ...f,
        value: listOf(
          lang,
          answers.get(code)!.map((a) => a.value_label),
        ),
      })),
    );
  // Then what all its items share: a lens's base curve. What they differ by is chosen above, a lash's only curl stands
  // there too, and a frame's size is drawn.
  if (kind !== "glasses")
    for (const i of product.item_details)
      if (i.values.length === 1 && !said.includes(i.attribute_code) && !(kind === "lashes" && i.is_choice))
        facts.push({ name: i.attribute_name, value: detailLabel(d.pdp, i.attribute_code, i.values[0]) });
  const glance = facts.length > 10 ? 8 : facts.length; // a long list goes on in a fold
  const sizes = kind === "glasses" ? (first?.skus ?? []) : [];
  const measured = product.item_details.filter((i) => sizes.some((s) => s.attributes[i.attribute_code]));
  const care = { lenses: d.pdp.careText, glasses: d.pdp.careGlasses, lashes: d.pdp.careLashes, general: "" }[kind];

  // What it is: beside the button. The rest of its story is below, across the page.
  const details = (
    <div className="about">
      <p className={product.long_description ? undefined : "about__again"}>
        {product.long_description || product.short_description}
      </p>
      {category.safety_note && <p className="note">{category.safety_note}</p>}
      {kind === "lenses" && <p className="note">{d.pdp.renderNote}</p>}
    </div>
  );
  const folds = (
    <div className="acc">
      {(facts.length > glance || sizes.length > 1) && (
        <details>
          <summary>{d.pdp.specs}</summary>
          <div className="acc__body">
            <Facts items={facts.slice(glance)} />
            {sizes.length > 1 && (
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
                        <th scope="row">{m.attribute_name}</th>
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
            )}
          </div>
        </details>
      )}
      {care && (
        <details>
          <summary>{kind === "lashes" ? d.pdp.careLashesTitle : d.pdp.care}</summary>
          <div className="acc__body">
            <p>{care}</p>
          </div>
        </details>
      )}
      {/* open beside a frame's two drawings, which are higher than its few facts */}
      <details open={kind === "glasses"}>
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
          {d.pdp.reviews}
          {product.rating.count > 0 && ` (${product.rating.count})`}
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
          {d.pdp.questions}
          {questions.count > 0 && ` (${questions.count})`}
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
  const story = (
    <div className="madeof">
      <h2 className="h2">{d.pdp.details}</h2>
      <Facts items={facts.slice(0, glance)} />
      {folds}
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
      <div className="wrap pagehead pagehead--pdp">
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
        <Suspense fallback={<ProductView {...view} story={story} />}>
          <ProductViewFromUrl {...view} story={story} />
        </Suspense>
      ) : (
        <Suspense fallback={<ItemView {...view} story={story} />}>
          <ItemViewFromUrl {...view} story={story} />
        </Suspense>
      )}
      {related.length > 0 && (
        <section className="section">
          <div className="wrap">
            <div className="shead">
              <Reveal className="h2" text={kind === "lenses" ? d.pdp.moreTitle : d.pdp.moreLike} />
            </div>
            <div className={`grid grid--four${kind === "lenses" ? "" : " grid--square"}`}>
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
