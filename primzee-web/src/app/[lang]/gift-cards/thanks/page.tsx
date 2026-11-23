import type { Metadata } from "next";

import { getDictionary, getLocale } from "@/app/[lang]/dictionaries";
import { GiftCardThanks } from "@/components/giftcards/GiftCards";

export const metadata: Metadata = { robots: { index: false } };

export default async function GiftCardThanksPage() {
  const [lang, d] = await Promise.all([getLocale(), getDictionary()]);
  return <GiftCardThanks lang={lang} d={d} />;
}
