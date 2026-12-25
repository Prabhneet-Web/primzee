"use client";

import { useEffect, useState } from "react";

import type { Dictionary } from "@/app/[lang]/dictionaries";
import type { ProductCard as Product } from "@/lib/api";
import { client } from "@/lib/client";

import { ProductGrid } from "./ProductGrid";
import { useShop } from "./providers";
import type { CardStrings } from "./ProductCard";

/**
 * Products this browser opened lately (kept in localStorage, newest first). Rendered last on the page, so it
 * appears without pushing anything the shopper is looking at.
 */
export function RecentlyViewed({ d, exclude = "" }: { d: CardStrings & Pick<Dictionary, "recent">; exclude?: string }) {
  const { recent, clearRecent } = useShop();
  const slugs = recent.filter((s) => s !== exclude).slice(0, 4);
  const key = slugs.join(",");
  const [loaded, setLoaded] = useState<{ key: string; products: Product[] }>({ key: "", products: [] });

  useEffect(() => {
    if (!key) return;
    let alive = true;
    void client.GET("/api/v1/store/products", { params: { query: { slugs: key } } }).then(({ data }) => {
      const found = new Map((data?.results ?? []).map((p) => [p.product_slug, p]));
      if (alive) setLoaded({ key, products: key.split(",").flatMap((s) => found.get(s) ?? []) }); // newest first
    });
    return () => {
      alive = false;
    };
  }, [key]);

  const products = loaded.key === key ? loaded.products : [];
  if (!products.length) return null;
  return (
    <section className="section recent" aria-labelledby="recent-t">
      <div className="wrap">
        <div className="shead">
          <div>
            <p className="eyebrow">{d.recent.eyebrow}</p>
            <h2 className="h2" id="recent-t">
              {d.recent.title}
            </h2>
          </div>
          <button type="button" className="textbtn" onClick={clearRecent}>
            {d.recent.clear}
          </button>
        </div>
        <div className="grid grid--four">
          <ProductGrid products={products} d={d} />
        </div>
      </div>
    </section>
  );
}
