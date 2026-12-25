"use client";

import { useEffect, useRef } from "react";

/** One stroke of ink under the chosen item of a row (its aria-current, or aria-pressed=true), shaped like a closed
 *  eyelid; it travels when the choice changes. Put it inside the row, last. The row's own underline stays until the ink
 *  is in place, and without scripts. It works in screen positions, so right to left needs nothing more. */
export function Ink() {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const ink = ref.current!,
      row = ink.parentElement!;
    const place = () => {
      const on = row.querySelector("[aria-current]:not([aria-current=false]),[aria-pressed=true]");
      row.dataset.ink = on?.getClientRects().length ? "on" : ""; // "": nothing chosen, or the row is hidden
      ink.classList.toggle("is-on", ink.classList.contains("is-on") && Boolean(row.dataset.ink));
      if (!on || !row.dataset.ink) return;
      const a = on.getBoundingClientRect();
      const x = a.left - row.getBoundingClientRect().left - row.clientLeft + row.scrollLeft;
      ink.style.transform = `translateX(${x}px) scaleX(${a.width / 100})`;
      void ink.offsetWidth; // the first time it is simply there: only a later change travels (.is-on has the transition)
      ink.classList.add("is-on");
    };
    const chosen = new MutationObserver(place);
    chosen.observe(row, { subtree: true, childList: true, attributeFilter: ["aria-current", "aria-pressed"] });
    const sized = new ResizeObserver(place); // calls once at the start; then the fonts, a turned phone
    for (const el of [row, ...row.children]) if (el !== ink) sized.observe(el);
    return () => {
      chosen.disconnect();
      sized.disconnect();
    };
  }, []);
  return <span className="ink" ref={ref} aria-hidden="true" />;
}
