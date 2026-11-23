"use client";

import { useParams } from "next/navigation";

import { EmptyState } from "@/components/ui";

import ar from "./dictionaries/ar.json";
import en from "./dictionaries/en.json";

/** Route-level error boundary: says what happened and offers a retry (ui-ux-pro-max error-recovery). */
export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  const { lang } = useParams<{ lang: string }>();
  const d = (lang === "ar" ? ar : en).error;
  return (
    <div className="wrap section-sm">
      <EmptyState
        eyebrow={d.eyebrow}
        title={d.title}
        text={d.text}
        action={
          <button type="button" className="btn btn--ghost" onClick={reset}>
            {d.retry}
          </button>
        }
      />
    </div>
  );
}
