import Link from "next/link";

import type { Dictionary } from "@/app/[lang]/dictionaries";
import type { Locale } from "@/lib/api";
import { getCategories } from "@/lib/catalog";
import { t } from "@/lib/format";

import type { Family, Shelf } from "./Header";
import { Logo } from "./Logo";
import { NewsletterForm } from "./NewsletterForm";
import { Rounds } from "./Rounds";
import { Rich } from "./ui";

export async function Footer({
  lang,
  d,
  tagline,
  categories,
  families,
  wears,
  links,
  pages,
  licence,
  newsletter,
  company,
  year,
}: {
  lang: Locale;
  d: Dictionary;
  tagline: string; // what the shop sells
  categories: Shelf[]; // empty while the shop sells only Lenses
  families: Family[];
  wears: { value: string; label: string }[];
  links: { label: string; href: string }[]; // staff-edited "PRIMZEE" column
  pages: { slug: string; title: string; footer_group: string }[];
  licence: string;
  newsletter: boolean; // only once emails can be sent
  company: Record<string, string>; // the seller (name, cr, address, phone), as Qatar's e-commerce rules ask
  year: number;
}) {
  const base = `/${lang}`,
    f = d.footer;
  // Help and legal links are the pages staff publish in PRIMZEE Admin, in their chosen order.
  const group = (name: string) =>
    pages.filter((p) => p.footer_group === name).map((p): [string, string] => [p.title, `${base}/${p.slug}`]);
  // "Your eyes, in any shade, frame or curl.": the hero's words, one for each kind of thing sold now.
  const words = categories.length
    ? new Set((await getCategories(lang)).map((c) => d.home.heroWord[c.product_kind]))
    : [];
  const any = new Intl.ListFormat(lang === "ar" ? "ar" : "en-GB", { type: "disjunction" }).format(words);
  // `wide`: only where there's room. Phones have the categories as pictures above, and the colours in the shop itself.
  const column = (title: string, links: [label: string, href: string, wide?: boolean][]) => (
    <div>
      <h3>{title}</h3>
      <ul>
        {links.map(([label, href, wide]) => (
          <li key={href} className={wide ? "hide-sm" : undefined}>
            <Link href={href}>{label}</Link>
          </li>
        ))}
      </ul>
    </div>
  );
  return (
    <footer className="footer on-dark">
      <div className="wrap">
        <div className="footer__grid">
          <div>
            <Logo />
            {any ? (
              <p className="footer__line">
                <Rich text={t(d.home.heroTitleAny, { word: any })} />
              </p>
            ) : (
              <p className="footer__tag">{tagline}</p>
            )}
            {any && <Rounds categories={categories} label={d.nav.byCategory} />}
            <p className="footer__blurb">{f.blurb}</p>
            {newsletter && <NewsletterForm lang={lang} d={f} />}
          </div>
          {column(f.shop, [
            ...(categories.length
              ? categories.map((c): [string, string, boolean] => [c.label, c.href, true])
              : [[d.nav.allShades, `${base}/shop`] as [string, string]]),
            ...wears.map((w): [string, string] => [
              t(d.shop.wearColours, { wear: w.label }),
              `${base}/shop/${w.value}`,
            ]),
            ...families.map((fam): [string, string, boolean] => [
              t(d.shop.familyShades, { family: fam.label }),
              `${base}/shop/${fam.value}`,
              true,
            ]),
          ])}
          {column(f.help, [[f.trackOrder, `${base}/track`], ...group("help"), [f.contact, `${base}/contact`]])}
          {column(
            f.primzee,
            links.map((l): [string, string] => [l.label, l.href]),
          )}
          {column(f.legal, [
            ...group("legal"),
            ...(pages.some((p) => p.slug === "privacy")
              ? [[f.cookies, `${base}/privacy#cookies`] as [string, string]]
              : []),
          ])}
        </div>
        <div className="footer__bottom">
          <span>
            {t(f.rights, { year })}
            {licence ? ` · ${t(f.licence, { n: licence })}` : ""}
            {[
              company.name.toUpperCase() === "PRIMZEE" ? "" : company.name, // the line above already says it
              company.cr && t(f.cr, { n: company.cr }),
              company.address,
              company.phone,
            ]
              .filter(Boolean)
              .map((part) => (
                <span key={part}>
                  {" · "}
                  <bdi>{part}</bdi>
                </span>
              ))}
          </span>
          <span>{f.medical}</span>
        </div>
      </div>
    </footer>
  );
}
