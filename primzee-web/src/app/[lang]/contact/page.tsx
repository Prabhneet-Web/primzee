import type { Metadata } from "next";

import { getDictionary, getLocale } from "@/app/[lang]/dictionaries";
import { ContactForm } from "@/components/ContactForm";
import { Crumbs, type IconName, Perks, plain, Rich } from "@/components/ui";
import { getAppConfig, getPages } from "@/lib/catalog";
import { alternates } from "@/lib/seo";

const ICONS: Record<string, IconName> = { "lens-care": "eye", delivery: "box", returns: "refresh" };

export async function generateMetadata(): Promise<Metadata> {
  const [d, lang] = await Promise.all([getDictionary(), getLocale()]);
  return { title: plain(d.info.contactTitle), alternates: alternates(lang, "/contact") };
}

export default async function Contact() {
  const [lang, d] = await Promise.all([getLocale(), getDictionary()]);
  const [config, pages] = await Promise.all([getAppConfig(lang), getPages(lang)]);
  const whatsapp = config.support_whatsapp.replace(/\D/g, "");
  return (
    <>
      <section className="pagehead wrap">
        <Crumbs
          label={d.common.shop}
          items={[{ label: d.common.home, href: `/${lang}` }, { label: plain(d.info.contactTitle) }]}
        />
        <div className="pagehead__row">
          <h1 className="h-lg">
            <Rich text={d.info.contactTitle} />
          </h1>
          <p className="lede">{d.info.contactLede}</p>
        </div>
      </section>
      <div className="wrap split section-sm">
        <ContactForm
          d={d.info}
          failed={d.bag.failed}
          topics={config.contact_topics.map((o) => ({ value: o.value, label: (lang === "ar" && o.ar) || o.en }))}
        />
        <div className="stack" style={{ gap: 28 }}>
          <Perks
            title={d.info.otherWays}
            items={[
              ...(whatsapp
                ? [
                    {
                      icon: "chat" as const,
                      title: d.info.whatsapp,
                      text: d.info.whatsappText,
                      href: `https://wa.me/${whatsapp}`,
                    },
                  ]
                : []),
              {
                icon: "mail" as const,
                title: config.support_email,
                text: d.info.emailText,
                href: `mailto:${config.support_email}`,
              },
            ]}
          />
          <Perks
            title={d.info.quickAnswers}
            items={[
              { icon: "truck", title: d.footer.trackOrder, href: `/${lang}/track` },
              ...pages
                .filter((p) => p.footer_group === "help")
                .map((p) => ({ icon: ICONS[p.slug] ?? "info", title: p.title, href: `/${lang}/${p.slug}` })),
            ]}
          />
        </div>
      </div>
    </>
  );
}
