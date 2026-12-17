import type { Metadata } from "next";

import { getDictionary, getLocale } from "@/app/[lang]/dictionaries";
import { GiftCardBalance, GiftCardShop } from "@/components/giftcards/GiftCards";
import { Crumbs, Rich } from "@/components/ui";
import { getAppConfig } from "@/lib/catalog";
import { alternates } from "@/lib/seo";

export async function generateMetadata(): Promise<Metadata> {
  const [d, lang] = await Promise.all([getDictionary(), getLocale()]);
  return { title: d.gift.metaTitle, description: d.gift.lede, alternates: alternates(lang, "/gift-cards") };
}

export default async function GiftCards() {
  const [lang, d] = await Promise.all([getLocale(), getDictionary()]);
  const config = await getAppConfig(lang);
  return (
    <>
      <section className="pagehead wrap">
        <Crumbs label={d.common.shop} items={[{ label: d.common.home, href: `/${lang}` }, { label: d.gift.crumb }]} />
        <div className="pagehead__row">
          <h1 className="h-lg">
            <Rich text={d.gift.title} />
          </h1>
          <p className="lede">{d.gift.lede}</p>
        </div>
      </section>
      <div className="wrap split section-sm">
        <GiftCardShop
          lang={lang}
          d={d}
          amounts={config.gift_card_amounts}
          methods={config.payment_methods.filter((m) => m !== "cash_on_delivery")}
          months={config.gift_card_expiry_months}
          side={<GiftCardBalance lang={lang} d={d} />}
        />
      </div>
    </>
  );
}
