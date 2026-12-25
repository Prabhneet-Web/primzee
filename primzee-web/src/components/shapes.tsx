import Image from "next/image";
import type { CSSProperties, SVGProps } from "react";

import type { Filter } from "@/components/shop/state";

const LINE: SVGProps<SVGSVGElement> = {
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.3,
  strokeLinecap: "round",
  strokeLinejoin: "round",
  "aria-hidden": true,
};

// One lens of a frame, in a 20 × 16 box with the bridge on its right; the other lens is its mirror.
const FRAMES: Record<string, string> = {
  round: "M18 8A7 7 0 1 1 4 8a7 7 0 0 1 14 0Z",
  oval: "M18 8c0 3-3.4 5-8 5s-8-2-8-5 3.4-5 8-5 8 2 8 5Z",
  square: "M6 2h10a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2Z",
  rectangle: "M3 3.5h13a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2Z",
  cat_eye: "M1 2c5 0 12 .5 16 2 1.5 3-1 9-7 9S3 9 1 2Z",
  aviator: "M3 3h12c2 0 3 1.5 3 3 0 5-3.5 9-8 9S2 10 2 5c0-1.3.3-2 1-2Z",
  browline: "M2 3.5h16M3 5c0 5 2.5 9 7 9s7-4 7-9",
  butterfly: "M1 2h14c2 0 3 1.5 3 3 0 4-4 6-8 8-5 2-9-3-9-11Z",
  geometric: "M6 2h8l4 6-4 6H6L2 8l4-6Z",
};
// Lash lengths from the inner corner to the outer one.
const LASHES: Record<string, string> = {
  natural: "345555543",
  classic: "456777765",
  wispy: "475859685",
  cat_eye: "234567899",
  doll_eye: "456898654",
  volume: "6777888777766",
  dramatic: "788999999887",
  hybrid: "48585969585",
  fox_eye: "1234568999",
  russian_volume: "677888888776677",
  mega_volume: "88999999999988",
  wet_look: "37373939373",
  manga: "39339339339",
};

// How far each lash curl lifts from the lid, as the end of a curve that starts flat.
const CURLS: Record<string, string> = {
  j: "M2 13q12 1 18-2",
  b: "M2 13q12 1 17-4",
  c: "M2 13q13 1 15-7",
  cc: "M2 13q14 1 14-9",
  d: "M2 13q15 1 12-11",
  dd: "M2 13q17 0 10-12",
  l: "M2 13h8q5-1 7-10",
  l_plus: "M2 13h9q4-2 4-11",
  m: "M2 13h10q3-3 1-11",
  u: "M2 13q20 0 9-12q-2-1-4 1",
};

/** A filter choice's picture: its photo from PRIMZEE Admin, else its colour, else its line drawing. */
export function OptionPic({ of, option: o }: { of: string; option: Filter["options"][number] }) {
  if (o.image_url) return <Image src={o.image_url} alt="" width={144} height={144} sizes="72px" />;
  if (o.color_hex) return <i className="iris" style={{ "--c": o.color_hex } as CSSProperties} />;
  return ShapeIcon({ of, code: o.value }) ?? <b aria-hidden="true">{o.value_label[0]}</b>;
}

/** A line drawing of a frame shape, lash style or curl, beside its name. A choice staff add later has just its name. */
export function ShapeIcon({ of, code }: { of: string; code: string }) {
  const frame = of === "frame_shape" ? FRAMES[code] : undefined;
  const lashes = of === "lash_style" ? LASHES[code] : undefined;
  const curl = of === "lash_curl" ? CURLS[code] : undefined;
  if (curl)
    return (
      <svg className="shape" viewBox="0 0 24 16" width={24} height={16} {...LINE}>
        <path d={curl} />
      </svg>
    );
  if (!frame && !lashes) return null;
  return (
    <svg className="shape" viewBox="0 0 40 16" width={40} height={16} {...LINE}>
      {frame && (
        <>
          <path d={frame} />
          <path d={frame} transform="matrix(-1 0 0 1 40 0)" />
          <path d="M18 6.5q2-1.5 4 0" />
        </>
      )}
      {lashes && (
        <>
          <path d="M4 12q16 5 32 0" />
          {[...lashes].map((length, i) => {
            const x = 4 + (32 * i) / (lashes.length - 1);
            const y = 12 + 2.5 * (1 - ((x - 20) / 16) ** 2); // on the lid line
            return (
              <path
                key={i}
                d={`M${x} ${y}q${(x - 20) / 16} ${-Number(length) * 0.7} ${(x - 20) / 5} ${-Number(length) * 1.2}`}
              />
            );
          })}
        </>
      )}
    </svg>
  );
}
