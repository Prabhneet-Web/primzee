"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import type { Dictionary } from "@/app/[lang]/dictionaries";
import { useCommerce } from "@/components/commerce";
import { EmptyState } from "@/components/ui";
import type { Locale } from "@/lib/api";
import { client, messageOf } from "@/lib/client";

export function ReorderLink({
  lang,
  d,
  token,
}: {
  lang: Locale;
  d: Pick<Dictionary, "account" | "bag">;
  token: string;
}) {
  const router = useRouter();
  const { reloadBag } = useCommerce();
  const [error, setError] = useState("");
  const once = useRef(false); // Strict Mode runs effects twice; the bag must fill once

  useEffect(() => {
    if (once.current) return;
    once.current = true;
    void client.POST("/api/v1/store/reorder-links/{token}", { params: { path: { token } } }).then(async (r) => {
      if (!r.data) return setError(messageOf(r.error, d.bag.failed));
      await reloadBag();
      router.replace(`/${lang}/checkout`);
    });
  }, [token, lang, router, reloadBag, d.bag.failed]);

  return (
    <div className="wrap section-sm" aria-busy={!error}>
      {error ? (
        <EmptyState
          as="h1"
          eyebrow={d.account.reorders}
          title={error}
          text={d.account.reorderLinkHelp}
          action={
            <Link className="btn" href={`/${lang}/account?tab=reorders`}>
              {d.account.reorders}
            </Link>
          }
        />
      ) : (
        <p className="lede" role="status">
          {d.account.reorderFilling}
        </p>
      )}
    </div>
  );
}
