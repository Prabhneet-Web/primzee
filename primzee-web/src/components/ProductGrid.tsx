"use client";

import type { ProductCard as Product } from "@/lib/api";

import { ProductCard, saysOf, type CardStrings } from "./ProductCard";
import { useShop } from "./providers";
import { fits, type ShopState } from "./shop/state";

/** Server pages pass data; the cards (client) own shade, wishlist and compare state. With the shop's filters (`pick`),
 *  each card starts on a shade that fits them; `shades` names each product's own (the wishlist). */
export function ProductGrid({
  products,
  d,
  pick,
  shades,
}: {
  products: Product[];
  d: CardStrings;
  pick?: ShopState["pick"];
  shades?: Record<string, string>;
}) {
  const { lang } = useShop();
  const says = saysOf(products, lang, d);
  return (
    <>
      {products.map((p, i) => {
        const shade = shades?.[p.product_slug] ?? (pick && p.variants.find((v) => fits(pick, v))?.variant_code);
        return (
          <ProductCard key={`${p.product_slug} ${shade}`} product={p} index={i} d={d} shade={shade} {...says[i]} />
        );
      })}
    </>
  );
}
