"use client";

import { useEffect, useRef } from "react";

import { ProductCard, saysOf, type CardStrings } from "@/components/ProductCard";
import { useShop } from "@/components/providers";
import type { ProductCard as Product } from "@/lib/api";

import { largeCards, PAGE } from "./rhythm";
import { fits, type ShopState } from "./state";

/** A frame or lash that's large shows its worn photo (globals.css), sharp enough for that: the `sizes` where a list has
 *  that many columns. `wide`: a list of only frames or lashes, never more than three. */
const wornAt = (columns: string, wide: boolean) =>
  (columns.includes("2") ? "(max-width: 760px) 120vw, " : "") +
  (columns.includes("3") ? `(min-width: 761px)${wide ? "" : " and (max-width: 1180px)"} 75vw, ` : "") +
  (columns.includes("4") && !wide ? "(min-width: 1181px) 75vw, " : "");

/** The list. Now and then a card is two columns wide; which ones depends on how many columns there are, so each card
 *  carries the widths it's large at (data-large, globals.css). Page by page: what's on screen stays put when more
 *  arrives. Each card starts on a shade that fits the filters (`pick`). The first card of each further page has an id
 *  (p2, p3…) for "Show more" to point at. */
export function ShopGrid({
  products,
  d,
  pick,
  wide,
}: {
  products: Product[];
  d: CardStrings;
  pick: ShopState["pick"];
  wide: boolean;
}) {
  const { lang } = useShop();
  // The last "Show more" goes away under her: her place is then the first of the products it brought.
  const before = useRef(products);
  useEffect(() => {
    const had = before.current;
    before.current = products;
    if (products.length <= had.length || had.some((p, i) => p.product_slug !== products[i].product_slug)) return;
    // The address's #p2 was for a whole page load: left there, Back from a product goes to it, not to where she was.
    if (location.hash) history.replaceState(null, "", location.pathname + location.search);
    if (document.activeElement === document.body)
      [...document.querySelectorAll<HTMLElement>(`#p${had.length / PAGE + 1} a`)]
        .find((a) => a.offsetParent) // not the one of a list Next keeps hidden
        ?.focus({ preventScroll: true });
  }, [products]);
  const says = saysOf(products, lang, d);
  const large = products.map(() => "");
  for (let page = 0; page < products.length; page += PAGE)
    for (const columns of [2, 3, 4])
      for (const i of largeCards(Math.min(PAGE, products.length - page), columns)) large[page + i] += ` ${columns}`;
  return products.map((p, i) => {
    const shade = p.variants.find((v) => fits(pick, v))?.variant_code;
    return (
      <div className="cell" data-large={large[i].trim()} key={`${p.product_slug} ${shade}`}>
        <ProductCard
          product={p}
          index={i}
          d={d}
          shade={shade}
          {...says[i]}
          large={p.product_kind === "lenses" ? large[i] : ""}
          worn={p.product_kind === "lenses" ? "" : wornAt(large[i], wide)}
          id={i && i % PAGE === 0 ? `p${i / PAGE + 1}` : undefined}
        />
      </div>
    );
  });
}
