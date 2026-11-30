import type { Metadata } from "next";

import { getDictionary, getLocale } from "@/app/[lang]/dictionaries";
import { ShopPage } from "@/components/shop/ShopPage";
import { alternates } from "@/lib/seo";

export async function generateMetadata(): Promise<Metadata> {
  const [d, lang] = await Promise.all([getDictionary(), getLocale()]);
  return { title: d.meta.shop, alternates: alternates(lang, "/shop") };
}

export default function Shop({ searchParams }: PageProps<"/[lang]/shop">) {
  return <ShopPage searchParams={searchParams} />;
}
