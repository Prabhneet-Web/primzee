"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";

/** Inside a row that scrolls sideways: brings the current link into sight when the page opens. */
export function ShowCurrent() {
  const at = useRef<HTMLElement>(null);
  const path = usePathname();
  useEffect(() => {
    const row = at.current?.parentElement;
    const link = row?.querySelector("[aria-current]")?.getBoundingClientRect();
    if (!row || !link) return;
    const box = row.getBoundingClientRect();
    row.scrollLeft += link.left + link.width / 2 - box.left - box.width / 2; // the same sum in Arabic
  }, [path]);
  return <i ref={at} hidden />;
}
