import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import type { CSSProperties } from "react";

import { getDictionary, getLocale } from "@/app/[lang]/dictionaries";
import { Reveals } from "@/components/Motion";
import { TryOnLink } from "@/components/TryOn";
import { Crumbs, Icon, plain, Reveal } from "@/components/ui";
import { familyOf, photosOf, tryOnTarget } from "@/lib/attributes";
import { CATEGORY, getCategories, getFilters, getProducts } from "@/lib/catalog";
import { irisOf } from "@/lib/eyes";
import { money, power, t } from "@/lib/format";
import { alternates } from "@/lib/seo";

export async function generateMetadata(): Promise<Metadata> {
  const [d, lang] = await Promise.all([getDictionary(), getLocale()]);
  return { title: d.meta.about, alternates: alternates(lang, "/about") };
}

/** A number whose digits turn into place once, like a counter's (globals.css, .roll). Read out as one number. */
const Turning = ({ value }: { value: string }) => (
  <>
    <span className="sr-only">{value}</span>
    <span aria-hidden="true">
      {value.split(/(\d[\d.,]*)/).map((part, i) =>
        i % 2 ? (
          <span key={i} className="rolls" dir="ltr">
            {part.split("").map((n, j) =>
              /\d/.test(n) ? (
                <span key={j} className="roll" style={{ "--n": n, "--i": j } as CSSProperties}>
                  {n}
                </span>
              ) : (
                n
              ),
            )}
          </span>
        ) : (
          part
        ),
      )}
    </span>
  </>
);

/** Words that light up one after the other as they scroll towards the middle of the screen. */
const Lit = ({ text }: { text: string }) => (
  <Reveal as="p" className="lit" text={text} style={{ "--of": plain(text).split(/\s+/).length } as CSSProperties} />
);

/**
 * Short on purpose: who we are beside the photo, the catalogue in four numbers, why it looks natural, one closing
 * action. Words and the photo come from PRIMZEE Admin; the numbers and colours from the catalogue.
 */
export default async function About() {
  const [lang, d] = await Promise.all([getLocale(), getDictionary()]);
  const [{ results: products }, filters, categories] = await Promise.all([
    getProducts(lang, { sort: "bestselling" }),
    getFilters(lang),
    getCategories(lang),
  ]);
  const a = d.about;
  const options = (code: string) => filters.attributes.find((x) => x.attribute_code === code)?.options ?? [];
  const families = options("color_family");
  const powers = options("lens_power")
    .map((o) => Number(o.value))
    .filter(Number.isFinite);
  const tryOn = tryOnTarget(lang, products);

  // Only what the catalogue can back up right now.
  const shades = products.reduce((n, p) => n + p.variants.length, 0);
  const several = categories.length > 1;
  const stats: [string, string][] = several
    ? categories.map((c) => [c.category_name, String(c.category_slug === CATEGORY ? shades : c.product_count)])
    : [
        [a.statShades, String(shades)],
        [a.statFamilies, String(families.length)],
      ];
  if (powers.length && !several) {
    const range = { from: power(String(Math.max(...powers))), to: power(String(Math.min(...powers))) };
    stats.push([a.statPowers, t(a.powerRange, range)]);
  }
  const lowest = several
    ? (await Promise.all(categories.map((c) => getFilters(lang, c.category_slug)))).flatMap((f) => f.price_min ?? [])
    : [filters.price_min ?? []].flat();
  if (lowest.length) stats.push([a.statFrom, money(String(Math.min(...lowest.map(Number))), lang)]);
  // The closing eye: one real close-up per colour family, all of the same eye side, so each opens on the one before it.
  const eyes = [
    ...new Map(
      products
        .flatMap((p) =>
          p.variants.map((v) => ({
            name: v.variant_name,
            family: familyOf(v)?.value,
            src: photosOf(p, v.variant_code).find((m) => m.media_role === "eye_closeup")?.media_url ?? "",
          })),
        )
        .filter((e) => e.src && e.family && !irisOf(e.src).flip)
        .map((e) => [e.family, e]),
    ).values(),
  ].slice(0, 5);
  const principles = [
    [a.craft1, a.craft1Text, "camera"],
    [a.craft2, a.craft2Text, "check"],
    [a.craft3, a.craft3Text, "shield"],
  ] as const;

  return (
    <>
      <section className="wrap ab-top">
        <Crumbs label={d.common.shop} items={[{ label: d.common.home, href: `/${lang}` }, { label: d.meta.about }]} />
        <div className="ab-top__copy">
          <p className="eyebrow">{a.eyebrow}</p>
          <Reveal as="h1" className="title title--xl" text={a.title} />
          <p className="lede">{a.lede}</p>
          <div className="ab-top__btns">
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
          <figure className="ab-top__photo">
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
        <dl className="ab-stats" data-reveal>
          {stats.map(([label, value]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>
                <Turning value={value} />
              </dd>
            </div>
          ))}
        </dl>
      </section>

      <section className="section wrap ab-why" aria-labelledby="ab-why">
        <div className="ab-why__copy">
          <p className="eyebrow">{a.philosophy}</p>
          <Reveal className="h2" id="ab-why" text={a.heading} />
          <Lit text={a.p1} />
          <Lit text={a.p2} />
        </div>
        <ul className="ab-points cares">
          {principles.map(([title, text, icon], i) => (
            <li key={title} data-reveal style={{ "--d": `${i * 0.12}s` } as CSSProperties}>
              <Icon name={icon} size={24} />
              <div>
                <h3>{title}</h3>
                <p>{text}</p>
              </div>
            </li>
          ))}
        </ul>
      </section>

      <section
        className={`ab-end on-dark${eyes.length > 1 ? " ab-end--eyes" : ""}`}
        style={{ "--of": eyes.length } as CSSProperties}
        aria-label={a.signature}
      >
        <figure className="ab-end__in">
          {eyes.length > 1 && (
            <div className="ab-eyes" aria-hidden="true">
              {eyes.map(({ name, src }, i) => {
                const { x, y } = irisOf(src);
                return (
                  <span className="ab-eye" key={src} style={{ "--i": i } as CSSProperties}>
                    <Image
                      src={src}
                      alt=""
                      width={1200}
                      height={1200}
                      sizes="(max-width: 760px) 110vw, 1000px"
                      loading="eager"
                      fetchPriority="low"
                      style={{ "--w": Math.max(0.5 / x, 0.5 / (1 - x)), "--x": x, "--y": y } as CSSProperties}
                    />
                    <em>{name}</em>
                  </span>
                );
              })}
            </div>
          )}
          <blockquote>
            <Lit text={a.quote} />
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
