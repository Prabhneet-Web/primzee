"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";

import { Ink } from "@/components/ink";
import { blink } from "@/components/open";
import { photoReady, type CardStrings } from "@/components/ProductCard";
import { ProductGrid } from "@/components/ProductGrid";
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
  const [show, setShow] = useState({ tab, n: 0 }); // the products on show; n: every change is a new set of cards
  const chosen = useRef(tab);
  const grid = useRef<HTMLDivElement>(null);
  const wide = useRef(0);
  const shown = tabs.find((t) => t.value === show.tab) ?? tabs[0];
  // The height kept below belongs to this width: a tablet turned on its side has fewer rows.
  useEffect(() => {
    const turned = () => {
      if (innerWidth === wide.current) return;
      wide.current = innerWidth;
      if (grid.current) grid.current.style.minHeight = "";
    };
    turned(); // or turned while she was on another page
    addEventListener("resize", turned);
    return () => removeEventListener("resize", turned);
  }, []);
  // Of the four a phone shows, those with shades come first: two cards side by side are then as tall.
  const four = shown.products.slice(0, 4).toSorted((a, b) => +(b.variants.length > 1) - +(a.variants.length > 1));
  /** The word and the ink answer at once; the products blink to the new ones once those can be drawn. */
  const choose = async (next: BestTab) => {
    chosen.current = next.value;
    setTab(next.value);
    const el = grid.current!;
    await Promise.race([
      Promise.all(next.products.slice(0, 4).map(photoReady)),
      new Promise((done) => setTimeout(done, 600)),
    ]);
    if (chosen.current !== next.value) return; // another tab was tapped meanwhile
    el.style.minHeight = `${el.offsetHeight}px`; // a shorter set never pulls the page up
    const change = () => flushSync(() => setShow(({ n }) => ({ tab: chosen.current, n: n + 1 })));
    el.querySelectorAll<HTMLElement>(".card__vis").forEach((photo, i) =>
      blink(photo, i ? () => {} : change, "var(--eye)"),
    );
  };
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
          <div className="tabs" role="group" aria-label={label}>
            {tabs.map((t) => (
              <button type="button" key={t.value} aria-pressed={tab === t.value} onClick={() => choose(t)}>
                <span>{t.label}</span>
                <em aria-hidden="true">{t.label}</em>
              </button>
            ))}
            <Ink />
          </div>
          <Link className="link" href={shown.href}>
            {shown.cta} <Icon name="arrow" size={14} />
          </Link>
        </div>
        <div className="grid" ref={grid}>
          <ProductGrid key={show.n} products={[...four, ...shown.products.slice(4)]} d={cards} />
        </div>
        <Link className="link shead__end" href={shown.href}>
          {shown.cta} <Icon name="arrow" size={14} />
        </Link>
      </div>
    </section>
  );
}
