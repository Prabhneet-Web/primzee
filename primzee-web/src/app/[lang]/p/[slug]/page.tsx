import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { getDictionary, getLocale } from "@/app/[lang]/dictionaries";
import { Reveals } from "@/components/Motion";
import { AskQuestion } from "@/components/pdp/AskQuestion";
import { ProductView, ProductViewFromUrl } from "@/components/pdp/ProductView";
import { ProductGrid } from "@/components/ProductGrid";
import { RecentlyViewed } from "@/components/RecentlyViewed";
import { Crumbs, Reveal } from "@/components/ui";
import type { ProductDetail } from "@/lib/api";
import { familyOf } from "@/lib/attributes";
import { getAppConfig, getProduct, getProducts, getQuestions, getReviews } from "@/lib/catalog";
import { deliveryLine, hasSameDay, paymentList, sameDayPrice } from "@/lib/delivery";
import { money, power, t, whatsappLink } from "@/lib/format";
import { Skeleton } from "@/components/Skeleton";

export async function generateStaticParams() {
  const { results } = await getProducts(await getLocale());
  return results.map((p) => ({ slug: p.product_slug }));
}

export async function generateMetadata({ params }: PageProps<"/[lang]/p/[slug]">): Promise<Metadata> {
  const [{ slug }, lang] = await Promise.all([params, getLocale()]);
  const product = await getProduct(lang, slug);
  if (!product) return {};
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
  const [product, config, reviews, questions, { results: all }] = await Promise.all([
    getProduct(lang, slug),
    getAppConfig(lang),
    getReviews(lang, slug),
    getQuestions(lang, slug),
    getProducts(lang),
  ]);
  if (!product) notFound();

  const first = product.variants[0];
  const family = first && familyOf(first);
  const related = all
    .filter((p) => p.product_slug !== slug)
    .sort(
      (a, b) =>
        Number(b.variants.some((v) => familyOf(v)?.value === family?.value)) -
        Number(a.variants.some((v) => familyOf(v)?.value === family?.value)),
    )
    .slice(0, 4);
  const powers = first?.skus.map((s) => Number(s.attributes.lens_power)).filter((n) => !Number.isNaN(n)) ?? [];
  const skuSpecs = first?.skus[0];
  const specs: [string, string][] = [
    ...product.attributes
      .filter((a) => a.attribute_code !== "merch_badge")
      .map((a): [string, string] => [a.attribute_name, a.value_label]),
    ...(powers.length
      ? [
          [d.pdp.power, `${power(String(Math.max(...powers)))} … ${power(String(Math.min(...powers)))}`] as [
            string,
            string,
          ],
        ]
      : []),
    ...(skuSpecs
      ? Object.entries(skuSpecs.attributes)
          .filter(([code]) => code !== "lens_power")
          .map(([code, value]): [string, string] => [
            { base_curve: "BC", lens_diameter: "DIA", pack_quantity: d.pdp.boxes }[code] ?? code,
            value,
          ])
      : []),
    [d.pdp.shade, product.variants.map((v) => v.variant_name).join(", ")],
  ];

  const details = (
    <div className="acc">
      <details open>
        <summary>{d.pdp.details}</summary>
        <div className="acc__body">
          <p>{product.long_description || product.short_description}</p>
          <p className="note">{d.pdp.medical}</p>
        </div>
      </details>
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
      <details>
        <summary>{d.pdp.care}</summary>
        <div className="acc__body">
          <p>{d.pdp.careText}</p>
        </div>
      </details>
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
          <p>{t(d.pdp.returnsText, { days: config.return_window_days })}</p>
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
            { label: d.common.shop, href: `/${lang}/shop` },
            ...(family ? [{ label: family.value_label, href: `/${lang}/shop/${family.value}` }] : []),
            { label: product.product_name },
          ]}
        />
      </div>
      <Suspense fallback={<ProductView {...view} />}>
        <ProductViewFromUrl {...view} />
      </Suspense>
      <section className="section section--alt">
        <div className="wrap">
          <div className="shead">
            <div>
              <p className="eyebrow" data-reveal>
                {d.pdp.moreEyebrow}
              </p>
              <Reveal className="h2" text={d.pdp.moreTitle} />
            </div>
          </div>
          <div className="grid">
            <ProductGrid products={related} d={d} />
          </div>
        </div>
      </section>
      <RecentlyViewed d={d} exclude={slug} />
      <Reveals />
    </>
  );
}
