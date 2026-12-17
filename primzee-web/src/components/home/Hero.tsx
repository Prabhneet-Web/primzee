"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";

import type { Dictionary } from "@/app/[lang]/dictionaries";
import { LensSvg } from "@/components/illustrations";
import { Icon, Reveal } from "@/components/ui";
import type { Locale, ProductCard } from "@/lib/api";
import { attr, highlightsOf, photosOf } from "@/lib/attributes";
import { money, t } from "@/lib/format";

/** One category's turn in the hero: its word, picture, words and products (built in the home page from Admin). */
export type Act = {
  slug: string;
  name: string; // its tab
  word: string; // "Your eyes, in any {word}."
  tag: string;
  lede: string;
  count: number; // the facts row: "6 frames"
  things: string;
  shop: { label: string; href: string };
  second?: { label: string; href: string };
  image: { src: string; alt: string };
  products: ProductCard[];
  lens: boolean; // the drawn lens and colour dots; any other category shows its product photos
};

type Props = {
  lang: Locale;
  d: Dictionary["home"];
  acts: Act[]; // Lenses first; just Lenses while the shop sells nothing else: then the hero is as it always was
  facts: { shades: number; families: number; from: string | null | undefined };
};

const delay = (d: string) => ({ "--d": d }) as CSSProperties;

/** The product alone (its packshot) for the preview tile and dots; else its first photo. */
const photoOf = (p: ProductCard) => {
  const photos = photosOf(p, p.variants[0]?.variant_code ?? "");
  return (photos.find((m) => m.media_role === "packshot") ?? photos[0])?.media_url;
};

