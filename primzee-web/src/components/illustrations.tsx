"use client";

import Image from "next/image";
import { useId, type CSSProperties } from "react";

/** Mixes two #rrggbb colours: t=0 -> a, t=1 -> b. */
function mixHex(a: string, b: string, t: number): string {
  const rgb = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const A = rgb(a),
    B = rgb(b);
  return (
    "#" +
    A.map((v, i) =>
      Math.round(v + (B[i] - v) * t)
        .toString(16)
        .padStart(2, "0"),
    ).join("")
  );
}

export function irisVars(hex: string): CSSProperties {
  const base = /^#[0-9a-f]{6}$/i.test(hex) ? hex : "#5b4a3a";
  return {
    "--iris-1": mixHex(base, "#ffffff", 0.42),
    "--iris-2": base,
    "--iris-3": mixHex(base, "#120a06", 0.58),
  } as CSSProperties;
}

export const NATURAL_IRIS = "#4a3527";

// Deterministic geometry from the mockup (same seed, so the iris looks identical).
const FIBRES = (() => {
  let seed = 7;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  return Array.from({ length: 190 }, (_, i) => {
    const a = (i / 190) * Math.PI * 2 + rand() * 0.03,
      r1 = 34 + rand() * 10,
      r2 = 68 + rand() * 26,
      b = (rand() - 0.5) * 0.14;
    return {
      cls: i % 3 ? "fl" : "fd",
      d: `M${(300 + Math.cos(a) * r1).toFixed(1)} ${(180 + Math.sin(a) * r1).toFixed(1)}L${(300 + Math.cos(a + b) * r2).toFixed(1)} ${(180 + Math.sin(a + b) * r2).toFixed(1)}`,
    };
  });
})();

const LID = "M60 180C160 62 440 62 540 180C440 290 160 290 60 180Z";

const LASHES = (() => {
  type P = [number, number];
  const bez = (p0: P, p1: P, p2: P, p3: P, t: number): P => {
    const u = 1 - t;
    return [0, 1].map(
      (k) => u * u * u * p0[k] + 3 * u * u * t * p1[k] + 3 * u * t * t * p2[k] + t * t * t * p3[k],
    ) as P;
  };
  const upper: [P, P, P, P] = [
    [60, 180],
    [160, 62],
    [440, 62],
    [540, 180],
  ];
  const lower: [P, P, P, P] = [
    [60, 180],
    [160, 290],
    [440, 290],
    [540, 180],
  ];
  const out: string[] = [];
  for (let i = 0; i < 26; i++) {
    const t = 0.1 + i * 0.032,
      [x, y] = bez(...upper, t),
      [x2, y2] = bez(...upper, t + 0.01);
    let nx = y2 - y,
      ny = -(x2 - x);
    const len = Math.hypot(nx, ny);
    nx /= len;
    ny /= len;
    const l = 16 + 30 * Math.sin((Math.PI * (t - 0.05)) / 0.9),
      ex = x + nx * l + l * 0.6 * (t - 0.4),
      ey = y + ny * l;
    out.push(
      `M${x.toFixed(1)} ${y.toFixed(1)}Q${(x + nx * l * 0.6).toFixed(1)} ${(y + ny * l * 0.6 - 2).toFixed(1)} ${ex.toFixed(1)} ${ey.toFixed(1)}`,
    );
  }
  for (let i = 0; i < 14; i++) {
    const t = 0.3 + i * 0.045,
      [x, y] = bez(...lower, t),
      l = 5 + 5 * Math.sin((Math.PI * (t - 0.25)) / 0.75);
    out.push(`M${x.toFixed(1)} ${y.toFixed(1)}L${(x + l * (t - 0.5)).toFixed(1)} ${(y + l).toFixed(1)}`);
  }
  return out;
})();

const Fibres = () => (
  <g>
    {FIBRES.map((f, i) => (
      <path key={i} className={f.cls} d={f.d} />
    ))}
  </g>
);

