"use client";

import { useParams } from "next/navigation";

import { EmptyState } from "@/components/ui";

import ar from "./dictionaries/ar.json";
import en from "./dictionaries/en.json";

/** Route-level error boundary: says what happened and offers a retry that asks the server again (`reset` would only
 *  redraw the same failed answer). */
export default function ErrorPage({ retry }: { retry: () => void }) {
  const { lang } = useParams<{ lang: string }>();
  const d = (lang === "ar" ? ar : en).error;
  return (
    <div className="wrap section-sm section-top">
      <EmptyState
        eyebrow={d.eyebrow}
        title={d.title}
        text={d.text}
        action={
          <button type="button" className="btn btn--ghost" onClick={() => retry()}>
            {d.retry}
          </button>
        }
      />
    </div>
  );
}
