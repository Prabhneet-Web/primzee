import type { Metadata } from "next";
import { Suspense } from "react";

import { getDictionary, getLocale } from "@/app/[lang]/dictionaries";
import { OrderView } from "@/components/orders/OrderView";
import { Skeleton } from "@/components/Skeleton";

export const metadata: Metadata = { robots: { index: false } };

export default async function OrderPage({ params }: PageProps<"/[lang]/order/[number]">) {
  const [lang, d] = await Promise.all([getLocale(), getDictionary()]);
  return (
    <Suspense fallback={<Skeleton shape="order" lang={lang} />}>
      {params.then(({ number }) => (
        <OrderView lang={lang} d={d} number={number} confirmation />
      ))}
    </Suspense>
  );
}