/** The product lens render (vector), tinted by the shade hex. */
export function LensSvg({ hex, label }: { hex: string; label?: string }) {
  const id = useId().replace(/:/g, "");
  return (
    <svg
      className="lens"
      viewBox="0 0 400 400"
      style={irisVars(hex)}
      {...(label ? { role: "img", "aria-label": label } : { "aria-hidden": true })}
    >
      <defs>
        <radialGradient id={`${id}b`} cx="42%" cy="36%" r="72%">
          <stop offset="0" stopColor="#fff" stopOpacity=".96" />
          <stop offset=".72" stopColor="#eef1f3" stopOpacity=".6" />
          <stop offset="1" stopColor="#c9d1d7" stopOpacity=".95" />
        </radialGradient>
        <radialGradient id={`${id}i`}>
          <stop offset="0" className="s1" />
          <stop offset=".44" className="s1" />
          <stop offset=".7" className="s2" />
          <stop offset=".93" className="s3" />
          <stop offset="1" stopColor="#140c08" />
        </radialGradient>
        <mask id={`${id}m`}>
          <rect width="400" height="400" fill="#fff" />
          <circle cx="200" cy="200" r="46" fill="#000" />
        </mask>
        <linearGradient id={`${id}h`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#fff" stopOpacity=".95" />
          <stop offset=".6" stopColor="#fff" stopOpacity="0" />
        </linearGradient>
        <filter id={`${id}s`} x="-30%" y="-200%" width="160%" height="500%">
          <feGaussianBlur stdDeviation="9" />
        </filter>
      </defs>
      <ellipse className="lens__shadow" cx="200" cy="384" rx="124" ry="10" filter={`url(#${id}s)`} />
      <circle className="lens__body" cx="200" cy="200" r="168" fill={`url(#${id}b)`} />
      <g mask={`url(#${id}m)`}>
        <circle cx="200" cy="200" r="122" fill={`url(#${id}i)`} />
        <g transform="translate(200 200) scale(1.27) translate(-300 -180)">
          <Fibres />
          <circle cx="300" cy="180" r="52" className="eye__collar" />
        </g>
        <circle cx="200" cy="200" r="121" fill="none" stroke="#140c08" strokeWidth="5" opacity=".5" />
      </g>
      <circle cx="200" cy="200" r="167" fill="none" stroke="#fff" strokeWidth="2.5" opacity=".9" />
      <circle className="lens__edge" cx="200" cy="200" r="168" fill="none" />
      <path
        d="M90 132A132 132 0 0 1 198 66"
        fill="none"
        stroke={`url(#${id}h)`}
        strokeWidth="11"
        strokeLinecap="round"
      />
      <ellipse cx="284" cy="270" rx="15" ry="7" transform="rotate(-38 284 270)" fill="#fff" opacity=".6" />
    </svg>
  );
}

/** A product's small picture in the bag, an order or the compare tray: the lens drawn in its shade, anything else in
 *  its photo. */
export function ItemPic({
  kind,
  hex,
  image,
  size = 120,
}: {
  kind?: string;
  hex: string;
  image?: string;
  size?: number;
}) {
  if (!kind || kind === "lenses") return <LensSvg hex={hex} />;
  return image ? <Image className="itempic" src={image} alt="" width={160} height={160} sizes={`${size}px`} /> : null;
}

/** The illustrated eye used by the Shade Studio and the product page's "Shade preview" view. */
export function EyeSvg({ hex, evening = false, label }: { hex: string; evening?: boolean; label: string }) {
  const id = useId().replace(/:/g, "");
  return (
    <svg
      className={`eye${evening ? " is-evening" : ""}`}
      viewBox="0 0 600 360"
      role="img"
      aria-label={label}
      style={{ ...irisVars(hex), "--pupil": evening ? 1.3 : 0.85 } as CSSProperties}
    >
      <defs>
        <clipPath id={`${id}-lid`}>
          <path d={LID} />
        </clipPath>
        <radialGradient id={`${id}-sc`} cx="50%" cy="46%" r="62%">
          <stop offset="0" stopColor="#F4EEE6" />
          <stop offset=".65" stopColor="#D9CFC3" />
          <stop offset="1" stopColor="#7d7266" />
        </radialGradient>
        <radialGradient id={`${id}-ir`}>
          <stop offset="0" className="s1" />
          <stop offset=".36" className="s1" />
          <stop offset=".62" className="s2" />
          <stop offset=".9" className="s3" />
          <stop offset="1" stopColor="#140c08" />
        </radialGradient>
        <linearGradient id={`${id}-sh`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#1a100a" stopOpacity=".7" />
          <stop offset=".45" stopColor="#1a100a" stopOpacity="0" />
        </linearGradient>
      </defs>
      <path className="eye__crease" d="M92 138C190 44 420 44 512 134" />
      <g clipPath={`url(#${id}-lid)`}>
        <rect width="600" height="360" fill={`url(#${id}-sc)`} />
        {/* Motion moves it by its transform, sometimes before this part has hydrated: not a mismatch. */}
        <g className="eye__iris" suppressHydrationWarning>
          <circle cx="300" cy="180" r="96" fill={`url(#${id}-ir)`} />
          <Fibres />
          <circle cx="300" cy="180" r="52" className="eye__collar" />
          <circle cx="300" cy="180" r="94" className="eye__limbal" />
          <circle cx="300" cy="180" r="30" className="eye__pupil" />
          <ellipse cx="334" cy="146" rx="15" ry="10" className="eye__glint" />
          <circle cx="276" cy="214" r="4" className="eye__glint eye__glint--sm" />
        </g>
        <rect width="600" height="360" fill={`url(#${id}-sh)`} />
        <rect width="600" height="360" className="eye__dusk" />
      </g>
      <path className="eye__line" d={LID} />
      <g className="eye__lashes">
        {LASHES.map((d, i) => (
          <path key={i} style={{ "--l": i } as CSSProperties} d={d} />
        ))}
      </g>
    </svg>
  );
}
