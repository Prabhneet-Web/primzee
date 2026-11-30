import type { Metadata } from "next";

import { getDictionary, getLocale } from "@/app/[lang]/dictionaries";
import { TrackForm } from "@/components/orders/TrackForm";
import { Crumbs, Perks, Rich } from "@/components/ui";
import { alternates } from "@/lib/seo";

export async function generateMetadata(): Promise<Metadata> {
  const [d, lang] = await Promise.all([getDictionary(), getLocale()]);
  return { title: d.footer.trackOrder, alternates: alternates(lang, "/track") };
}

export default async function Track() {
  const [lang, d] = await Promise.all([getLocale(), getDictionary()]);
  return (
    <>
      <section className="pagehead wrap">
        <Crumbs
          label={d.common.shop}
          items={[{ label: d.common.home, href: `/${lang}` }, { label: d.footer.trackOrder }]}
        />
        <div className="pagehead__row">
          <h1 className="h-lg">
            <Rich text={d.track.title} />
          </h1>
          <p className="lede">{d.track.lede}</p>
        </div>
      </section>
      <div className="wrap split section-sm">
        <TrackForm lang={lang} d={d.track} />
        <Perks
          items={[
            { icon: "chat", title: d.track.whereTitle, text: d.track.whereText },
            { icon: "user", title: d.track.accountTitle, text: d.track.accountText, href: `/${lang}/account` },
            { icon: "truck", title: d.track.helpTitle, text: d.track.helpText, href: `/${lang}/contact` },
          ]}
        />
      </div>
    </>
  );
}
