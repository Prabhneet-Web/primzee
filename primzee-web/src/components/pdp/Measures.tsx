import Image from "next/image";
import type { CSSProperties, ReactNode } from "react";

import type { Dictionary } from "@/app/[lang]/dictionaries";
import { ShapeIcon } from "@/components/shapes";
import type { ProductDetail } from "@/lib/api";
import { attr } from "@/lib/attributes";
import { itemOf } from "@/lib/eyes";

import measured from "./measured.json";

type D = Pick<Dictionary, "pdp">;
type Sku = ProductDetail["variants"][number]["skus"][number];
type Media = ProductDetail["media"][number];

/** Where a catalogue photo's own edges are, as shares of it: a frame's left lens and the start of the right one; the
 *  hinge and the tip on its side view; the two ends of a contact lens and how far its rim rises over the line between
 *  them. Measured once for each photo, by its file name.
 *  ponytail: a list in the code, like lib/eyes; Admin's when staff add photos often. */
const edges = (group: keyof typeof measured, photo?: Media) =>
  (measured[group] as Record<string, number[] | undefined>)[
    (photo?.media_url ?? "")
      .split("/")
      .slice(-2)
      .join("/")
      .replace(/\.\w+$/, "")
  ];

/** The left lens's outer edge on the shape's line drawing (40 wide; the bridge is 18 to 22), for a frame whose photo
 *  isn't measured. */
const DRAWN: Record<string, number> = {
  round: 4,
  oval: 2,
  square: 4,
  rectangle: 1,
  cat_eye: 1,
  aviator: 2,
  browline: 3,
  butterfly: 1,
  geometric: 2,
};
const WIDE = 84; // of the plate, in %: the frame
const STRIP = 74; // a lash strip: its fine hairs reach further than its measured width

/** Lines that draw themselves once in view: Reveals adds .in, sometimes before React has woken this part up. */
const DRAW = { "data-reveal": "draw", suppressHydrationWarning: true };

const span = (from: number, to: number) => ({ left: `${from}%`, width: `${to - from}%` });

/** A length with its line: `at` is where on the picture. */
const Dim = ({ name, value, at, top }: { name: string; value: string; at: CSSProperties; top?: boolean }) => (
  <div className={`dim${top ? " dim--top" : ""}`} style={at}>
    <dt>{name}</dt>
    <dd>
      <bdi>{value}</bdi>
    </dd>
  </div>
);

/** The pictures come with the page, after everything above them: there when she scrolls down. */
const AHEAD = { loading: "eager", fetchPriority: "low" } as const;

/** One half of the product's story (.story); the details and the folds are the other. */
const Sheet = ({ d, note, children }: { d: D; note?: string; children: ReactNode }) => (
  <div className="measures" id="measures">
    <div className="measures__head">
      <h2 className="h2">{d.pdp.measures}</h2>
      {note && <p>{note}</p>}
    </div>
    {children}
  </div>
);

export type Fact = { name: string; value: ReactNode; icon?: ReactNode };

/** Names and values in two calm columns; a value can be a picture of itself. */
export const Facts = ({ items }: { items: Fact[] }) => (
  <dl className="facts">
    {items.map((f) => (
      <div key={f.name}>
        <dt>{f.name}</dt>
        <dd>
          {f.icon}
          <bdi>{f.value}</bdi>
        </dd>
      </div>
    ))}
  </dl>
);

const DENSITY = ["ultra_light", "light", "medium", "full", "extra_full", "mega"];

/** A detail as a fact, with the picture it has: a shape's line drawing, a lash's density as steps. */
export function factOf(product: ProductDetail, code: string) {
  const a = attr(product.attributes, code);
  if (!a) return [];
  const step = code === "lash_density" ? DENSITY.indexOf(a.value) : -1;
  const icon =
    step >= 0 ? (
      <span className="density__bar" aria-hidden="true">
        {DENSITY.map((s, i) => (
          <i key={s} className={i <= step ? "is-on" : undefined} />
        ))}
      </span>
    ) : (
      ShapeIcon({ of: code, code: a.value })
    );
  return [{ name: a.attribute_name, value: a.value_label, icon }];
}

/** The three numbers of a frame's size, as Admin has them. */
export const frameSizes = (product: ProductDetail, sku: Sku) =>
  product.item_details.flatMap((i) => {
    const v = i.values.find((x) => x.value === sku.attributes[i.attribute_code]);
    return v ? [{ code: i.attribute_code, name: i.attribute_name, value: v.value_label }] : [];
  });

/** A lash's three lengths; nothing when one is missing. */
export function lashLengths(product: ProductDetail) {
  const lengths = ["lash_inner_length", "lash_center_length", "lash_outer_length"].flatMap(
    (code) => attr(product.attributes, code) ?? [],
  );
  return lengths.length < 3 ? [] : lengths;
}

/** A frame's size, drawn on its own photos: the lens, the bridge, the whole width where Admin has it, and the temple on
 *  the side view. The lines draw themselves again when another size is chosen. */
