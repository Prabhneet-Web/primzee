import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { getDictionary, getLocale } from "@/app/[lang]/dictionaries";
import { CompareActions } from "@/components/CompareActions";
import { LensSvg } from "@/components/illustrations";
import { Reveals } from "@/components/Motion";
import { Crumbs, EmptyState, Icon, Rich } from "@/components/ui";
import { attr, familyOf } from "@/lib/attributes";
import { getProduct } from "@/lib/catalog";
import { money, power } from "@/lib/format";
import { Skeleton } from "@/components/Skeleton";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getDictionary()).meta.compare, robots: { index: false } };
}

export default async function Compare({ searchParams }: PageProps<"/[lang]/compare">) {
  const [lang, d] = await Promise.all([getLocale(), getDictionary()]);
  const c = d.compare;
  return (
    <>
      <section className="pagehead wrap">
        <Crumbs
          label={d.common.shop}
          items={[
            { label: d.common.home, href: `/${lang}` },
            { label: d.common.shop, href: `/${lang}/shop` },
            { label: d.meta.compare },
          ]}
        />
        <div className="pagehead__row">
          <div>
            <p className="eyebrow">{c.eyebrow}</p>
            <h1 className="h-lg">
              <Rich text={c.title} />
            </h1>
          </div>
          <p className="lede">{c.lede}</p>
        </div>
      </section>
      <Suspense fallback={<Skeleton shape="page" lang={lang} />}>
        {searchParams.then(async ({ p }) => {
          const slugs = String(p ?? "")
            .split(",")
            .filter(Boolean)
            .slice(0, 2);
          const products = (await Promise.all(slugs.map((slug) => getProduct(lang, slug)))).filter((x) => x !== null);
          if (products.length < 2)
            return (
              <div className="wrap section-sm">
                <EmptyState
                  eyebrow={c.emptyEyebrow}
                  title={c.emptyTitle}
                  text={c.emptyText}
                  action={
                    <Link className="btn btn--ghost" href={`/${lang}/shop`}>
                      {c.browse} <Icon name="arrow" size={16} />
                    </Link>
                  }
                />
              </div>
            );
          const row = (label: string, value: (i: number) => string) => (
            <>
              {[
                <div className="cmp__k" key="k">
                  {label}
                </div>,
                ...products.map((_, i) => <div key={i}>{value(i)}</div>),
              ]}
            </>
          );
          const range = (i: number) => {
            const ps = products[i].variants[0]?.skus.map((s) => Number(s.attributes.lens_power)) ?? [];
            return ps.length ? `${power(String(Math.max(...ps)))} … ${power(String(Math.min(...ps)))}` : "";
          };
          return (
            <div className="wrap section-sm">
              <div className="cmp">
                <div className="cmp__k" />
                {products.map((product) => (
                  <div className="cmp__head" key={product.product_slug}>
                    <Link
                      className="cmp__img"
                      href={`/${lang}/p/${product.product_slug}`}
                      aria-label={product.product_name}
                    >
                      <LensSvg hex={product.variants[0]?.color_hex ?? "#888888"} />
                    </Link>
                    <h2>
                      <span className="brandtag">{product.brand_name}</span>
                      {product.product_name}
                    </h2>
                    <span className="price">{money(product.price_from, lang)}</span>
                  </div>
                ))}
                {row(
                  c.family,
                  (i) => (products[i].variants[0] && familyOf(products[i].variants[0])?.value_label) || "",
                )}
                {row(c.shades, (i) => products[i].variants.map((v) => v.variant_name).join(", "))}
                {row(c.wear, (i) => attr(products[i].attributes, "replacement_schedule")?.value_label ?? "")}
                {row(c.effect, (i) => attr(products[i].attributes, "effect_intensity")?.value_label ?? "")}
                {row(c.powers, range)}
                {row(c.character, (i) => products[i].short_description)}
                <div className="cmp__k" />
                {products.map((product) => (
                  <CompareActions
                    key={product.product_slug}
                    lang={lang}
                    slug={product.product_slug}
                    hex={product.variants[0]?.color_hex ?? "#888888"}
                    choose={c.choose}
                    remove={c.remove}
                    others={products.filter((o) => o.product_slug !== product.product_slug).map((o) => o.product_slug)}
                  />
                ))}
              </div>
              <Reveals />
            </div>
          );
        })}
      </Suspense>
    </>
  );
}
