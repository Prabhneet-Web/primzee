"use client";

import { useShop } from "@/components/providers";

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
  return (
    <button
      type="button"
      className="btn"
      onClick={() =>
        navigator.clipboard?.writeText(code).then(
          () => toast(copied),
          () => toast(fallback),
        ) ?? toast(fallback)
      }
    >
      {label}
    </button>
  );
}
