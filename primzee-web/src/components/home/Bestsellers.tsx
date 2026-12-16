"use client";

import Link from "next/link";
import { useState } from "react";

import { ProductCard, type CardStrings } from "@/components/ProductCard";
import { Icon, Reveal } from "@/components/ui";
import type { ProductCard as Product } from "@/lib/api";

/** One tab: everything, a wear (daily, monthly…) while the shop sells only Lenses, or a category. */
export type BestTab = { value: string; label: string; products: Product[]; href: string; cta: string };

export function Bestsellers({
  cards,
  eyebrow,
  title,
  label,
  tabs,
}: {
  cards: CardStrings;
  eyebrow: string;
  title: string;
  label: string; // what the tabs filter by, read aloud
  tabs: BestTab[];
}) {
  const [tab, setTab] = useState("all");
  const shown = tabs.find((t) => t.value === tab) ?? tabs[0];
  return (
    <section className="blk best" id="best" aria-labelledby="best-t">
      <div className="wrap">
        <div className="shead">
          <div>
            <p className="eyebrow" data-reveal>
              {eyebrow}
            </p>
            <Reveal className="h2" id="best-t" text={title} />
          </div>
          <div
            className={`seg seg--3${tabs.length > 3 ? " seg--tabs" : ""}`}
            role="group"
            aria-label={label}
            data-reveal
            style={{ gridTemplateColumns: `repeat(${tabs.length}, auto)` }}
          >
            {tabs.map(({ value, label }) => (
              <button type="button" key={value} aria-pressed={shown.value === value} onClick={() => setTab(value)}>
                {label}
              </button>
            ))}
          </div>
        </div>
        <div className="grid">
          {shown.products.map((p, i) => (
            <ProductCard key={p.product_slug} product={p} index={i} d={cards} />
          ))}
        </div>
        <div className="best__foot">
          <Link className="btn btn--ghost" href={shown.href}>
            {shown.cta} <Icon name="arrow" size={16} />
          </Link>
        </div>
      </div>
    </section>
  );
}
