import type { Metadata } from "next";

import { getDictionary, getLocale } from "@/app/[lang]/dictionaries";
import { AccountView } from "@/components/account/AccountView";
import { Crumbs, Rich } from "@/components/ui";

export const metadata: Metadata = { robots: { index: false } };

export default async function Account() {
  const [lang, d] = await Promise.all([getLocale(), getDictionary()]);
  return (
    <>
      <section className="pagehead wrap">
        <Crumbs label={d.common.shop} items={[{ label: d.common.home, href: `/${lang}` }, { label: d.nav.account }]} />
        <div className="pagehead__row">
          <div>
            <p className="eyebrow">{d.account.eyebrow}</p>
            <h1 className="h-lg">
              <Rich text={d.account.title} />
            </h1>
          </div>
        </div>
      </section>
      <AccountView lang={lang} d={d} />
    </>
  );
}
