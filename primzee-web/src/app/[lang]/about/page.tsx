import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import type { CSSProperties } from "react";

import { getDictionary, getLocale } from "@/app/[lang]/dictionaries";
import { Reveals } from "@/components/Motion";
import { TryOnLink } from "@/components/TryOn";
import { Crumbs, Icon, Reveal, Rich } from "@/components/ui";
import { tryOnTarget } from "@/lib/attributes";
import { getFilters, getProducts } from "@/lib/catalog";
import { money, power, t } from "@/lib/format";
import { alternates } from "@/lib/seo";

export async function generateMetadata(): Promise<Metadata> {
  const [d, lang] = await Promise.all([getDictionary(), getLocale()]);
  return { title: d.meta.about, alternates: alternates(lang, "/about") };
}

const delay = (s: string) => ({ "--d": s }) as CSSProperties;

/**
 * Short on purpose: who we are beside the photo, the catalogue in four numbers, why it looks natural, one closing
 * action. Words and the photo come from PRIMZEE Admin; the numbers and colours from the catalogue.
 */
export default async function About() {
  const [lang, d] = await Promise.all([getLocale(), getDictionary()]);
  const [{ results: products }, filters] = await Promise.all([
    getProducts(lang, { sort: "bestselling" }),
    getFilters(lang),
  ]);
  const a = d.about;
  const options = (code: string) => filters.attributes.find((x) => x.attribute_code === code)?.options ?? [];
  const families = options("color_family");
  const powers = options("lens_power")
    .map((o) => Number(o.value))
    .filter(Number.isFinite);
  const tryOn = tryOnTarget(lang, products);

  // Only what the catalogue can back up right now.
  const stats: [string, string][] = [
    [a.statShades, String(products.reduce((n, p) => n + p.variants.length, 0))],
    [a.statFamilies, String(families.length)],
  ];
  if (powers.length) {
    const range = { from: power(String(Math.max(...powers))), to: power(String(Math.min(...powers))) };
    stats.push([a.statPowers, t(a.powerRange, range)]);
  }
  if (filters.price_min) stats.push([a.statFrom, money(filters.price_min, lang)]);
  const principles: [string, string][] = [
    [a.craft1, a.craft1Text],
    [a.craft2, a.craft2Text],
    [a.craft3, a.craft3Text],
  ];

  return (
    <>
      <section className="wrap ab-top">
        <Crumbs label={d.common.shop} items={[{ label: d.common.home, href: `/${lang}` }, { label: d.meta.about }]} />
        <div className="ab-top__copy">
          <p className="eyebrow" data-reveal>
            {a.eyebrow}
          </p>
          <Reveal as="h1" className="title title--xl" text={a.title} />
          <p className="lede" data-reveal style={delay(".1s")}>
            {a.lede}
          </p>
          <div className="ab-top__btns" data-reveal style={delay(".2s")}>
            <Link className="btn" href={`/${lang}/shop`}>
              {a.explore} <Icon name="arrow" size={16} />
            </Link>
            {tryOn && (
              <TryOnLink sku={tryOn.sku} href={tryOn.href} className="btn btn--ghost">
                {d.nav.tryOn}
              </TryOnLink>
            )}
          </div>
        </div>
        {d.media.aboutStory && (
          <figure className="ab-top__photo" data-reveal>
            <Image
              src={d.media.aboutStory}
              alt={a.alt}
              width={1376}
              height={700}
              sizes="(max-width: 960px) 100vw, 55vw"
              priority
            />
          </figure>
        )}
        <dl className="ab-stats">
          {stats.map(([label, value], i) => (
            <div key={label} data-reveal style={delay(`${i * 0.06}s`)}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section className="section wrap ab-why" aria-labelledby="ab-why">
        <div className="ab-why__copy">
          <p className="eyebrow" data-reveal>
            {a.philosophy}
          </p>
          <Reveal className="h2" id="ab-why" text={a.heading} />
          <p data-reveal>{a.p1}</p>
          <p data-reveal>{a.p2}</p>
        </div>
        <ul className="ab-points">
          {principles.map(([title, text], i) => (
            <li key={title} data-reveal style={delay(`${i * 0.08}s`)}>
              {/* each in one of the catalogue's own colour families */}
              <i
                className="iris iris--lg"
                aria-hidden="true"
                style={{ "--c": families[i % Math.max(families.length, 1)]?.color_hex || "#5A2D4E" } as CSSProperties}
              />
              <div>
                <h3>{title}</h3>
                <p>{text}</p>
              </div>
            </li>
          ))}
        </ul>
      </section>

      <section className="wrap ab-end" aria-label={a.signature}>
        <figure className="ab-end__in on-dark" data-reveal>
          <blockquote>
            <p>
              <Rich text={a.quote} />
            </p>
          </blockquote>
          <figcaption>{a.signature}</figcaption>
          <Link className="btn" href={`/${lang}/shop`}>
            {a.explore} <Icon name="arrow" size={16} />
          </Link>
        </figure>
      </section>
      <Reveals />
    </>
  );
}
