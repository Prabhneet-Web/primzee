import type { Metadata } from "next";
import { Suspense } from "react";

import { getDictionary, getLocale } from "@/app/[lang]/dictionaries";
import { OrderView } from "@/components/orders/OrderView";
import { Skeleton } from "@/components/Skeleton";
import { getAppConfig } from "@/lib/catalog";

export const metadata: Metadata = { robots: { index: false } };

export default async function OrderPage({ params }: PageProps<"/[lang]/order/[number]">) {
  const [lang, d] = await Promise.all([getLocale(), getDictionary()]);
  const config = await getAppConfig(lang);
  return (
    <Suspense fallback={<Skeleton shape="order" lang={lang} />}>
      {params.then(({ number }) => (
        <OrderView
          lang={lang}
          d={d}
          number={number}
          whatsapp={config.support_whatsapp}
          codUpTo={
            config.payment_methods.includes("cash_on_delivery")
              ? Number(config.cod_max_order_amount) - Number(config.cod_fee_amount) // the limit counts the fee too
              : null
          }
          confirmation
        />
      ))}
    </Suspense>
  );
}
