"use client";

import Link from "next/link";
import { useEffect, useRef, useSyncExternalStore, type ReactNode } from "react";

import type { Dictionary } from "@/app/[lang]/dictionaries";
import type { ProductCard as Product } from "@/lib/api";
import { plural } from "@/lib/format";

import { Reveals } from "./Motion";
import type { CardStrings } from "./ProductCard";
import { ProductGrid } from "./ProductGrid";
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
  const title = useRef<HTMLHeadingElement>(null),
    had = useRef(0);
  useEffect(() => {
    // The heart she pressed is gone with its card: a keyboard or screen reader goes on from the title (as in the bag).
    if (saved.length < had.current && document.activeElement === document.body)
      title.current?.focus({ preventScroll: true });
    had.current = saved.length;
  }, [saved.length]);
  const w = d.wishlist;
  return (
    <>
      <section className="pagehead wrap">
        {crumbs}
        <div className="pagehead__row">
          <h1 className="h-lg" ref={title} tabIndex={-1}>
            <Rich text={w.title} />
          </h1>
          {saved.length > 0 && <p className="muted">{plural(d.common.styles, saved.length, lang)}</p>}
        </div>
      </section>
      <div className="wrap section-sm" aria-busy={!hydrated}>
        {!hydrated ? null : saved.length ? (
          <div className="grid">
            <ProductGrid
              products={saved.map((s) => s.p)}
              shades={Object.fromEntries(saved.map((s) => [s.p.product_slug, s.shade]))}
              d={d}
            />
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
