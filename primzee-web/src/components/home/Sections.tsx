import Image from "next/image";
import Link from "next/link";
import type { CSSProperties } from "react";

import type { Dictionary } from "@/app/[lang]/dictionaries";
import type { Shelf } from "@/components/Header";
import { OptionPic } from "@/components/shapes";
import { shopUrl, type Filter } from "@/components/shop/state";
import { TryOnLink } from "@/components/TryOn";
import { Icon, plain, Reveal, Rich } from "@/components/ui";
import type { Locale, ProductCard, Schemas } from "@/lib/api";
import { familyOf, type Shade } from "@/lib/attributes";
import { pupilsOf } from "@/lib/eyes";
import { money, t } from "@/lib/format";

import { CopyCode } from "./CopyCode";
import { Eyes } from "./Eyes";
import { Scan, type ScanShade } from "./Scan";
import { Spread, type Choice } from "./Spread";

const tint = (hex: string) => ({ "--c": hex }) as CSSProperties;
const delay = (d: string) => ({ "--d": d }) as CSSProperties;

/** The shades; once other categories sell, their first filter's choices too (frame shapes, lash styles). */
export function Ticker({ shades, more = [] }: { shades: Shade[]; more?: Filter[] }) {
  const lists = [
    shades.map((s) => ({ key: s.code, label: s.label, pic: <i className="iris" style={tint(s.hex)} /> })),
    ...more.map((f) =>
      f.options.map((o) => ({
        key: `${f.attribute_code}-${o.value}`,
        label: o.value_label,
        pic: <OptionPic of={f.attribute_code} option={o} />,
      })),
    ),
  ];
  // Each list spread evenly along the strip: with 30 shades and 6 shapes, a shape after every five shades.
  const items = lists
    .flatMap((list) => list.map((item, i) => ({ ...item, at: (i + 0.5) / list.length })))
    .toSorted((a, b) => a.at - b.at);
  const row = (copy: string) =>
    items.map((s) => (
      <span key={copy + s.key}>
        {s.pic}
        {s.label}
      </span>
    ));
  return (
    <div className="ticker on-dark" aria-hidden="true">
      <div className="ticker__track">
        {row("")}
        {row("b")}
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
            <p className="eyebrow">{d.catEyebrow}</p>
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

const has = (o: { attributes: Schemas["AttributeValue"][] }, code: string, value: string) =>
  o.attributes.some((a) => a.attribute_code === code && a.value === value);
const DENSITY = ["ultra_light", "light", "medium", "full", "extra_full", "mega"];

/** A category besides Lenses, as the home page shows it: its picture, facts, main filter and products. */
export type Spot = {
  category: Schemas["CategoryTree"];
  lead?: Filter;
  from: string | null;
  products: ProductCard[];
};

/** Once Glasses or Eyelashes are on, a band each: one of its products, large, for every frame shape or lash style.
 *  None while only Lenses sell. */
export function Spotlights({ lang, d, spots }: { lang: Locale; d: Dictionary; spots: Spot[] }) {
  const lower = (s: string) => (lang === "ar" ? s : s.toLowerCase());
  return spots.map(({ category: c, lead, from, products }) => {
    const ruler = c.product_kind === "lashes";
    // What Admin says is for women comes first: most of this shop's shoppers are.
    const people = products.toSorted(
      (a, b) => Number(has(b, "frame_for", "women")) - Number(has(a, "frame_for", "women")),
    );
    const choices = (lead?.options ?? []).map((o): Choice => {
      const mine = people.filter((p) => has(p, lead!.attribute_code, o.value));
      const photo = (p: ProductCard, role: string) => p.media.find((m) => m.media_role === role)?.media_url;
      const p = mine.find((p) => photo(p, "packshot"));
      const dense = mine[0]?.attributes.find((a) => a.attribute_code === "lash_density")?.value;
      return {
        key: o.value,
        label: o.value_label,
        href: shopUrl(
          lang,
          { category: c.category_slug, pick: { [lead!.attribute_code]: o.value } },
          lead!.attribute_code,
        ),
        cta: t(d.home.spotShop, { choice: o.value_label, category: lower(c.category_name) }),
        count: mine.length,
        dense: Math.max(DENSITY.indexOf(dense ?? "medium"), 0) / (DENSITY.length - 1),
        item: p && {
          name: p.product_name,
          price: money(p.price_from, lang),
          href: `/${lang}/p/${p.product_slug}`,
          photo: photo(p, "packshot")!,
          worn: photo(p, ruler ? "eye_closeup" : "model"),
        },
      };
    });
    if (!choices.some((x) => x.item)) return null; // nothing to choose or no photo yet: its link is in the menu
    const title = lead ? t(d.home.spotTitle, { filter: lower(lead.attribute_name) }) : c.category_name;
    return (
      <section key={c.category_slug} className={`spreads spreads--${c.product_kind}`} aria-label={plain(title)}>
        <Spread
          ruler={ruler}
          label={t(d.shop.filterBy, { name: lead?.attribute_name ?? c.category_name })}
          choices={ruler ? choices.toSorted((a, b) => a.dense - b.dense) : choices}
          all={{
            label: t(d.home.bestCtaCategory, { category: lower(c.category_name) }),
            href: `/${lang}/shop/${c.category_slug}`,
          }}
        >
          <Reveal className="h2" text={title} />
          {from && (
            <p>
              {t(d.home.countFrom, {
                n: c.product_count,
                things: d.home.heroCount[c.product_kind],
                price: money(from, lang),
              })}
            </p>
          )}
        </Spread>
      </section>
    );
  });
}

/** Lenses by colour: an eye for every colour family. */
export function Families({
  lang,
  d,
  families,
  products,
}: {
  lang: Locale;
  d: Dictionary;
  families: { value: string; label: string; image: string }[]; // Admin's picture of each
  products: ProductCard[];
}) {
  const eyes = families.flatMap((f) => {
    const shades = products.flatMap((p) =>
      p.variants.filter((v) => familyOf(v)?.value === f.value).map((v) => [p, v] as const),
    );
    // The shade whose photo Admin chose for the family, or else its first in the catalogue's order. A colour without a
    // photo of an eye isn't on the wall; it's still in the shop's filters.
    const [shade] = shades
      .flatMap(([p, v]) => {
        const eye = p.media.find((m) => m.media_role === "eye_closeup" && m.variant_code === v.variant_code);
        return eye ? { name: v.variant_name, price: money(p.price_from, lang), eye: eye.media_url } : [];
      })
      .toSorted((a, b) => Number(b.eye === f.image) - Number(a.eye === f.image));
    if (!shade) return [];
    const name = t(d.shop.familyShades, { family: f.label });
    return {
      key: f.value,
      label: f.label,
      count: shades.length > 2 ? t(d.home.famTones, { t: shades.length }) : undefined, // Arabic has its own words for one and two
      href: `/${lang}/shop/${f.value}`,
      cta: t(d.home.shopThis, { what: lang === "ar" ? name : name.toLowerCase() }),
      shade,
    };
  });
  if (!eyes.length) return null;
  return (
    <section className="blk fams" aria-labelledby="fam-t">
      <div className="wrap shead">
        <Reveal className="h2" id="fam-t" text={d.home.famTitle} />
        <Link className="link" href={`/${lang}/shop`}>
          {d.home.famViewAll} <Icon name="arrow" size={16} />
        </Link>
      </div>
      <Eyes label={d.home.famEyebrow} families={eyes} />
    </section>
  );
}

/** The shades for the try-on band: a product shown on one woman in one pose (the pupils stay within 3% of the photo from
 *  shade to shade), the one with the most different colours. None: the band shows Admin's picture. */
function samePortrait(lang: Locale, products: ProductCard[]): ScanShade[] {
  const sets = products.flatMap((p) => {
    const shades = p.variants.flatMap((v) => {
      const photo = (role: string) =>
        p.media.find((m) => m.media_role === role && m.variant_code === v.variant_code)?.media_url;
      const face = photo("model"),
        eyes = pupilsOf(face);
      if (!face || !eyes || !v.vto_available) return [];
      const sku = v.variant_code;
      return {
        spot: [eyes.left.x, eyes.left.y, eyes.right.x, eyes.right.y],
        family: familyOf(v)?.value,
        shade: {
          sku,
          href: `/${lang}/p/${p.product_slug}?shade=${encodeURIComponent(sku)}&view=preview`,
          name: v.variant_name,
          face,
          price: money(p.price_from, lang),
        },
      };
    });
    const steady = [0, 1, 2, 3].every((i) => {
      const at = shades.map((s) => s.spot[i]);
      return Math.max(...at) - Math.min(...at) < 0.03;
    });
    return shades.length > 2 && steady
      ? { colours: new Set(shades.map((s) => s.family)).size, shades: shades.map((s) => s.shade) }
      : [];
  });
  return sets.toSorted((a, b) => b.colours - a.colours)[0]?.shades ?? [];
}

/** The real camera try-on. Above its button, one woman in the shades of one product; where the catalogue has no such
 *  photos, Admin's picture. */
export function TryBand({
  lang,
  d,
  media,
  tryOn,
  products,
  several,
}: {
  lang: Locale;
  d: Dictionary["home"];
  media: Dictionary["media"];
  tryOn?: { sku: string; href: string };
  products: ProductCard[];
  several: boolean; // the shop sells more than Lenses: words for all of it
}) {
  const shades = samePortrait(lang, products);
  const words = (
    <>
      <Reveal className="h2" id="try-t" text={several ? d.tryTitleAny : d.tryTitle} />
      <p className="lede">{several ? d.tryTextAny : d.tryText}</p>
    </>
  );
  return (
    <section className="tryband on-dark" id="try" aria-labelledby="try-t">
      {shades.length ? (
        <Scan shades={shades} d={d}>
          {words}
        </Scan>
      ) : (
        <div className="scan">
          {media.tryImage && (
            <figure className="scan__fig">
              <Image
                className="scan__still"
                src={media.tryImage}
                alt={d.tryImageAlt}
                width={960}
                height={540}
                sizes="(max-width: 760px) 100vw, 60vw"
              />
            </figure>
          )}
          <div className="scan__words">
            {words}
            {tryOn ? (
              <TryOnLink sku={tryOn.sku} href={tryOn.href} className="btn">
                {d.tryOpen}
              </TryOnLink>
            ) : (
              <Link className="btn" href={`/${lang}/shop`}>
                {several ? d.tryBrowseAny : d.tryBrowse} <Icon name="arrow" size={16} />
              </Link>
            )}
          </div>
        </div>
      )}
    </section>
  );
}

type HomeOffer = { code: string; promotion_type: string; discount_value: string };

/** The offer staff chose (its code and real discount) and why PRIMZEE, side by side. Menu links to /#offers land here. */
export function Offer({ lang, d, offer }: { lang: Locale; d: Dictionary["home"]; offer: HomeOffer | null }) {
  const care = [
    [d.care1, d.care1Text, "check"],
    [d.care2, d.care2Text, "truck"],
    [d.care3, d.care3Text, "chat"],
  ] as const;
  const value =
    offer?.promotion_type === "percentage"
      ? `${Number(offer.discount_value)}%`
      : money(offer?.discount_value ?? 0, lang);
  return (
    <section className="blk offer" id="offers" aria-label={d.offerEyebrow}>
      <div className={`wrap offer__grid${offer ? "" : " offer__grid--solo"}`}>
        {offer && (
          <div className="bt bt--offer on-dark">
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
        <ul className="cares">
          {care.map(([title, text, icon]) => (
            <li key={title}>
              <Icon name={icon} size={24} />
              <div>
                <h3>{title}</h3>
                <p>{text}</p>
              </div>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
