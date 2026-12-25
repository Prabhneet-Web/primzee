"use client";

import { useEffect, useRef, useState, type PointerEvent, type ReactNode } from "react";
import { flushSync } from "react-dom";

import type { Dictionary } from "@/app/[lang]/dictionaries";
import { settled, still } from "@/components/open";
import { TryOnLink } from "@/components/TryOn";
import { Face } from "@/components/ui";

export type ScanShade = { sku: string; href: string; name: string; price: string; face: string };

const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));
const GLIDE = "cubic-bezier(.45,.05,.15,1)"; // --close in globals.css

/** One woman, two shades, and a line between them. The line crosses her face by itself twice when the band comes to
 *  rest on the screen, then stays in the middle, an eye in each shade; on a phone it just moves to the middle. A
 *  finger or the mouse can hold it; a pair of eyes puts that shade on her. "Open the camera" starts with the shade that
 *  shows more. Only transforms move, by Web Animations; holding the line sets one property (--p) on the photo. */
export function Scan({ shades, d, children }: { shades: ScanShade[]; d: Dictionary["home"]; children: ReactNode }) {
  // `at`: the shade she wears; `next`: the one the line uncovers over it, from the line's start side (-1: none);
  // `lead`: whichever shows more.
  const [{ at, next, lead }, draw] = useState({ at: 0, next: -1, lead: 0 });
  const [playing, setPlaying] = useState(false);
  const view = useRef<HTMLDivElement>(null);
  // The same, as it is this instant, with how far the line has come (0 to 1). A new `job` ends the one before it.
  const now = useRef({ at: 0, next: -1, p: 0, from: 0, job: 0, moves: [] as Animation[] });
  const down = useRef<{ x: number; y: number; held: boolean } | null>(null);
  const names = next >= 0 && next !== at ? [next, at] : [at];

  const put = (change: Partial<typeof now.current>) => {
    const n = Object.assign(now.current, change);
    flushSync(() => draw({ at: n.at, next: n.next, lead: n.next >= 0 && n.p >= 0.5 ? n.next : n.at }));
  };
  const place = (p: number) => {
    now.current.p = p;
    view.current?.style.setProperty("--p", String(p));
  };
  /** Stops the line where it is. */
  const halt = () => {
    const n = now.current;
    const done = n.moves[0]?.effect?.getComputedTiming().progress;
    if (typeof done === "number") place(n.from + (n.p - n.from) * done);
    n.moves.forEach((a) => a.cancel());
    n.moves = [];
  };
  /** The line glides to `p`; false when something else took over on the way. */
  const glide = (p: number, ms: number) => {
    halt();
    const n = now.current,
      from = n.p,
      way = getComputedStyle(view.current!).direction === "rtl" ? -1 : 1;
    place(p); // where it rests when the animations below end
    put({ from });
    if (still()) return Promise.resolve(true);
    n.moves = [...view.current!.querySelectorAll(".scan__move")].map((el, i) => {
      const x = (q: number) => `translateX(${(q - 1) * 100 * way * (i === 1 ? -1 : 1)}%)`; // the photo inside stays still
      const ends = [{ transform: x(from) }, { transform: x(p) }];
      const line = [
        { ...ends[0], opacity: +(from > 0 && from < 1) }, // it comes and goes just inside the photo's edges
        { opacity: 1, offset: 0.08 },
        { opacity: 1, offset: 0.92 },
        { ...ends[1], opacity: +(p > 0 && p < 1) },
      ];
      return el.animate(i === 2 ? line : ends, { duration: ms, easing: GLIDE });
    });
    return Promise.all(n.moves.map((a) => a.finished)).then(
      () => true,
      () => false,
    );
  };
  /** At either end of the photo there's one shade again. The photo under it is drawn before the one on top goes. */
  const settle = async () => {
    const n = now.current,
      job = n.job;
    if (n.p === 1) {
      put({ at: n.next });
      await view.current
        ?.querySelector<HTMLImageElement>(".scan__at img")
        ?.decode()
        .catch(() => {});
      if (job !== n.job) return;
    }
    place(0);
    put({ next: -1 });
  };
  const uncover = async (k: number, ms: number, to = 1) => {
    const n = now.current,
      job = ++n.job,
      mine = () => job === n.job;
    halt();
    if (n.next >= 0 && k !== n.next) {
      if (!(await glide(k === n.at ? 0 : Math.round(n.p), k === n.at ? ms : 180)) || !mine()) return false;
      await settle();
      if (!mine()) return false;
    }
    if (k === n.at) return true;
    if (n.next !== k) {
      place(0);
      put({ next: k });
      await view.current
        ?.querySelector<HTMLImageElement>(".scan__next img")
        ?.decode()
        .catch(() => {});
      if (!mine()) return false;
    }
    if (!(await glide(to, ms)) || !mine()) return false;
    if (to === 1) await settle();
    return mine();
  };
  const play = async () => {
    const n = now.current;
    setPlaying(true);
    for (const [rest, ms, to] of matchMedia("(max-width:800px)").matches
      ? [[0, 500, 0.5]]
      : [
          [500, 2100, 1],
          [1300, 2100, 1],
          [1300, 1200, 0.5],
        ]) {
      const job = n.job;
      await wait(rest);
      if (job !== n.job || !(await uncover((n.at + 1) % shades.length, ms, to))) return;
    }
    setPlaying(false);
  };
  const stop = () => {
    now.current.job++;
    halt();
    setPlaying(false);
  };

  useEffect(() => {
    const n = now.current;
    const start = still() ? undefined : settled(view.current!, () => void play());
    return () => {
      start?.();
      n.job++;
      n.moves.forEach((a) => a.cancel());
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, when the band opens
  }, []);

  const hold = (e: PointerEvent) => {
    const n = now.current,
      box = view.current!.getBoundingClientRect();
    const x = Math.min(1, Math.max(0, (e.clientX - box.left) / box.width));
    place(getComputedStyle(view.current!).direction === "rtl" ? 1 - x : x);
    const more = n.p >= 0.5 ? n.next : n.at;
    draw((was) => (was.lead === more ? was : { ...was, lead: more }));
  };
  const grab = (e: PointerEvent) => {
    const n = now.current;
    down.current!.held = true;
    view.current!.setPointerCapture(e.pointerId);
    stop();
    if (n.next < 0) put({ next: (n.at + 1) % shades.length });
    hold(e);
  };
  const letGo = () => {
    const { p } = now.current;
    if (down.current?.held && (p < 0.06 || p > 0.94)) {
      place(Math.round(p));
      void settle();
    }
    down.current = null;
  };

  return (
    <div className="scan">
      <figure className="scan__fig">
        <div
          className="scan__view"
          ref={view}
          onPointerDown={(e) => {
            if (e.button || (e.target as Element).closest("button")) return;
            down.current = { x: e.clientX, y: e.clientY, held: false };
            if (e.pointerType === "mouse") grab(e);
          }}
          onPointerMove={(e) => {
            const from = down.current;
            if (!from) return;
            if (from.held) return hold(e);
            const x = Math.abs(e.clientX - from.x);
            if (x > 8 && x > Math.abs(e.clientY - from.y)) grab(e); // up and down still scrolls the page
          }}
          onPointerUp={letGo}
          onPointerCancel={letGo}
        >
          <span className="scan__at">
            <Face src={shades[at].face} span={0.35} sizes="(max-width: 760px) 130vw, 60vw" decoding="sync" />
          </span>
          <span className="scan__next scan__move">
            <span className="scan__move">
              {next >= 0 && (
                <Face
                  key={next}
                  src={shades[next].face}
                  span={0.35}
                  sizes="(max-width: 760px) 130vw, 60vw"
                  loading="eager"
                  decoding="sync"
                />
              )}
            </span>
          </span>
          <span className="scan__line scan__move" />
          <button
            type="button"
            className="scan__pause"
            aria-label={playing ? d.heroPause : d.heroPlay}
            onClick={() => (playing ? stop() : void play())}
          >
            <svg viewBox="0 0 24 24" width={18} height={18} fill="currentColor" aria-hidden="true">
              <path d={playing ? "M8 6h3v12H8zM13 6h3v12h-3z" : "M9 6l9 6-9 6Z"} />
            </svg>
          </button>
        </div>
        {/* Each name stands under its half of the photo. */}
        <figcaption className="scan__names">
          {names.map((i) => (
            <span key={i} data-on={i === lead || undefined}>
              {shades[i].name}
            </span>
          ))}
        </figcaption>
      </figure>
      <div className="scan__shades" role="group" aria-label={d.pickerLabel}>
        {shades.map((s, i) => (
          <button
            key={s.sku}
            type="button"
            aria-pressed={i === lead}
            onClick={() => {
              setPlaying(false);
              void uncover(i, 500);
            }}
          >
            <span className="scan__eyes">
              <Face src={s.face} span={0.52} sizes="(max-width: 800px) 40vw, 20vw" />
            </span>
            <b>{s.name}</b> <span className="price">{s.price}</span>
          </button>
        ))}
      </div>
      <div className="scan__words">
        {children}
        <TryOnLink sku={shades[lead].sku} href={shades[lead].href} className="btn">
          {d.tryOpen}
        </TryOnLink>
      </div>
    </div>
  );
}
