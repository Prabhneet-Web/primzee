import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { getDictionary, getLocale } from "@/app/[lang]/dictionaries";
import { Reveals } from "@/components/Motion";
import { Crumbs, Icon } from "@/components/ui";
import { getPage, getPages } from "@/lib/catalog";
import { Skeleton } from "@/components/Skeleton";

/** Help and legal pages: written, ordered and published in PRIMZEE Admin (EN/AR). */
export async function generateStaticParams() {
  return (await getPages(await getLocale())).map((p) => ({ page: p.slug }));
}

export async function generateMetadata({ params }: PageProps<"/[lang]/[page]">): Promise<Metadata> {
  const [{ page: slug }, lang] = await Promise.all([params, getLocale()]);
  const page = await getPage(lang, slug);
  if (!page) return { robots: { index: false } };
  // No search description set in Admin: the page's opening words (search results show about 155 characters).
  const opening =
    page.sections
      .find((s) => s.body)
      ?.body.replace(/\s+/g, " ")
      .trim() ?? "";
  const lead = opening.length > 155 ? `${opening.slice(0, 154).replace(/\s+\S*$/, "")}…` : opening;
  return {
    title: page.title,
    description: page.seo_description || lead || undefined,
    alternates: { canonical: `/${lang}/${slug}`, languages: { en: `/en/${slug}`, ar: `/ar/${slug}` } },
  };
}

export default async function ContentPage({ params }: PageProps<"/[lang]/[page]">) {
  const [lang, d] = await Promise.all([getLocale(), getDictionary()]);
  return (
    <Suspense fallback={<Skeleton shape="page" lang={lang} />}>
      {params.then(async ({ page: slug }) => {
        const page = await getPage(lang, slug);
        if (!page) notFound();
        return (
          <>
            <section className="pagehead wrap">
              <Crumbs
                label={d.common.shop}
                items={[{ label: d.common.home, href: `/${lang}` }, { label: page.title }]}
              />
              <h1 className="h-lg">{page.title}</h1>
            </section>
            <div className="wrap section-sm doc">
              {page.show_draft_notice && <p className="notice">{d.info.draft}</p>}
              {page.layout === "faq" ? (
                <div className="acc">
                  {page.sections.map((s) => (
                    <details key={s.heading} id={s.anchor || undefined}>
                      <summary>{s.heading}</summary>
                      <div className="acc__body">
                        <p>{s.body}</p>
                      </div>
                    </details>
                  ))}
                </div>
              ) : (
                page.sections.map((s) => (
                  <section key={s.heading} id={s.anchor || undefined}>
                    <h2>{s.heading}</h2>
                    <p>{s.body}</p>
                    {s.anchor === "cookies" && (
                      <a className="link" href="#cookies">
                        {d.footer.cookies}
                      </a>
                    )}
                  </section>
                ))
              )}
              <p style={{ marginTop: 34 }}>
                <Link className="btn btn--ghost" href={`/${lang}/contact`}>
                  {d.footer.contact} <Icon name="arrow" size={16} />
                </Link>
              </p>
            </div>
            <Reveals />
          </>
        );
      })}
    </Suspense>
  );
}
