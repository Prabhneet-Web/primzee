"use client";

import { useEffect, useState } from "react";

import { useShop } from "@/components/providers";
import { Icon } from "@/components/ui";

/** Copies a code; the button itself says so for two seconds. Where the browser refuses, a message has the code. */
export function CopyCode({
  code,
  label,
  copied,
  fallback,
}: {
  code: string;
  label: string;
  copied: string;
  fallback: string;
}) {
  const { toast } = useShop();
  const [done, setDone] = useState(false);
  useEffect(() => {
    if (!done) return;
    const back = setTimeout(() => setDone(false), 2000);
    return () => clearTimeout(back);
  }, [done]);
  return (
    <button
      type="button"
      className="btn copy"
      data-done={done || undefined}
      onClick={() =>
        navigator.clipboard?.writeText(code).then(
          () => setDone(true),
          () => toast(fallback, "error"),
        ) ?? toast(fallback, "error")
      }
    >
      {/* Both share one place, so the button keeps its size. */}
      <span>{label}</span>
      <span aria-hidden="true">
        <Icon name="check" size={18} /> {copied}
      </span>
      <span className="sr-only" role="status">
        {done ? copied : ""}
      </span>
    </button>
  );
}
