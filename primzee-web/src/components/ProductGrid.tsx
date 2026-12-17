"use client";

import type { ProductCard as Product } from "@/lib/api";

import { ProductCard, type CardStrings } from "./ProductCard";
import { fits, type ShopState } from "./shop/state";

/** Server pages pass data; the cards (client) own shade, wishlist and compare state. With the shop's filters (`pick`),
 *  each card starts on a shade that fits them. */
export function ProductGrid({ products, d, pick }: { products: Product[]; d: CardStrings; pick?: ShopState["pick"] }) {
  return (
    <>
      {products.map((p, i) => {
        const shade = pick && p.variants.find((v) => fits(pick, v))?.variant_code;
        return <ProductCard key={`${p.product_slug} ${shade}`} product={p} index={i} d={d} shade={shade} />;
      })}
    </>
  );
}
