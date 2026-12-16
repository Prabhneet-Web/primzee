import Image from "next/image";
import Link from "next/link";
import type { CSSProperties } from "react";

import type { Dictionary } from "@/app/[lang]/dictionaries";
import type { Shelf } from "@/components/Header";
import { TryOnLink } from "@/components/TryOn";
import { Icon, Reveal, Rich } from "@/components/ui";
import type { Locale } from "@/lib/api";
import type { Shade } from "@/lib/attributes";
import { money, t } from "@/lib/format";

import { CopyCode } from "./CopyCode";

const tint = (hex: string) => ({ "--c": hex }) as CSSProperties;
const delay = (d: string) => ({ "--d": d }) as CSSProperties;

export function Ticker({ shades }: { shades: Shade[] }) {
  const row = shades.map((s) => (
    <span key={s.code}>
      <i className="iris" style={tint(s.hex)} />
      {s.label}
    </span>
  ));
  return (
    <div className="ticker on-dark" aria-hidden="true">
      <div className="ticker__track">
        {row}
        {shades.map((s) => (
          <span key={`b${s.code}`}>
            <i className="iris" style={tint(s.hex)} />
            {s.label}
          </span>
        ))}
      </div>
    </div>
  );
}

/** "Shop by category": a big picture for each thing the shop sells, once there's more than one. */
export function Categories({ d, categories }: { d: Dictionary["home"]; categories: Shelf[] }) {
  if (!categories.length) return null;
  return (
    <section className="blk cats" aria-labelledby="cat-t">
      <div className="wrap">
        <div className="shead">
          <div>
            <p className="eyebrow" data-reveal>
              {d.catEyebrow}
            </p>
            <Reveal className="h2" id="cat-t" text={d.catTitle} />
          </div>
        </div>
        <div className="cats__grid">
          {categories.map((c, i) => (
            <Link key={c.href} className="cat on-dark" data-reveal style={delay(`${i * 70}ms`)} href={c.href}>
              {c.image && (
                <Image src={c.image} alt="" fill sizes="(max-width: 760px) 100vw, (max-width: 1440px) 50vw, 700px" />
              )}
              <b>{c.label}</b>
              <Icon name="arrow" size={20} />
            </Link>
          ))}
        </div>
      </div>
    </section>
  );
}

export function Families({
  lang,
  d,
  families,
}: {
  lang: Locale;
  d: Dictionary["home"];
  families: { value: string; label: string; image: string; products: number; tones: number }[];
}) {
  return (
    <section className="blk fams" aria-labelledby="fam-t">
      <div className="wrap">
        <div className="shead">
          <div>
            <p className="eyebrow" data-reveal>
              {d.famEyebrow}
            </p>
            <Reveal className="h2" id="fam-t" text={d.famTitle} />
          </div>
          <Link className="link" data-reveal href={`/${lang}/shop`}>
            {d.famViewAll} <Icon name="arrow" size={14} />
          </Link>
        </div>
        <div className="fams__grid">
          {families.map((f, i) => (
            <Link
              key={f.value}
              className="fam"
              data-reveal
              style={delay(`${i * 70}ms`)}
              href={`/${lang}/shop/${f.value}`}
            >
              <span className="fam__disc" aria-hidden="true">
                {f.image && <Image src={f.image} alt="" width={408} height={375} sizes="220px" />}
              </span>
              <b>{f.label}</b>
              <small>
                {f.products === 1 ? d.famStyle : t(d.famStyles, { n: f.products })} ·{" "}
                {f.tones === 1 ? d.famTone : t(d.famTones, { t: f.tones })}
              </small>
            </Link>
          ))}
        </div>
      </div>
    </section>
  );
}

/** The real camera try-on, opened on a bestseller shade; where it can't run, a link to the shades instead. */
export function TryBand({
  lang,
  d,
  media,
  tryOn,
}: {
  lang: Locale;
  d: Dictionary["home"];
  media: Dictionary["media"];
  tryOn?: { sku: string; href: string };
}) {
  return (
    <section className="blk tryband on-dark" id="try" aria-labelledby="try-t">
      <div className="wrap tryband__in">
        <div>
          <p className="eyebrow" data-reveal>
            {d.tryEyebrow}
          </p>
          <Reveal className="h2" id="try-t" text={d.tryTitle} />
          <p className="lede" data-reveal>
            {d.tryText}
          </p>
          <div className="tryband__btns" data-reveal>
            {tryOn && (
              <TryOnLink sku={tryOn.sku} href={tryOn.href} className="btn">
                {d.tryOpen}
              </TryOnLink>
            )}
            <Link className="link tryband__alt" href={`/${lang}/shop`}>
              {d.tryBrowse} <Icon name="arrow" size={14} />
            </Link>
          </div>
        </div>
        {media.tryImage && (
          <figure className="tryband__img" data-reveal>
            <Image
              src={media.tryImage}
              alt={d.tryImageAlt}
              width={960}
              height={540}
              sizes="(max-width: 760px) 100vw, 40vw"
            />
          </figure>
        )}
      </div>
    </section>
  );
}

type HomeOffer = { code: string; promotion_type: string; discount_value: string };

/** The offer staff chose (its code and real discount) and why PRIMZEE, side by side. Menu links to /#offers land here. */
export function Offer({ lang, d, offer }: { lang: Locale; d: Dictionary["home"]; offer: HomeOffer | null }) {
  const care: [string, string, string][] = [
    [d.care1, d.care1Text, "#628eac"],
    [d.care2, d.care2Text, "#b99a62"],
    [d.care3, d.care3Text, "#6d865f"],
  ];
  const value =
    offer?.promotion_type === "percentage"
      ? `${Number(offer.discount_value)}%`
      : money(offer?.discount_value ?? 0, lang);
  return (
    <section className="blk offer" id="offers" aria-label={d.offerEyebrow}>
      <div className={`wrap offer__grid${offer ? "" : " offer__grid--solo"}`}>
        {offer && (
          <div className="bt bt--offer on-dark" data-reveal>
            <span className="eyebrow">{d.offerEyebrow}</span>
            <p className="bt__big">
              {offer.promotion_type === "free_shipping" ? d.offerFreeDelivery : t(d.offerBig, { value })}
            </p>
            <p className="bt__txt">
              <Rich text={t(d.offerText, { code: offer.code })} />
            </p>
            <div className="bt__btns">
              <CopyCode
                code={offer.code}
                label={d.copyCode}
                copied={t(d.codeCopied, { code: offer.code })}
                fallback={t(d.codeUse, { code: offer.code })}
              />
              <Link className="link" href={`/${lang}/shop`}>
                {d.shopNow}
              </Link>
            </div>
          </div>
        )}
        <div className="bt bt--care" data-reveal style={delay(".1s")}>
          {care.map(([title, text, hex]) => (
            <div className="care" key={title}>
              <i className="iris iris--lg" style={tint(hex)} aria-hidden="true" />
              <h3>{title}</h3>
              <p>{text}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
