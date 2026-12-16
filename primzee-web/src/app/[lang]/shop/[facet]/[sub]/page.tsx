import type { Metadata } from "next";
import { Suspense } from "react";

import { shopMetadata, ShopPage } from "@/components/shop/ShopPage";

type Props = PageProps<"/[lang]/shop/[facet]/[sub]">;

/** /shop/glasses/round, /shop/offers/glasses. Streamed, not prerendered: which ones exist follows Admin's switches. */
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { facet, sub } = await params;
  return shopMetadata(facet, sub);
}

export default function ShopSub({ params, searchParams }: Props) {
  return (
    <Suspense
      fallback={
        <>
          <section className="shophead on-dark" aria-hidden />
          <div className="grid--wait" aria-hidden />
        </>
      }
    >
      {params.then(({ facet, sub }) => (
        <ShopPage facet={facet} sub={sub} searchParams={searchParams} />
      ))}
    </Suspense>
  );
}
