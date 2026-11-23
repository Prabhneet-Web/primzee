"use client";

import { useEffect, useRef, useState } from "react";

type Frame = { media_url: string; alt_text: string };

/**
 * A 360° turn from staff-uploaded frames (PRIMZEE Admin › shade › 360° view). Drag across the photo (one width =
 * one full turn) or use the slider; arrow keys work on the slider. Vertical swipes still scroll the page.
 * Frames load only once this view is opened.
 */
export function Spin360({ frames, label }: { frames: Frame[]; label: string }) {
  const [i, setI] = useState(0);
  const drag = useRef<{ x: number; from: number } | null>(null);
  const n = frames.length;

  useEffect(() => {
    for (const f of frames) new Image().src = f.media_url; // warm the cache so dragging doesn't flicker
  }, [frames]);

  const frame = frames[i] ?? frames[0];
  if (!frame) return null;
  return (
    <div
      className="spin360"
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        drag.current = { x: e.clientX, from: i };
      }}
      onPointerMove={(e) => {
        if (!drag.current) return;
        const turned = Math.round(((e.clientX - drag.current.x) / e.currentTarget.clientWidth) * n);
        setI((((drag.current.from + turned) % n) + n) % n);
      }}
      onPointerUp={() => (drag.current = null)}
      onPointerCancel={() => (drag.current = null)}
    >
      {/* eslint-disable-next-line @next/next/no-img-element -- frames swap many times a second; the optimiser would refetch each */}
      <img src={frame.media_url} alt={frame.alt_text || label} draggable={false} />
      <input
        className="spin360__range"
        type="range"
        min={0}
        max={n - 1}
        value={i}
        aria-label={label}
        aria-valuetext={`${Math.round((i / n) * 360)}°`}
        onChange={(e) => setI(Number(e.target.value))}
        onPointerDown={(e) => e.stopPropagation()} // the slider moves itself, not the drag handler
      />
    </div>
  );
}
