"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";

/**
 * The mockup's motion system, as progressive enhancement: reveals, smooth scroll (Lenis), GSAP parallax,
 * cursor label, magnetic buttons, iris tracking and the one-per-session intro.
 * Nothing here is needed to read or use the page; with reduced motion it all stays off.
 */
type Lenis = import("lenis").default;
type Gsap = typeof import("gsap").gsap;

const reduced = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

// Shared between the global <Motion/> (layout) and each page's <Reveals/>.
const shared: { lenis: Lenis | null; gsap: { gsap: Gsap; refresh: () => void } | null } = { lenis: null, gsap: null };

export function Motion({ viewLabel }: { viewLabel: string }) {
  // Once: smooth scroll, the frame loop, pointer effects and the intro.
  useEffect(() => {
    document.documentElement.classList.add("hydrated"); // cancels the pre-paint failsafe
    if (reduced()) {
      document.getElementById("intro")?.remove();
      return;
    }
    let cancelled = false;
    const cursor = document.getElementById("cursor");
    const fine = matchMedia("(hover:hover) and (pointer:fine)");
    const ui = {
      px: -1,
      py: -1,
      cx: 0,
      cy: 0,
      lastMove: 0,
      lastY: -1,
      mag: null as HTMLElement | null,
      zoom: null as HTMLElement | null,
    };
    const eyes = new Map<SVGGElement, { x: number; y: number }>();

    void Promise.all([import("gsap"), import("gsap/ScrollTrigger"), import("lenis")]).then(([g, st, L]) => {
      if (cancelled) return;
      g.gsap.registerPlugin(st.ScrollTrigger);
      document.documentElement.classList.add("has-gsap");
      const smooth = new L.default({
        duration: 1.2,
        easing: (t) => Math.min(1, 1.001 - Math.pow(2, -10 * t)),
        smoothWheel: true,
      });
      smooth.on("scroll", st.ScrollTrigger.update);
      g.gsap.ticker.add((time) => smooth.raf(time * 1000));
      g.gsap.ticker.lagSmoothing(0);
      shared.lenis = smooth;
      shared.gsap = { gsap: g.gsap, refresh: () => st.ScrollTrigger.refresh() };
      window.dispatchEvent(new Event("primzee:motion"));
    });

    const onPointer = (e: PointerEvent) => {
      if (e.pointerType !== "mouse") return;
      if (ui.px < 0) {
        ui.cx = e.clientX;
        ui.cy = e.clientY;
      }
      ui.px = e.clientX;
      ui.py = e.clientY;
      ui.lastMove = performance.now();
      const target = e.target instanceof Element ? e.target : null;
      const labelled = target?.closest<HTMLElement>("[data-cursor]");
      cursor?.classList.toggle("on", !!labelled);
      if (labelled && cursor?.firstElementChild)
        cursor.firstElementChild.textContent = labelled.dataset.cursor || viewLabel;
      const magnet = target?.closest<HTMLElement>(".magnetic") ?? null;
      if (ui.mag && ui.mag !== magnet) ui.mag.style.translate = "";
      ui.mag = magnet;
      if (magnet) {
        const r = magnet.getBoundingClientRect();
        magnet.style.translate = `${((e.clientX - r.left - r.width / 2) * 0.25).toFixed(1)}px ${((e.clientY - r.top - r.height / 2) * 0.38).toFixed(1)}px`;
      }
      const stage = target?.closest<HTMLElement>(".pdp__stage") ?? null;
      if (ui.zoom && ui.zoom !== stage) ui.zoom.classList.remove("zoom");
      ui.zoom = stage;
      if (stage && stage.dataset.view !== "preview") {
        const r = stage.getBoundingClientRect();
        stage.style.setProperty("--zx", (((e.clientX - r.left) / r.width) * 100).toFixed(1) + "%");
        stage.style.setProperty("--zy", (((e.clientY - r.top) / r.height) * 100).toFixed(1) + "%");
        stage.classList.add("zoom");
      }
    };
    const onLeave = () => {
      cursor?.classList.remove("on");
      ui.zoom?.classList.remove("zoom");
      ui.px = -1;
    };

    let frame = 0;
    const loop = (time: number) => {
      frame = requestAnimationFrame(loop);
      const y = scrollY,
        vh = innerHeight;
      if (y !== ui.lastY) {
        document.querySelectorAll<HTMLElement>("[data-parallax]").forEach((el) => {
          const r = el.parentElement!.getBoundingClientRect();
          if (r.bottom < -200 || r.top > vh + 200) return;
          el.style.translate = `0 ${(-(r.top + r.height / 2 - vh / 2) * Number(el.dataset.parallax)).toFixed(1)}px`;
        });
        ui.lastY = y;
      }
      if (fine.matches && ui.px >= 0 && cursor) {
        ui.cx += (ui.px - ui.cx) * 0.2;
        ui.cy += (ui.py - ui.cy) * 0.2;
        cursor.style.translate = `${ui.cx.toFixed(1)}px ${ui.cy.toFixed(1)}px`;
      }
      const live = fine.matches && time - ui.lastMove < 2500 && ui.px >= 0;
      document.querySelectorAll<SVGGElement>(".eye .eye__iris").forEach((iris) => {
        const r = (iris.ownerSVGElement ?? iris).getBoundingClientRect();
        if (r.bottom < 0 || r.top > vh || !r.width) return;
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

    const intro = document.getElementById("intro");
    if (intro) {
      try {
        sessionStorage.setItem("primzee-intro", "1");
      } catch {
        /* blocked storage: intro may replay */
      }
      const end = () => {
        intro.classList.add("out");
        setTimeout(() => intro.remove(), 1300);
      };
      intro.addEventListener("click", end, { once: true });
      setTimeout(end, 1750);
    }

    return () => {
      cancelled = true;
      cancelAnimationFrame(frame);
      document.removeEventListener("pointermove", onPointer);
      document.documentElement.removeEventListener("mouseleave", onLeave);
      shared.lenis?.destroy();
    };
  }, [viewLabel]);

  return null;
}

/**
 * Per page: reveal-on-scroll and the page's GSAP parallax. Rendered at the end of each page (and inside any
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
      { rootMargin: "0px 0px -8% 0px" },
    );
    const still = reduced();
    const watch = (root: ParentNode) =>
      root.querySelectorAll("[data-reveal]:not(.in)").forEach((el) => {
        if (still) return el.classList.add("in");
        if (el.getBoundingClientRect().top < innerHeight * 0.92) requestAnimationFrame(() => el.classList.add("in"));
        else io.observe(el);
      });
    watch(main);
    const added = new MutationObserver((records) =>
      records.forEach((r) => r.addedNodes.forEach((n) => n instanceof Element && watch(n.parentNode ?? n))),
    );
    added.observe(main, { childList: true, subtree: true });

    let context: { revert: () => void } | undefined;
    const build = () => {
      const g = shared.gsap;
      if (!g || still) return;
      context?.revert();
      context = g.gsap.context(() => {
        const st = (trigger: string, start = "top bottom") => ({ trigger, start, end: "bottom top", scrub: true });
        if (document.querySelector(".hero"))
          g.gsap.to(".hero__img img", { yPercent: 7, ease: "none", scrollTrigger: st(".hero", "top top") });
        if (document.querySelector(".lookbook"))
          g.gsap.fromTo(
            ".lookbook__main img",
            { yPercent: -5 },
            { yPercent: 5, ease: "none", scrollTrigger: st(".lookbook") },
          );
        if (document.querySelector(".statement"))
          g.gsap.fromTo(
            ".st-img--lens .lens",
            { rotate: -120 },
            { rotate: 120, ease: "none", scrollTrigger: st(".statement") },
          );
        if (document.querySelector(".bento"))
          g.gsap.fromTo(".bt--daily img", { yPercent: -6 }, { yPercent: 6, ease: "none", scrollTrigger: st(".bento") });
      });
      g.refresh();
    };
    build();
    window.addEventListener("primzee:motion", build);

    // Next restores scroll on back/forward; only a #section link needs Lenis to glide there.
    const target = location.hash && document.getElementById(location.hash.slice(1));
    if (target) shared.lenis?.scrollTo(target, { offset: -60, duration: 1.6 });

    return () => {
      io.disconnect();
      added.disconnect();
      context?.revert();
      window.removeEventListener("primzee:motion", build);
    };
  }, [pathname]);

  return null;
}
