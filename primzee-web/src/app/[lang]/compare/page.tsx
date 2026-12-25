import type { Metadata } from "next";
import Link from "next/link";
import { Fragment, Suspense } from "react";

import { getDictionary, getLocale } from "@/app/[lang]/dictionaries";
import { CompareActions } from "@/components/CompareActions";
import { ItemPic } from "@/components/illustrations";
import { Reveals } from "@/components/Motion";
import { Crumbs, EmptyState, Icon, Rich } from "@/components/ui";
import { attr, detailLabel, familyOf, photosOf } from "@/lib/attributes";
import { getCategories, getProduct } from "@/lib/catalog";
import { listOf, money, power } from "@/lib/format";
import { Skeleton } from "@/components/Skeleton";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getDictionary()).meta.compare, robots: { index: false } };
}

export default async function Compare({ searchParams }: PageProps<"/[lang]/compare">) {
  const [lang, d] = await Promise.all([getLocale(), getDictionary()]);
  const c = d.compare;
  const several = (await getCategories(lang)).length > 1;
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
              <Rich text={several ? c.titleAny : c.title} />
            </h1>
          </div>
          <p className="lede">{c.lede}</p>
        </div>
      </section>
      <Suspense
        fallback={
          <div className="grid--wait">
            <Skeleton shape="page" lang={lang} />
          </div>
        }
      >
        {searchParams.then(async ({ p }) => {
          const slugs = String(p ?? "")
            .split(",")
            .filter(Boolean)
            .slice(0, 2);
          const products = (await Promise.all(slugs.map((slug) => getProduct(lang, slug)))).filter((x) => x !== null);
          const kind = products[0]?.product_kind;
          if (products.length < 2 || products[1].product_kind !== kind)
            // two of a kind, as the tray asks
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
          const joined = (values: string[]) => listOf(lang, values) || "–";
          const range = (i: number) => {
            const ps = products[i].variants[0]?.skus.map((s) => Number(s.attributes.lens_power)) ?? [];
            return ps.length ? `${power(String(Math.max(...ps)))} … ${power(String(Math.min(...ps)))}` : "";
          };
          // The thing itself; a lens is drawn in its shade.
          const photo = (p: (typeof products)[number]) => {
            const photos = photosOf(p, p.variants[0]?.variant_code);
            return (photos.find((m) => m.media_role === "packshot") ?? photos[0])?.media_url;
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
                      <ItemPic
                        kind={kind}
                        hex={product.variants[0]?.color_hex || "#888888"}
                        image={photo(product)}
                        size={360}
                      />
                    </Link>
                    <h2>
                      {products[0].brand_name !== products[1].brand_name && (
                        <span className="brandtag">{product.brand_name}</span>
                      )}
                      {product.product_name}
                    </h2>
                    <span className="price">{money(product.price_from, lang)}</span>
                  </div>
                ))}
                {kind === "lenses" ? (
                  <>
                    {row(
                      c.family,
                      (i) => (products[i].variants[0] && familyOf(products[i].variants[0])?.value_label) || "",
                    )}
                    {row(c.shades, (i) => products[i].variants.map((v) => v.variant_name).join(", "))}
                    {row(c.wear, (i) => attr(products[i].attributes, "replacement_schedule")?.value_label ?? "")}
                    {row(c.effect, (i) => attr(products[i].attributes, "effect_intensity")?.value_label ?? "")}
                    {row(c.powers, range)}
                  </>
                ) : (
                  <>
                    {/* Every detail either one has, then the sizes (or curls and lengths) each comes in. */}
                    {[
                      ...new Map(
                        products.flatMap((p) =>
                          p.attributes
                            .filter((a) => a.attribute_code !== "merch_badge")
                            .map((a) => [a.attribute_code, a.attribute_name]),
                        ),
                      ),
                    ].map(([code, name]) => (
                      <Fragment key={code}>
                        {row(name, (i) =>
                          joined(
                            products[i].attributes.flatMap((a) => (a.attribute_code === code ? a.value_label : [])),
                          ),
                        )}
                      </Fragment>
                    ))}
                    {products[0].item_details
                      .filter((x) => x.is_choice)
                      .map((x) => (
                        <Fragment key={x.attribute_code}>
                          {row(x.attribute_name, (i) =>
                            joined(
                              products[i].item_details
                                .find((y) => y.attribute_code === x.attribute_code)
                                ?.values.map((v) => detailLabel(d.pdp, x.attribute_code, v)) ?? [],
                            ),
                          )}
                        </Fragment>
                      ))}
                  </>
                )}
                {row(c.character, (i) => products[i].short_description)}
                <div className="cmp__k" />
                {products.map((product) => (
                  <CompareActions
                    key={product.product_slug}
                    lang={lang}
                    slug={product.product_slug}
                    hex={product.variants[0]?.color_hex ?? "#888888"}
                    choose={kind === "lenses" ? c.choose : c.chooseAny}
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
