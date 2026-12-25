"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";

/**
 * Progressive enhancement: smooth scroll (Lenis), drawn eyes that follow the mouse, and things that arrive as you
 * scroll. Nothing here is needed to read or use the page; with reduced motion it all stays off.
 */
const reduced = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

const began = typeof location === "undefined" ? "" : location.href; // the address the browser itself opened

export function Motion() {
  useEffect(() => {
    document.documentElement.classList.add("hydrated"); // cancels the pre-paint failsafe
    // The splash ends by itself (globals.css); once React has the page, its layer can go.
    const over = setTimeout(() => document.getElementById("intro")?.remove(), 1600);
    if (reduced()) return () => clearTimeout(over);
    let cancelled = false;
    let lenis: import("lenis").default | undefined;
    const fine = matchMedia("(hover:hover) and (pointer:fine)");
    const ui = { px: -1, py: -1, lastMove: 0 };
    const eyes = new Map<SVGGElement, { x: number; y: number }>();

    void import("lenis").then(({ default: Smooth }) => {
      if (cancelled) return;
      lenis = new Smooth({
        duration: 1.2,
        easing: (t) => Math.min(1, 1.001 - Math.pow(2, -10 * t)),
        smoothWheel: true,
        autoRaf: true,
        stopInertiaOnNavigate: true, // a link tapped while the page still glides: the next one opens at its top
      });
    });
    const onBack = () => {
      lenis?.stop(); // the same for Back: no glide goes on over the place she returns to
      lenis?.start();
    };
    addEventListener("popstate", onBack);

    const onPointer = (e: PointerEvent) => {
      if (e.pointerType !== "mouse") return;
      ui.px = e.clientX;
      ui.py = e.clientY;
      ui.lastMove = performance.now();
    };
    const onLeave = () => {
      ui.px = -1;
    };

    let frame = 0,
      rest = 0;
    const loop = (time: number) => {
      const irises = document.querySelectorAll<SVGGElement>(".eye .eye__iris");
      // Most pages have no drawn eye: a look twice a second for one that comes later, so a phone can rest.
      if (irises.length) frame = requestAnimationFrame(loop);
      else rest = window.setTimeout(() => (frame = requestAnimationFrame(loop)), 500);
      const live = fine.matches && time - ui.lastMove < 2500 && ui.px >= 0;
      irises.forEach((iris) => {
        const r = (iris.ownerSVGElement ?? iris).getBoundingClientRect();
        if (r.bottom < 0 || r.top > innerHeight || !r.width) return;
        const tx = live
          ? Math.max(-1, Math.min(1, (ui.px - r.left - r.width / 2) / (r.width * 0.8))) * 28
          : Math.sin(time / 1900) * 15 + Math.sin(time / 610) * 2.5;
        const ty = live
          ? Math.max(-1, Math.min(1, (ui.py - r.top - r.height / 2) / (r.height * 1.2))) * 11
          : Math.cos(time / 2300) * 5;
        const pos = eyes.get(iris) ?? { x: 0, y: 0 };
        pos.x += (tx - pos.x) * 0.07;
        pos.y += (ty - pos.y) * 0.07;
        eyes.set(iris, pos);
        iris.setAttribute("transform", `translate(${pos.x.toFixed(2)} ${pos.y.toFixed(2)})`);
      });
    };
    frame = requestAnimationFrame(loop);
    document.addEventListener("pointermove", onPointer, { passive: true });
    document.documentElement.addEventListener("mouseleave", onLeave);

    return () => {
      cancelled = true;
      clearTimeout(over);
      cancelAnimationFrame(frame);
      clearTimeout(rest);
      removeEventListener("popstate", onBack);
      document.removeEventListener("pointermove", onPointer);
      document.documentElement.removeEventListener("mouseleave", onLeave);
      lenis?.destroy();
    };
  }, []);

  return null;
}

/**
 * Per page: reveal-on-scroll. Rendered at the end of each page (and inside any
 * Suspense boundary), so its effect runs only after that content has hydrated: no hydration mismatches.
 */
export function Reveals() {
  const pathname = usePathname();

  useEffect(() => {
    const main = document.getElementById("main");
    if (!main) return;
    const io = new IntersectionObserver(
      (entries) =>
        entries.forEach((e) => {
          if (e.isIntersecting) {
            io.unobserve(e.target);
            e.target.classList.add("in");
          }
        }),
      { rootMargin: "0px 0px 5% 0px" }, // just before it comes into view, so nothing looks late,
    );
    const still = reduced();
    const watch = (root: ParentNode) =>
      root.querySelectorAll("[data-reveal]:not(.in)").forEach((el) => {
        if (still) return el.classList.add("in");
        if (el.getBoundingClientRect().top < innerHeight * 1.05) requestAnimationFrame(() => el.classList.add("in"));
        else io.observe(el);
      });
    watch(main);
    const added = new MutationObserver((records) =>
      records.forEach((r) => r.addedNodes.forEach((n) => n instanceof Element && watch(n.parentNode ?? n))),
    );
    added.observe(main, { childList: true, subtree: true });

    // A #section link: Next has gone there, maybe before this page's words were in. Again, now that they are (not on the
    // first page of a visit: the browser did it, and she may have scrolled on).
    if (location.hash && location.href !== began) document.getElementById(location.hash.slice(1))?.scrollIntoView();

    return () => {
      io.disconnect();
      added.disconnect();
    };
  }, [pathname]);

  return null;
}
