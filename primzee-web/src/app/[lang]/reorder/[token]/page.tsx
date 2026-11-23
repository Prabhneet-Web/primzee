import type { Metadata } from "next";
import { Suspense } from "react";

import { getDictionary, getLocale } from "@/app/[lang]/dictionaries";
import { ReorderLink } from "@/components/orders/ReorderLink";
import { Skeleton } from "@/components/Skeleton";

export const metadata: Metadata = { robots: { index: false } };

/** The one-tap link in a reorder reminder: fills the bag, then checkout. */
export default async function ReorderPage({ params }: PageProps<"/[lang]/reorder/[token]">) {
  const [lang, d] = await Promise.all([getLocale(), getDictionary()]);
  return (
    <Suspense fallback={<Skeleton shape="page" lang={lang} />}>
      {params.then(({ token }) => (
        <ReorderLink lang={lang} d={d} token={token} />
      ))}
    </Suspense>
  );
}
