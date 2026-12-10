import type { Metadata } from "next";

import { getDictionary, getLocale } from "@/app/[lang]/dictionaries";
import { getAppConfig } from "@/lib/catalog";
import { t, whatsappLink } from "@/lib/format";
import { Checkout } from "@/components/checkout/Checkout";
import { Crumbs, Icon } from "@/components/ui";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getDictionary()).checkout.title, robots: { index: false } };
}

export default async function CheckoutPage() {
  const [lang, d] = await Promise.all([getLocale(), getDictionary()]);
  const config = await getAppConfig(lang);
  const c = d.checkout;
  return (
    <>
      <section className="pagehead wrap co-head">
        <Crumbs
          label={d.common.shop}
          items={[
            { label: d.common.home, href: `/${lang}` },
            { label: d.bag.title, href: `/${lang}/bag` },
            { label: c.title },
          ]}
        />
        <h1 className="h-lg">{c.title}</h1>
        <ol className="steps">
          <li className="done">
            <span className="steps__n">
              <Icon name="check" size={14} />
            </span>
            <span className="steps__t">{c.stepBag}</span>
          </li>
          <li aria-current="step">
            <span className="steps__n">2</span>
            <span className="steps__t">{c.stepDetails}</span>
          </li>
          <li>
            <span className="steps__n">3</span>
            <span className="steps__t">{c.stepDone}</span>
          </li>
        </ol>
      </section>
      <Checkout
        lang={lang}
        d={d}
        verifyPhone={config.verify_phone_for_orders}
        whatsapp={whatsappLink(config.support_whatsapp, t(d.common.whatsappHello))}
        codFee={config.cod_fee_amount}
      />
    </>
  );
}
