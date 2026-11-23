import type { Metadata } from "next";

import { getDictionary } from "@/app/[lang]/dictionaries";
import { ShopPage } from "@/components/shop/ShopPage";

export async function generateMetadata(): Promise<Metadata> {
  const d = await getDictionary();
  return { title: d.meta.shop, alternates: { languages: { en: "/en/shop", ar: "/ar/shop" } } };
}

export default function Shop({ searchParams }: PageProps<"/[lang]/shop">) {
  return <ShopPage searchParams={searchParams} />;
}