export function Hero({ lang, d, acts, facts }: Props) {
  const [pos, setPos] = useState(0);
  const [playing, setPlaying] = useState(true);
  const section = useRef<HTMLElement>(null);
  const several = acts.length > 1;
  // One act: its products in order, then loops. Several: each act takes a 5s turn (2 products × 2.5s) before the
  // next act; on its next turn an act picks up where it left off, so every product still gets its moment.
  const queue = several
    ? Array.from({ length: Math.max(...acts.map((a) => Math.ceil(a.products.length / 2))) }, (_, r) =>
        acts.flatMap((a, i) => [0, 1].map((k) => [i, (r * 2 + k) % a.products.length, k] as const)),
      ).flat()
    : acts.flatMap((a, i) => a.products.map((_, j) => [i, j, 0] as const));
  const [now, item, step] = queue[pos] ?? [0, 0, 0];
  const act = acts[now];
  const product = act?.products[item];

  // Moves on 2.5s after each change, but never while a mouse rests on what changes (tabs, card, buttons) or the
  // keyboard is anywhere in it, hidden, paused, after a hand-picked product or under reduced motion. A tab only
  // jumps: the turns carry on from there. A touch screen's :hover sticks to the last tap, so it doesn't count.
  useEffect(() => {
    if (!playing || matchMedia("(prefers-reduced-motion: reduce)").matches || queue.length < 2) return;
    const timer = setInterval(() => {
      const hero = section.current;
      const pointed =
        matchMedia("(hover: hover)").matches &&
        hero?.querySelector(".picker:hover, .hero__acts:hover, .hero__btns:hover");
      const held = hero?.matches(":has(:focus-visible)") || Boolean(pointed);
      if (held || document.hidden) return;
      setPos((i) => (i + 1) % queue.length);
    }, 2500);
    return () => clearInterval(timer);
  }, [playing, queue.length, pos]);

  if (!act || !product) return null;
  const pick = (at: number) => {
    setPlaying(false);
    setPos(at);
  };
  const variant = product.variants[0];
  const href = `/${lang}/p/${product.product_slug}?shade=${variant?.variant_code ?? ""}`;
  const wear = attr(product.attributes, "replacement_schedule")?.value_label;
  const photo = act.lens ? undefined : photoOf(product);

  // With several acts, every act's version shares one grid cell and only the current one shows, so the block is as
  // tall as its tallest version and nothing below it moves when the act changes.
  const each = (Tag: "p" | "div", className: string, style: CSSProperties, draw: (a: Act) => ReactNode) =>
    several ? (
      <div className="hero__swap" data-reveal style={style}>
        {acts.map((a, i) => (
          <Tag key={a.slug} className={className} data-off={i !== now || undefined}>
            {draw(a)}
          </Tag>
        ))}
      </div>
    ) : (
      <Tag className={className} data-reveal style={style}>
        {draw(act)}
      </Tag>
    );

  return (
    <section className={`hero on-dark${several ? " hero--acts" : ""}`} ref={section} aria-labelledby="hero-t">
      <div className="wrap hero__in">
        <div className="hero__copy">
          <p className="hero__tag" data-reveal>
            <i className="spin" aria-hidden="true" />
            {act.tag}
          </p>
          {several ? (
            <Reveal
              as="h1"
              className="hero__t"
              id="hero-t"
              text={d.heroTitleAny}
              label={t(d.heroTitleAny, {
                word: new Intl.ListFormat(lang === "ar" ? "ar" : "en-GB", { type: "disjunction" }).format(
                  acts.map((a) => a.word),
                ),
              })}
              slot={(token) => (
                <span className="hero__word">
                  {acts.map((a, i) => (
                    <span key={a.slug} data-off={i !== now || undefined}>
                      {token.replace("{word}", a.word)}
                    </span>
                  ))}
                </span>
              )}
              style={delay(".1s")}
            />
          ) : (
            <Reveal as="h1" className="hero__t" id="hero-t" text={d.heroTitle} style={delay(".1s")} />
          )}
          {each("p", "lede", delay(".3s"), (a) => a.lede)}
          {each("div", "hero__btns", delay(".4s"), (a) => (
            <>
              <Link className="btn magnetic" href={a.shop.href}>
                {a.shop.label} <Icon name="arrow" size={16} />
              </Link>
              {a.second && (
                <Link className="btn btn--ghost" href={a.second.href}>
                  {a.second.label}
                </Link>
              )}
            </>
          ))}
          <ul className="hero__facts" data-reveal style={delay(".5s")}>
            {several ? (
              acts.map((a) => (
                <li key={a.slug}>
                  <Link href={a.shop.href}>
                    <b>{a.count}</b> {a.things}
                  </Link>
                </li>
              ))
            ) : (
              <>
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
              </>
            )}
          </ul>
        </div>
        <div className="hero__media">
          {several && (
            <div className="hero__acts on-light" role="group" aria-label={d.heroActs}>
              {acts.map((a, i) => (
                <button
                  type="button"
                  key={a.slug}
                  aria-pressed={i === now}
                  onClick={() => setPos(queue.findIndex(([x]) => x === i))}
                >
                  {a.name}
                  {i === now && <i aria-hidden="true" style={{ "--p": (step + 1) / 2 } as CSSProperties} />}
                </button>
              ))}
              <button
                type="button"
                className="hero__pause"
                aria-label={playing ? d.heroPause : d.heroPlay}
                onClick={() => setPlaying(!playing)}
              >
                <svg width="14" height="14" viewBox="0 0 14 14" fill="currentColor" aria-hidden="true">
                  {playing ? <path d="M3 2h2.5v10H3zM8.5 2H11v10H8.5z" /> : <path d="M3.5 1.5v11l9-5.5z" />}
                </svg>
              </button>
            </div>
          )}
          <figure className="hero__img">
            {/* The banner's picture, else the image slot staff chose (Admin); never a file in the site */}
            {acts.map(
              (a, i) =>
                a.image.src && (
                  <Image
                    key={a.slug}
                    src={a.image.src}
                    alt={i === now ? a.image.alt : ""}
                    width={1600}
                    height={2169}
                    priority={i === 0}
                    sizes="(max-width: 960px) 100vw, 55vw"
                    data-off={i !== now || undefined}
                  />
                ),
            )}
          </figure>
          <div
            className="picker on-light"
            role="group"
            aria-label={act.lens ? d.pickerLabel : t(d.pickerLabelAny, { category: act.name })}
            style={{ "--c": variant?.color_hex } as CSSProperties}
          >
            <Link
              className={`picker__lens aura${act.lens ? "" : " picker__lens--photo"}`}
              href={href}
              aria-label={act.lens ? d.pickerView : t(d.pickerViewItem, { name: product.product_name })}
            >
              {act.lens ? (
                <LensSvg hex={variant?.color_hex ?? "#888888"} />
              ) : (
                photo && <Image src={photo} alt="" width={184} height={184} sizes="92px" />
              )}
            </Link>
            <p className="picker__info">
              <span className="eyebrow">
                {product.brand_name} · {act.lens ? d.pickerEyebrow : act.name}
              </span>
              <b>{product.product_name}</b>
              <span id="pk-meta">
                {act.lens ? (
                  <>
                    {variant?.variant_name} · {wear} · {money(product.price_from, lang)}
                  </>
                ) : (
                  [...highlightsOf(product).slice(0, 2), money(product.price_from, lang)].join(" · ")
                )}
              </span>
            </p>
            <Link
              className="iconbtn picker__go"
              href={href}
              aria-label={act.lens ? d.pickerShop : t(d.pickerShopItem, { name: product.product_name })}
            >
              <Icon name="arrow" size={18} />
            </Link>
            <div className="picker__dots">
              {act.products.map((p, i) => {
                const thumb = act.lens ? undefined : photoOf(p);
                return (
                  <button
                    type="button"
                    key={p.product_slug}
                    className={act.lens ? "swatch" : "swatch swatch--photo"}
                    aria-pressed={i === item}
                    aria-label={t(d.pickerDot, { name: p.product_name, shade: p.variants[0]?.variant_name ?? "" })}
                    onClick={() => pick(queue.findIndex(([x, y]) => x === now && y === i))}
                  >
                    {act.lens ? (
                      <span style={{ "--c": p.variants[0]?.color_hex } as CSSProperties} />
                    ) : (
                      thumb && <Image src={thumb} alt="" width={64} height={64} sizes="32px" />
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