export function FrameMeasures({
  d,
  product,
  photos,
  sku,
}: {
  d: D;
  product: ProductDetail;
  photos: Media[];
  sku: Sku;
}) {
  const measures = frameSizes(product, sku);
  if (!measures.length) return null;
  const front = photos.find((m) => m.media_role === "packshot" && edges("fronts", m) && itemOf(m.media_url)),
    side = photos.find((m) => edges("sides", m)),
    item = itemOf(front?.media_url);
  const shape = attr(product.attributes, "frame_shape")?.value ?? "";
  // Shares of the photo (or of the drawing) as shares of the plate.
  const on = (v: number) => 50 + (item ? ((v - item.x) * WIDE) / item.w : (v / 40 - 0.5) * WIDE);
  const at = front ? edges("fronts", front) : shape in DRAWN ? [DRAWN[shape], 18, 22] : undefined;
  const ends = edges("sides", side);
  const places: Record<string, CSSProperties | undefined> =
    (at && {
      frame_total_width: span(50 - WIDE / 2, 50 + WIDE / 2),
      frame_lens_width: span(on(at[0]), on(at[1])),
      frame_bridge: span(on(at[1]), on(at[2])),
    }) ||
    {};
  const placed = measures.filter((m) => places[m.code]),
    temple = ends && measures.find((m) => m.code === "frame_temple"),
    rest = measures.filter((m) => !places[m.code] && m !== temple);
  return (
    <Sheet d={d} note={attr(product.attributes, "frame_fit")?.value_label}>
      {(placed.length > 0 || temple) && (
        <div className="fig" dir="ltr">
          {placed.length > 0 && (
            <div className="fig__pic">
              {front && item ? (
                <Image
                  {...AHEAD}
                  alt=""
                  className="put"
                  style={{ "--w": WIDE / item.w, "--x": item.x, "--y": item.y } as CSSProperties}
                  src={front.media_url}
                  width={1400}
                  height={700}
                  sizes="(max-width: 960px) 90vw, 44vw"
                />
              ) : (
                <ShapeIcon of="frame_shape" code={shape} />
              )}
              <dl key={sku.sku_code} {...DRAW}>
                {placed.map((m) => (
                  <Dim key={m.code} {...m} at={places[m.code]!} top={m.code === "frame_total_width"} />
                ))}
              </dl>
            </div>
          )}
          {side && ends && temple && (
            <div className="fig__pic fig__pic--side">
              <Image
                {...AHEAD}
                alt=""
                src={side.media_url}
                width={1400}
                height={560}
                sizes="(max-width: 960px) 90vw, 44vw"
              />
              <dl key={sku.sku_code} {...DRAW}>
                <Dim {...temple} at={span(ends[0] * 100, ends[1] * 100)} />
              </dl>
            </div>
          )}
        </div>
      )}
      {rest.length > 0 && <Facts items={rest} />}
    </Sheet>
  );
}

/** How long a lash is from the inner corner to the outer one: the three lengths staff measure, to scale under the strip,
 *  with the line they make. */
export function LashMeasures({ d, product, photos }: { d: D; product: ProductDetail; photos: Media[] }) {
  const lengths = lashLengths(product);
  if (!lengths.length) return null;
  const strip = photos.find((m) => m.media_role === "packshot" && itemOf(m.media_url)),
    item = itemOf(strip?.media_url);
  const mm = lengths.map((l) => Number(l.value)),
    most = Math.max(...mm);
  const [a, b, c] = mm.map((n) => 100 - (n / most) * 100); // from the top
  return (
    <Sheet d={d}>
      <div className="fig fig--lash" dir="ltr">
        {strip && item && (
          <div className="fig__pic">
            <Image
              {...AHEAD}
              alt=""
              className="put put--strip"
              style={{ "--w": STRIP / item.w, "--x": item.x, "--y": item.y } as CSSProperties}
              src={strip.media_url}
              width={1400}
              height={590}
              sizes="(max-width: 960px) 90vw, 44vw"
            />
          </div>
        )}
        <div className="curve" {...DRAW}>
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
            <path d={`M0 ${a}Q50 ${2 * b - (a + c) / 2} 100 ${c}`} />
          </svg>
          <dl>
            {lengths.map((l, i) => (
              <div
                key={l.attribute_code}
                className="stem"
                style={{ "--i": i, left: `${i * 50}%`, height: `${100 - [a, b, c][i]}%` } as CSSProperties}
              >
                <dt>{l.attribute_name}</dt>
                <dd>
                  <bdi>{l.value_label}</bdi>
                </dd>
              </div>
            ))}
          </dl>
        </div>
      </div>
    </Sheet>
  );
}

/** How wide a contact lens is, and the photo that's measured to show it: of the shade chosen, where it has one. */
export function lensAcross(product: ProductDetail, shade?: string) {
  const across = product.item_details.find((i) => i.attribute_code === "lens_diameter" && i.values.length === 1),
    photos = product.media.filter((m) => m.media_role === "gallery" && edges("lenses", m)),
    photo = photos.find((m) => m.variant_code === shade) ?? photos[0],
    ends = edges("lenses", photo);
  return across && photo && ends && { name: across.attribute_name, value: across.values[0].value_label, photo, ends };
}

/** A contact lens and the line across it. */
export function LensMeasures({ d, product, shade }: { d: D; product: ProductDetail; shade: string }) {
  const drawn = lensAcross(product, shade);
  if (!drawn) return null;
  const [x1, y1, x2, y2, rise] = drawn.ends,
    long = Math.hypot(x2 - x1, y2 - y1);
  // Rounded: a browser and the server differ in the last digits.
  const line = {
    left: `${x1 * 100}%`,
    top: `${y1 * 100}%`,
    "--long": `${(long * 100).toFixed(2)}%`,
    "--turn": `${Math.atan2(y2 - y1, x2 - x1).toFixed(4)}rad`,
    "--rise": `${(rise * 100 + 2.5).toFixed(1)}%`,
  } as CSSProperties;
  return (
    <Sheet d={d}>
      <div className="fig fig--lens" dir="ltr">
        <div className="fig__pic">
          <Image
            {...AHEAD}
            alt=""
            src={drawn.photo.media_url}
            width={800}
            height={800}
            sizes="(max-width: 960px) 80vw, 40vw"
          />
          <dl>
            <Dim name={drawn.name} value={drawn.value} at={{}} />
          </dl>
          <span className="across" {...DRAW} style={line} aria-hidden="true" />
        </div>
      </div>
    </Sheet>
  );
}
