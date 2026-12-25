"use client";

import { useRef, useState, type FocusEvent, type MouseEvent, type PointerEvent } from "react";

/** A row of links that each have something to show. Pointing at one shows it, a click follows it; a finger's first tap
 *  shows, the second follows, and it can slide across them. `row` goes on the element around the links, `link(i)` on
 *  each; `on(i)` marks what belongs to the choice shown and to the one before it, which stays under it while it opens.
 *  `sizes(i, …)` is for its picture: a small file until it's chosen, so all of them are there at once and none waits;
 *  then the large one, over which the small one shows until it has come (with decoding="sync", without a gap). */
export function useChoices(start: number, shows: (i: number) => boolean) {
  const [{ pick, was, seen }, set] = useState({ pick: start, was: -1, seen: [start] });
  const timer = useRef(0);
  const finger = useRef({ on: false, x: 0, y: 0, slid: false });
  const show = (i: number) => {
    clearTimeout(timer.current);
    if (shows(i)) set((s) => (s.pick === i ? s : { pick: i, was: s.pick, seen: [...s.seen, i] }));
  };
  return {
    pick,
    moved: was >= 0,
    on: (i: number) => ({ "data-on": i === pick || undefined, "data-was": i === was || undefined }),
    sizes: (i: number, large: string, small = "200px") => (seen.includes(i) ? large : small),
    row: {
      onPointerDown: (e: PointerEvent) => {
        finger.current = { on: e.pointerType !== "mouse", x: e.clientX, y: e.clientY, slid: false };
      },
      onPointerMove: (e: PointerEvent) => {
        const f = finger.current,
          x = Math.abs(e.clientX - f.x);
        if (!f.on || e.pointerType === "mouse") return;
        if (!f.slid && (x < 10 || x < Math.abs(e.clientY - f.y))) return; // up and down still scrolls the page
        f.slid = true;
        const over = document.elementFromPoint(e.clientX, e.clientY)?.closest("a");
        show([...e.currentTarget.querySelectorAll("a")].indexOf(over!));
      },
    },
    link: (i: number) => ({
      onPointerEnter: (e: PointerEvent) => {
        if (e.pointerType === "mouse") timer.current = window.setTimeout(() => show(i), 90); // not while only passing by
      },
      onPointerLeave: () => clearTimeout(timer.current),
      onFocus: (e: FocusEvent) => {
        if (e.currentTarget.matches(":focus-visible")) show(i);
      },
      onClick: (e: MouseEvent) => {
        const f = finger.current;
        if (!f.slid && (!f.on || e.detail === 0 || i === pick || !shows(i))) return;
        e.preventDefault();
        if (!f.slid) show(i);
      },
    }),
  };
}
