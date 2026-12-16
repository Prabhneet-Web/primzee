import Link from "next/link";

import type { Dictionary } from "@/app/[lang]/dictionaries";
import type { Locale } from "@/lib/api";
import { t } from "@/lib/format";

import type { Family } from "./Header";
import { NewsletterForm } from "./NewsletterForm";

export function Footer({
  lang,
  d,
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
  const column = (title: string, links: [string, string][]) => (
    <div>
      <h3>{title}</h3>
      <ul>
        {links.map(([label, href]) => (
          <li key={href}>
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
            <p className="logo">
              <span className="logo__w">Primzee</span>
              <span className="logo__s">{d.common.brandTagline}</span>
            </p>
            <p className="footer__blurb">{f.blurb}</p>
            {newsletter && <NewsletterForm lang={lang} d={f} />}
          </div>
          {column(f.shop, [
            ...(categories.length
              ? categories.map((c): [string, string] => [c.label, c.href])
              : [[d.nav.allShades, `${base}/shop`] as [string, string]]),
            ...wears.map((w): [string, string] => [w.label, `${base}/shop/${w.value}`]),
            ...families.map((fam): [string, string] => [fam.label, `${base}/shop/${fam.value}`]),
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
            {[company.name, company.cr && t(f.cr, { n: company.cr }), company.address, company.phone]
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
