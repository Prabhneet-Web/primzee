"use client";

import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { flushSync } from "react-dom";
import Image from "next/image";

import { Ink } from "@/components/ink";
import { blink, bloom, landed } from "@/components/open";
import { irisOf, pupilsOf } from "@/lib/eyes";

export type Slide = {
  key: string;
  label: string; // what the picture shows: read out, and under its small picture
  node: ReactNode; // fills the stage: <Shown>, <Image className="stage__photo"> or anything of its own
  thumb: ReactNode;
};

/** The pictures of a product page: they slide under the finger (the browser's own scrolling, so the arrow keys work
 *  too), with their place on a thin line below; on a computer the small pictures. `children` lies over them and stays
 *  put (a tag, a button). Without JavaScript they still slide. */
export function Stage({
  slides,
  index,
  onIndex,
  label,
  children,
}: {
  slides: Slide[];
  index: number;
  onIndex: (index: number) => void;
  label: string;
  children?: ReactNode;
}) {
  const track = useRef<HTMLDivElement>(null);
  const going = useRef<number | null>(index); // on its way to a tapped picture: those it passes aren't chosen
  const first = useRef(true);
  const at = () => {
    const el = track.current!;
    return Math.round(Math.abs(el.scrollLeft) / el.clientWidth); // Arabic counts below zero
  };
  useEffect(() => {
    const el = track.current!;
    if (at() !== index) {
      going.current = index;
      const way = getComputedStyle(el).direction === "rtl" ? -1 : 1;
      el.scrollTo({ left: way * index * el.clientWidth, behavior: first.current ? "instant" : "auto" });
    } else going.current = null;
    first.current = false;
  }, [index]);
  useEffect(() => {
    landed(track.current!.querySelector("img")); // the card's picture gives way to this page's own
  }, []);

  return (
    <div className="stage">
      <div className="stage__view">
        <div
          className="stage__track"
          ref={track}
          tabIndex={slides.length > 1 ? 0 : undefined} // arrow keys slide it
          role="group"
          aria-label={label}
          onPointerDown={() => (going.current = null)}
          onScroll={() => {
            if (going.current === null) return at() !== index && onIndex(at());
            if (going.current === at()) going.current = null;
          }}
        >
          {slides.map((s) => (
            <div className="stage__slide" key={s.key}>
              {s.node}
            </div>
          ))}
        </div>
        {children}
      </div>
      {slides.length > 1 && (
        <>
          <span
            className="stage__line"
            style={{ "--n": slides.length, "--at": index } as CSSProperties}
            aria-hidden="true"
          />
          <div className="stage__thumbs" role="group" aria-label={label}>
            {slides.map((s, i) => (
              <button
                type="button"
                key={s.key}
                className="stage__thumb"
                aria-pressed={i === index}
                onClick={() => onIndex(i)}
              >
                <span className="stage__mini" aria-hidden="true">
                  {s.thumb}
                </span>
                <span className="stage__label">{s.label}</span>
              </button>
            ))}
            <Ink />
          </div>
        </>
      )}
    </div>
  );
}

export const SIZES = "(max-width: 960px) 100vw, 54vw"; // of a photo that fills the stage

/** A photo on the stage that changes in its place when `src` does. The new one waits until it can be drawn, then lies
 *  over the old: another colour in the same eye opens from the pupil, another person comes with a blink, anything else
 *  as a soft fade. The last choice lies on top, so it wins however fast they come. */
export function Shown({
  src,
  alt,
  kind,
  first = false,
  className = "stage__photo",
}: {
  src: string;
  alt: string;
  kind?: "eye" | "face";
  first?: boolean; // the picture the page opens with
  className?: string;
}) {
  const [drawn, setDrawn] = useState([src]); // those that can be drawn, the newest on top
  const at = drawn.indexOf(src);
  if (at >= 0 && at < drawn.length - 1) setDrawn([...drawn.toSpliced(at, 1), src]); // back to one that's underneath
  const top = useRef<HTMLImageElement>(null);
  const was = useRef(src);
  useEffect(() => {
    const img = top.current!,
      from = was.current;
    if (from === src) return;
    let wanted = true;
    const settle = () => flushSync(() => setDrawn((s) => (s.includes(src) ? s.slice(s.indexOf(src)) : s))); // what lay under it goes
    void img
      .decode()
      .catch(() => {})
      .then(async () => {
        if (!wanted || !img.naturalWidth) return; // a photo that doesn't come: the one before stays
        was.current = src;
        setDrawn((s) => [...s.filter((x) => x !== src), src]);
        if (kind === "eye" && irisOf(from).flip === irisOf(src).flip) await bloom(img, irisOf(src));
        else if (kind && !sameFace(from, src)) return blink(img.parentElement!, settle);
        else await img.animate({ opacity: [0, 1] }, { duration: 340, easing: "ease-in-out", fill: "both" }).finished;
        settle();
      });
    return () => {
      wanted = false;
    };
  }, [src, kind]);
  return (
    <span className="shown">
      {(at < 0 ? [...drawn, src] : drawn).map((s) => (
        <Image
          key={s}
          ref={s === src ? top : undefined}
          className={className}
          src={s}
          alt={s === src ? alt : ""}
          width={1000}
          height={1000}
          sizes={SIZES}
          priority={first}
          loading={first ? undefined : "eager"} // the next picture is there before the finger pulls it in
        />
      ))}
    </span>
  );
}

/** The same woman in the same pose: her eyes are in the same place. */
function sameFace(a: string, b: string) {
  const p = pupilsOf(a),
    q = pupilsOf(b);
  return Boolean(p && q && Math.hypot(p.left.x - q.left.x, p.left.y - q.left.y, p.right.x - q.right.x) < 0.03);
}
