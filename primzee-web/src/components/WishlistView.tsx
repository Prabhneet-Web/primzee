"use client";

import Link from "next/link";
import { useSyncExternalStore, type ReactNode } from "react";

import type { Dictionary } from "@/app/[lang]/dictionaries";
import type { ProductCard as Product } from "@/lib/api";
import { t } from "@/lib/format";

import { Reveals } from "./Motion";
import { ProductCard, type CardStrings } from "./ProductCard";
import { useShop } from "./providers";
import { EmptyState, Icon, Rich } from "./ui";

const subscribe = () => () => {};

/** Saved shades live in the browser (and the account when signed in), so the list renders after hydration. */
export function WishlistView({
  products,
  d,
  crumbs,
}: {
  products: Product[];
  d: CardStrings & Pick<Dictionary, "wishlist">;
  crumbs: ReactNode;
}) {
  const { lang, wishList } = useShop();
  const hydrated = useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
  const saved = products.flatMap((p) => {
    const shade = p.variants.find((v) => wishList.includes(v.variant_code));
    return shade ? [{ p, shade: shade.variant_code }] : [];
  });
  const w = d.wishlist;
  return (
    <>
      <section className="accthead on-dark">
        <div className="wrap accthead__in">
          <div>
            {crumbs}
            <p className="eyebrow">{w.eyebrow}</p>
            <h1 className="title title--xl">
              <Rich text={w.title} />
            </h1>
            <p className="accthead__who">
              {!hydrated ? "\u00a0" : saved.length === 1 ? d.common.style : t(d.common.styles, { n: saved.length })}
            </p>
          </div>
        </div>
      </section>
      <div className="wrap section-sm" aria-busy={!hydrated}>
        {!hydrated ? null : saved.length ? (
          <div className="grid">
            {saved.map(({ p, shade }, i) => (
              <ProductCard key={p.product_slug} product={p} index={i} d={d} shade={shade} />
            ))}
            <Reveals />
          </div>
        ) : (
          <EmptyState
            eyebrow={w.emptyEyebrow}
            title={w.emptyTitle}
            text={w.emptyText}
            action={
              <Link className="btn btn--ghost" href={`/${lang}/shop`}>
                {w.explore} <Icon name="arrow" size={16} />
              </Link>
            }
          />
        )}
      </div>
    </>
  );
}
