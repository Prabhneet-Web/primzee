"use client";

import Link from "next/link";
import { useState } from "react";

import type { Dictionary } from "@/app/[lang]/dictionaries";
import { ProductCard, type CardStrings } from "@/components/ProductCard";
import { Icon, Reveal } from "@/components/ui";
import type { Locale, ProductCard as Product } from "@/lib/api";
import { attr } from "@/lib/attributes";
import { t } from "@/lib/format";

export function Bestsellers({
  lang,
  d,
  cards,
  products,
  wears,
}: {
  lang: Locale;
  d: Dictionary["home"];
  cards: CardStrings;
  products: Product[];
  wears: { value: string; label: string }[]; // the catalogue's wear options (daily, monthly…)
}) {
  const [tab, setTab] = useState("all");
  const shown =
    tab === "all"
      ? products.slice(0, 8)
      : products.filter((p) => attr(p.attributes, "replacement_schedule")?.value === tab);
  const tabs: [string, string][] = [["all", d.tabAll], ...wears.map((w): [string, string] => [w.value, w.label])];
  const wear = wears.find((w) => w.value === tab);
  const cta = wear ? t(d.bestCtaWear, { wear: lang === "ar" ? wear.label : wear.label.toLowerCase() }) : d.bestCtaAll;
  return (
    <section className="blk best" id="best" aria-labelledby="best-t">
      <div className="wrap">
        <div className="shead">
          <div>
            <p className="eyebrow" data-reveal>
              {d.bestEyebrow}
            </p>
            <Reveal className="h2" id="best-t" text={d.bestTitle} />
          </div>
          <div
            className="seg seg--3"
            role="group"
            aria-label={d.bestTabs}
            data-reveal
            style={{ gridTemplateColumns: `repeat(${tabs.length}, auto)` }}
          >
            {tabs.map(([value, label]) => (
              <button type="button" key={value} aria-pressed={tab === value} onClick={() => setTab(value)}>
                {label}
              </button>
            ))}
          </div>
        </div>
        <div className="grid">
          {shown.map((p, i) => (
            <ProductCard key={p.product_slug} product={p} index={i} d={cards} />
          ))}
        </div>
        <div className="best__foot">
          <Link className="btn btn--ghost" href={`/${lang}/shop${tab === "all" ? "" : `/${tab}`}`}>
            {cta} <Icon name="arrow" size={16} />
          </Link>
        </div>
      </div>
    </section>
  );
}
