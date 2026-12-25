"use client";

import { useLayoutEffect, useRef, useSyncExternalStore } from "react";

import { Ink } from "@/components/ink";
import { allInFull } from "@/components/ProductCard";

import { markBusy } from "./state";

const KEY = "primzee-turned"; // the categories turned over, for this visit
const read = () => {
  try {
    return sessionStorage.getItem(KEY) ?? "";
  } catch {
    return ""; // blocked storage: the switch still works, page by page
  }
};
let turned: string | undefined;
const heard = new Set<() => void>();
const listen = (tell: () => void) => {
  heard.add(tell);
  return () => heard.delete(tell);
};

const gridOf = (el: HTMLElement) => el.closest(".shoplist")!.querySelector<HTMLElement>(".grid");

/** Phones fetch the second photos only once a finger is on the switch (data-both, globals.css). Resolves when those in
 *  sight can be drawn. */
function fetchSecond(grid: HTMLElement) {
  grid.dataset.both = "";
  allInFull(grid);
  return Promise.allSettled(
    [...grid.querySelectorAll<HTMLImageElement>(".card__b img")]
      .filter((img) => {
        const { top, bottom } = img.closest(".card")!.getBoundingClientRect();
        return bottom > 0 && top < innerHeight;
      })
      .map((img) => img.decode()),
  );
}

/** The whole list's photos at once: the product or somebody wearing it, her face or the lens up close. The cards turn
 *  over by themselves in a wave (.grid[data-show=worn], ProductCard). Kept for each category while you browse. */
export function Turn({ of, words, label }: { of: string; words: [string, string]; label: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const pressed = useRef(false); // just now, and not turned over yet
  const on = useSyncExternalStore(
    listen,
    () => (turned ??= read()).split(" ").includes(of),
    () => false,
  );
  useLayoutEffect(() => {
    const grid = gridOf(ref.current!);
    if (!on || !grid) return grid?.removeAttribute("data-show");
    const there = fetchSecond(grid);
    const open = () => grid.setAttribute("data-show", "worn");
    if (!pressed.current) return open(); // a list that opens turned over
    let stale = false;
    const free = markBusy();
    void Promise.race([there, new Promise((late) => setTimeout(late, 2500))]).then(() => {
      if (stale) return;
      pressed.current = false;
      free();
      open(); // never onto nothing
    });
    return () => {
      stale = true;
      free();
    };
  });
  const show = (next: boolean) => {
    pressed.current = next && !on;
    turned = [
      ...read()
        .split(" ")
        .filter((c) => c && c !== of),
      ...(next ? [of] : []),
    ].join(" ");
    try {
      sessionStorage.setItem(KEY, turned);
    } catch {}
    heard.forEach((tell) => tell());
  };
  return (
    <div
      className="facing"
      role="group"
      aria-label={label}
      ref={ref}
      onPointerDown={(e) => {
        const grid = gridOf(e.currentTarget);
        if (grid) void fetchSecond(grid); // on the way to the tap
      }}
    >
      {words.map((word, i) => (
        <button type="button" key={word} aria-pressed={on === Boolean(i)} onClick={() => show(Boolean(i))}>
          {word}
        </button>
      ))}
      <Ink />
    </div>
  );
}
