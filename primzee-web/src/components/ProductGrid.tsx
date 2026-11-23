"use client";

import type { ProductCard as Product } from "@/lib/api";

import { ProductCard, type CardStrings } from "./ProductCard";

/** Server pages pass data; the cards (client) own shade, wishlist and compare state. */
export function ProductGrid({ products, d }: { products: Product[]; d: CardStrings }) {
  return (
    <>
      {products.map((p, i) => (
        <ProductCard key={p.product_slug} product={p} index={i} d={d} />
      ))}
    </>
  );
}
