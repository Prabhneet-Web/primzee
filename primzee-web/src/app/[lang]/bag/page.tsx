import type { Metadata } from "next";

import { getDictionary, getLocale } from "@/app/[lang]/dictionaries";
import { BagView } from "@/components/BagView";
import { Crumbs } from "@/components/ui";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getDictionary()).bag.title, robots: { index: false } };
}

export default async function Bag() {
  const [lang, d] = await Promise.all([getLocale(), getDictionary()]);
  return (
    <BagView
      lang={lang}
      d={d}
      crumbs={
        <Crumbs label={d.common.shop} items={[{ label: d.common.home, href: `/${lang}` }, { label: d.bag.title }]} />
      }
    />
  );
}
