"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useRef, useState, type CSSProperties } from "react";

import type { Dictionary } from "@/app/[lang]/dictionaries";
import { LensSvg } from "@/components/illustrations";
import { Icon, Reveal } from "@/components/ui";
import type { Locale, ProductCard } from "@/lib/api";
import { attr } from "@/lib/attributes";
import { money, t } from "@/lib/format";

type Props = {
  lang: Locale;
  d: Dictionary["home"];
  products: ProductCard[];
  image: { src: string; alt: string };
  facts: { shades: number; families: number; from: string | null | undefined };
};

export function Hero({ lang, d, products, image, facts }: Props) {
  const [index, setIndex] = useState(0);
  const picked = useRef(false);
  const picker = useRef<HTMLDivElement>(null);
  const product = products[index] ?? products[0];

  // Auto-cycles the preview (4.2s), but never while hovered/focused, hidden, picked by hand or under reduced motion.
  useEffect(() => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches || products.length < 2) return;
    const timer = setInterval(() => {
      if (picked.current || document.hidden || picker.current?.matches(":hover, :focus-within")) return;
      setIndex((i) => (i + 1) % products.length);
    }, 4200);
    return () => clearInterval(timer);
  }, [products.length]);

  if (!product) return null;
  const variant = product.variants[0];
  const href = `/${lang}/p/${product.product_slug}?shade=${variant?.variant_code ?? ""}`;
  const wear = attr(product.attributes, "replacement_schedule")?.value_label;

  return (
    <section className="hero on-dark" aria-labelledby="hero-t">
      <div className="wrap hero__in">
        <div className="hero__copy">
          <p className="hero__tag" data-reveal>
            <i className="spin" aria-hidden="true" />
            {t(d.heroTag, { n: facts.shades })}
          </p>
          <Reveal
            as="h1"
            className="hero__t"
            id="hero-t"
            text={d.heroTitle}
            style={{ "--d": ".1s" } as CSSProperties}
          />
          <p className="lede" data-reveal style={{ "--d": ".3s" } as CSSProperties}>
            {d.heroLede}
          </p>
          <div className="hero__btns" data-reveal style={{ "--d": ".4s" } as CSSProperties}>
            <Link className="btn magnetic" href={`/${lang}/shop`}>
              {d.shopAll} <Icon name="arrow" size={16} />
            </Link>
            <Link className="btn btn--ghost" href={`/${lang}#try`}>
              {d.tryShade}
            </Link>
          </div>
          <ul className="hero__facts" data-reveal style={{ "--d": ".5s" } as CSSProperties}>
            <li>
              <b>{facts.shades}</b>
              {d.factShades}
            </li>
            <li>
              <b>{facts.families}</b>
              {d.factFamilies}
            </li>
            <li>
              <b>{money(facts.from, lang)}</b>
              {d.factPrice}
            </li>
          </ul>
        </div>
        <div className="hero__media">
          <figure className="hero__img">
            {/* The banner's picture, else the image slot staff chose (Admin); never a file in the site */}
            {image.src && (
              <Image
                src={image.src}
                alt={image.alt}
                width={1600}
                height={2169}
                priority
                sizes="(max-width: 960px) 100vw, 55vw"
              />
            )}
          </figure>
          <div
            className="picker on-light"
            ref={picker}
            role="group"
            aria-label={d.pickerLabel}
            style={{ "--c": variant?.color_hex } as CSSProperties}
          >
            <Link className="picker__lens aura" href={href} aria-label={d.pickerView}>
              <LensSvg hex={variant?.color_hex ?? "#888888"} />
            </Link>
            <p className="picker__info">
              <span className="eyebrow">
                {product.brand_name} · {d.pickerEyebrow}
              </span>
              <b>{product.product_name}</b>
              <span id="pk-meta">
                {variant?.variant_name} · {wear} · {money(product.price_from, lang)}
              </span>
            </p>
            <Link className="iconbtn picker__go" href={href} aria-label={d.pickerShop}>
              <Icon name="arrow" size={18} />
            </Link>
            <div className="picker__dots">
              {products.map((p, i) => (
                <button
                  type="button"
                  key={p.product_slug}
                  className="swatch"
                  aria-pressed={i === index}
                  aria-label={t(d.pickerDot, { name: p.product_name, shade: p.variants[0]?.variant_name ?? "" })}
                  onClick={() => {
                    picked.current = true;
                    setIndex(i);
                  }}
                >
                  <span style={{ "--c": p.variants[0]?.color_hex } as CSSProperties} />
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
