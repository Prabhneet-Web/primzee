"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";

import type { Locale } from "@/lib/api";

import { useShop } from "./providers";

export function CompareActions({
  lang,
  slug,
  hex,
  others,
  choose,
  remove,
}: {
  lang: Locale;
  slug: string;
  hex: string;
  others: string[];
  choose: string;
  remove: string;
}) {
  const { compare, toggleCompare } = useShop();
  const router = useRouter();
  return (
    <div className="stack" style={{ margin: 0 }}>
      <Link className="btn btn--block" href={`/${lang}/p/${slug}`}>
        {choose}
      </Link>
      <button
        type="button"
        className="textbtn"
        onClick={() => {
          if (compare.some((c) => c.slug === slug)) toggleCompare({ slug, hex });
          router.replace(`/${lang}/compare${others.length ? `?p=${others.join(",")}` : ""}`);
        }}
      >
        {remove}
      </button>
    </div>
  );
}
