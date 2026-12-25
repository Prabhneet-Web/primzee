import type { Metadata } from "next";

import { shopMetadata, ShopPage } from "@/components/shop/ShopPage";

type Props = PageProps<"/[lang]/shop/[facet]/[sub]">;

/** /shop/glasses/round, /shop/offers/glasses. Streamed, not prerendered: which ones exist follows Admin's switches. */
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { facet, sub } = await params;
  return shopMetadata(facet, sub);
}

export default async function ShopSub({ params, searchParams }: Props) {
  const { facet, sub } = await params;
  return <ShopPage facet={facet} sub={sub} searchParams={searchParams} />;
}
