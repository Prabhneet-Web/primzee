import type { Metadata } from "next";
import { Suspense } from "react";

import { getDictionary, getLocale } from "@/app/[lang]/dictionaries";
import { AccountHead, AccountView } from "@/components/account/AccountView";
import { Skeleton } from "@/components/Skeleton";

export const metadata: Metadata = { robots: { index: false } };

export default async function Account() {
  const [lang, d] = await Promise.all([getLocale(), getDictionary()]);
  return (
    // Which section is open is in the address (?tab=wallet), known only in the browser.
    <Suspense
      fallback={
        <>
          <AccountHead lang={lang} d={d} />
          <Skeleton shape="account" lang={lang} />
        </>
      }
    >
      <AccountView lang={lang} d={d} />
    </Suspense>
  );
}
