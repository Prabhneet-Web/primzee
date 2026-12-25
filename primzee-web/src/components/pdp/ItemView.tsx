"use client";

import Image from "next/image";
import { useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { flushSync } from "react-dom";

import { still } from "@/components/open";
import { Swatches, Price } from "@/components/ProductCard";
import { useShop } from "@/components/providers";
import { ShapeIcon } from "@/components/shapes";
import { count } from "@/components/Track";
import { TryOnButton } from "@/components/TryOn";
import { Icon } from "@/components/ui";
import type { ProductDetail } from "@/lib/api";
import { detailLabel, highlightsOf, photosOf } from "@/lib/attributes";
import { irisOf, itemOf, pupilsOf } from "@/lib/eyes";
import { t } from "@/lib/format";

import { BuyPanel, stockNote, type PdpProps, type PdpStrings, type Sku } from "./BuyPanel";
import { LensPicker, useLenses } from "./Lenses";
import { FrameMeasures, frameSizes, LashMeasures } from "./Measures";
import { Spin360 } from "./Spin360";
import { SIZES, Stage, type Slide } from "./Stage";

type Axis = { code: string; name: string; options: { value: string; label: string; hint: string }[] };
const SIZE = "size"; // a frame's three numbers are one size, not three choices
const valueOf = (sku: Sku, code: string) => (code === SIZE ? sku.sku_code : sku.attributes[code]);
const ROLES = ["packshot", "eye_closeup", "model", "gallery"]; // the product first, then the eye and the face wearing it

/** What the shopper picks by: a frame's size; a lash's curl, length and pack; whatever Admin says for the rest. */
function axesOf(product: ProductDetail, skus: Sku[], d: PdpStrings["pdp"]): Axis[] {
  if (product.product_kind === "glasses")
    return [
      {
        code: SIZE,
        name: d.size,
        options: skus
          .toSorted((a, b) => a.item_label.localeCompare(b.item_label, "en", { numeric: true }))
          .map((s) => ({ value: s.sku_code, label: s.item_label, hint: "" })),
      },
    ];
  return product.item_details
    .filter((detail) => detail.is_choice)
    .map((detail) => ({
      code: detail.attribute_code,
      name: detail.attribute_name,
      options: detail.values
        .filter((v) => skus.some((s) => s.attributes[detail.attribute_code] === v.value))
        .map((v) => ({
          value: v.value,
          label: detailLabel(d, detail.attribute_code, v),
          hint: v.description,
        })),
    }))
    .filter((axis) => axis.options.length > 0); // a choice this version's items don't have: nothing to pick
}

/** `story`: its details and folds, beside the measurements. */
type Props = PdpProps & { story: ReactNode };

/** Reads ?shade= and ?pick= (from the try-on's "Add to cart": there's still a choice to make). */
export function ItemViewFromUrl(props: Props) {
  const params = useSearchParams();
  return (
    <ItemView
      key={params.toString()} // a new link to this page (e.g. from the try-on) starts from its colour
      {...props}
      initialVersion={params.get("shade")}
      pickItem={params.has("pick")}
    />
  );
}

const WIDE = 74; // how much of the stage's width a frame or a strip takes, in %

/** Puts a photo on the stage by a point of it (shares of the photo): that point in the middle, the photo `w`% wide.
 *  Rounded: a browser and the server differ in the last digits. */
const put = (w: number, x: number, y: number, turn = 0) =>
  ({
    "--w": w.toFixed(2),
    "--x": x.toFixed(4),
    "--y": y.toFixed(4),
    "--turn": `${turn.toFixed(2)}deg`,
    "--lean": Math.abs(Math.sin((turn * Math.PI) / 180)).toFixed(4),
  }) as CSSProperties;

/** Where the worn photo goes: the frame on the face exactly where, and as wide as, the frame on its plate; a face with
 *  lashes by its eyes. Undefined without the photo's numbers: it then simply fills the stage. */
function wornAt(url: string, glasses: boolean) {
  const p = pupilsOf(url);
  if (!p) return undefined;
  const dx = p.right.x - p.left.x,
    dy = p.right.y - p.left.y,
    apart = Math.hypot(dx, dy); // a frame is 2.15 times as wide as the pupils are apart, and sits a little below them
  const x = (p.left.x + p.right.x) / 2;
  return put(
    // Never narrower than the stage: a face beside the middle of its photo left a strip empty.
    Math.max(glasses ? Math.min(WIDE / (2.15 * apart), 100 * p.most) : 36 / apart, 50.5 / Math.min(x, 1 - x)),
    x,
    (p.left.y + p.right.y) / 2 + (glasses ? 0.12 : 0.2) * apart,
    glasses ? (-Math.atan2(dy, dx) * 180) / Math.PI : 0,
  );
}

/** Glasses, lashes and any category that isn't lenses: photos, the version (a frame's colour), then what its items
 *  differ by. Only a lone choice is made for the shopper. */
export function ItemView({
  initialVersion = null,
  pickItem = false,
  story,
  ...props
}: Props & { initialVersion?: string | null; pickItem?: boolean }) {
  const { lang, d, product } = props;
  const { toast, viewed } = useShop();
  const [selected, setSelected] = useState(() =>
    Math.max(
      0,
      product.variants.findIndex((v) => v.variant_code === initialVersion),
    ),
  );
  const [shot, setShot] = useState(0);
  const [picks, setPicks] = useState<Record<string, string>>({});
  const [asked, setAsked] = useState(pickItem ? initialVersion : null); // the version the try-on's "Add to cart" asked for
  const info = useRef<HTMLDivElement>(null); // a ref: Next keeps the last product page mounted, hidden
  const goTo = (choice: string) => {
    const first = info.current?.querySelector(choice)?.querySelector<HTMLElement>("button, input:not(:disabled)");
    first?.scrollIntoView({ block: "center", behavior: still() ? "instant" : "smooth" });
    first?.focus({ preventScroll: true });
  };
  useEffect(() => {
    if (!pickItem) return;
    goTo("[data-axis]"); // from the try-on: the first choice to make
    toast(""); // the wait for this page is over
  }, [pickItem, toast]);
  const glasses = product.product_kind === "glasses";
  const lens = useLenses(product.product_slug, glasses, d.glasses);
  useEffect(() => {
    viewed(product.product_slug);
    count("product_view", product.product_slug);
  }, [product.product_slug]); // eslint-disable-line react-hooks/exhaustive-deps -- once per product
  const variant = product.variants[selected] ?? product.variants[0];
  if (!variant) return null;

  const photos = photosOf(product, variant.variant_code).toSorted(
    (a, b) => ROLES.indexOf(a.media_role) - ROLES.indexOf(b.media_role),
  );
  const frames = product.media.filter(
    (m) => m.media_role === "spin" && (!m.variant_code || m.variant_code === variant.variant_code),
  );
  const several = product.variants.length > 1;
  const versionLabel = glasses ? d.pdp.frameColour : d.pdp.version;

  // Its own photo on the plate, placed by its numbers; the photo after it, worn, opens behind it.
  const own = photos[0]?.media_role === "packshot" ? itemOf(photos[0].media_url) : undefined;
  const onPlate = (alt = "") =>
    own && (
      <Image
        className={glasses ? "put" : "put put--strip"}
        style={put(WIDE / own.w, own.x, own.y)}
        src={photos[0].media_url}
        alt={alt}
        width={1400}
        height={700}
        sizes={SIZES}
        priority
      />
    );
  const names: Record<string, string> = {
    packshot: d.pdp.views.item,
    eye_closeup: d.pdp.onEye,
    model: d.pdp.onFace,
    ...(glasses && { gallery: d.pdp.views.side }),
  };
  const worn = own && ["eye_closeup", "model"].includes(photos[1]?.media_role ?? "") ? photos[1] : undefined;
  const slides: Slide[] = photos.map((m, i) => {
    const at = m.media_role === "model" ? wornAt(m.media_url, glasses) : undefined;
    const eye = m.media_role === "eye_closeup" ? irisOf(m.media_url).y : 0.47;
    const alt = m.alt_text || product.product_name;
    const plain = m.media_role === "packshot" || m.media_role === "gallery"; // the product alone
    const photo = (
      <Image
        className={at ? "put put--worn" : plain ? "stage__photo is-pack" : "stage__photo"}
        style={at}
        src={m.media_url}
        alt={alt}
        width={1400}
        height={1280}
        sizes={at ? "(max-width: 960px) 160vw, 90vw" : SIZES}
        priority={i === 0}
        loading={i === 0 ? undefined : "eager"} // it's there before the finger pulls it in
      />
    );
    return {
      key: m.media_url,
      label: names[m.media_role] ?? t(d.pdp.photoN, { n: i + 1, total: photos.length }),
      thumb: (
        <Image
          className={plain ? "is-pack" : undefined}
          src={m.media_url}
          alt=""
          width={160}
          height={160}
          sizes="80px"
        />
      ),
      node:
        m === worn ? (
          <span className="wear" style={{ "--eye": `${eye * 100}%` } as CSSProperties}>
            <span className="itemplate">{onPlate()}</span>
            <span className="wear__photo">{photo}</span>
            {glasses && <span className="wear__own">{onPlate()}</span>}
          </span>
        ) : (
          <span className="itemplate">{(i === 0 && onPlate(alt)) || photo}</span>
        ),
    };
  });
  if (frames.length >= 8)
    slides.push({
      key: "spin",
      label: d.pdp.views.spin.split(" ·")[0],
      thumb: <b>360°</b>,
      node: (
        <Spin360
          key={variant.variant_code}
          frames={frames}
          label={t(d.pdp.spinLabel, { shade: product.product_name })}
        />
      ),
    });

  const { skus } = variant;
  const axes = axesOf(product, skus, d.pdp);
  const lone = axes.filter((a) => a.options.length === 1),
    open = axes.filter((a) => a.options.length > 1);
  const picked = (axis: Axis) => (axis.options.length === 1 ? axis.options[0].value : picks[axis.code]);
  const matches = (sku: Sku, but?: Axis) =>
    axes.every((a) => a === but || !picked(a) || valueOf(sku, a.code) === picked(a));
  const missing = axes.find((a) => !picked(a));
  const missingName = (lang === "ar" ? missing?.name : missing?.name.toLowerCase()) ?? "";
  const chosen = missing ? undefined : skus.find((s) => matches(s));
  const choose = (axis: Axis, value: string) =>
    setPicks(
      // Keeps the other choices while that item exists; otherwise the newest choice wins.
      skus.some((s) => valueOf(s, axis.code) === value && matches(s, axis))
        ? { ...picks, [axis.code]: value }
        : { [axis.code]: value },
    );
  const amount = chosen?.price_amount ?? product.price_from;
  const brand = `PRIMZEE ${product.product_name}`.toUpperCase().includes(product.brand_name.toUpperCase())
    ? [] // the shop's own name says nothing, and a name that has its brand in it has said it
    : [product.brand_name];
  const few = chosen && chosen.quantity_available > 0 && chosen.quantity_available <= 3;
  const size = chosen ?? skus[0];
  const Lone = glasses && size && frameSizes(product, size).length ? "a" : "div"; // the way to where it's drawn
  // What the button takes her to: the first choice left, the step of the lenses left, or (sold out) the other choices.
  const left = missing
    ? `[data-axis="${missing.code}"]`
    : lens.missing && chosen?.quantity_available
      ? "[data-missing]"
      : open.length > 0 && "[data-axis]";

  return (
    <>
      <section className="pdp pdp--item wrap">
        <Stage slides={slides} index={shot} onIndex={setShot} label={d.pdp.viewsLabel}>
          <div className="onphoto">
            {worn && (
              <button
                type="button"
                className="onphoto__b"
                aria-pressed={shot === 1}
                onClick={() => setShot(shot === 1 ? 0 : 1)}
              >
                {worn.media_role === "model" ? d.pdp.onFace : d.pdp.onEye}
              </button>
            )}
            {variant.vto_available && (
              <TryOnButton
                sku={variant.variant_code}
                label={d.card.tryOn}
                ariaLabel={d.pdp.tryOn}
                className="onphoto__b onphoto__b--try"
              />
            )}
          </div>
        </Stage>
        <div className="pdp__info" ref={info}>
          <p className="pdp__kind">{[...new Set([...brand, ...highlightsOf(product)])].join(" · ")}</p>
          <h1 className="pdp__title">{product.product_name}</h1>
          <div className="pdp__price">
            <span className={`card__price${chosen && open.length ? " turn" : ""}`} key={amount}>
              <Price
                amount={amount}
                was={chosen ? chosen.compare_at_amount : product.compare_at_from}
                lang={lang}
                d={d.common}
              />
            </span>
            {product.rating.count > 0 && (
              <span className="note">
                {t(d.pdp.rating, { avg: Number(product.rating.average).toFixed(1), count: product.rating.count })}
              </span>
            )}
            {/* In stock is what she expects: said to screen readers, shown when few are left (at none the button says
                it). Beside the price, so nothing below moves when it comes. */}
            <span className={few ? "note pdp__few" : "sr-only"} aria-live="polite">
              {stockNote(chosen, d.pdp, d.pdp.onlyLeftItem)}
            </span>
          </div>
          {lone.length > 0 && (
            // Not a choice, so not a box: what it is, and the way to what the numbers mean.
            <Lone className="pdp__lone" href={Lone === "a" ? "#measures" : undefined}>
              {lone.map((a) => (
                <span key={a.code}>
                  {a.name} <bdi>{a.options[0].label}</bdi>
                  {a.options[0].hint && <small> · {a.options[0].hint}</small>}
                </span>
              ))}
              {Lone === "a" && <Icon name="chev" size={16} />}
            </Lone>
          )}
          <p className="lede">{product.short_description}</p>

          {several && (
            <div className="opt opt--shade">
              <div className="opt__head">
                <span className="opt__label">{versionLabel}</span>
                <span className="opt__value">{variant.variant_name}</span>
              </div>
              <Swatches
                variants={product.variants}
                selected={selected}
                large
                label={versionLabel}
                photo={(code) => photosOf(product, code)[0]?.media_url}
                onSelect={(i) => {
                  setSelected(i);
                  setShot(0);
                  setPicks({});
                }}
              />
            </div>
          )}

          {open.map((axis) => {
            const option = axis.options.find((o) => o.value === picked(axis));
            return (
              <div className="opt opt--line" key={axis.code}>
                {asked === variant.variant_code && axis === missing && (
                  // On the page, not a pop-up, so it survives a reload and stays until done.
                  <p className="notice" role="status">
                    {t(d.tryOn.chooseOption, { option: missingName, name: product.product_name })}
                  </p>
                )}
                <span className="opt__label">{axis.name}</span>
                <div className="chips picks" role="group" aria-label={axis.name} data-axis={axis.code}>
                  {axis.options.map((o) => {
                    const made = skus.filter((s) => valueOf(s, axis.code) === o.value && matches(s, axis));
                    const sold = !made.some((s) => s.quantity_available > 0);
                    return (
                      <button
                        type="button"
                        key={o.value}
                        className={`chip${sold ? " is-sold" : ""}`}
                        aria-pressed={o === option}
                        onClick={() => choose(axis, o.value)}
                      >
                        <ShapeIcon of={axis.code} code={o.value} />
                        <bdi>{o.label}</bdi>
                        {sold && <span className="sr-only"> · {made.length ? d.pdp.outOfStock : d.pdp.notMade}</span>}
                      </button>
                    );
                  })}
                </div>
                {option?.hint && <p className="note">{option.hint}</p>}
                {axis.code === SIZE && (
                  <FindSize d={d.pdp} product={product} skus={skus} onFound={(sku) => choose(axis, sku)} />
                )}
              </div>
            );
          })}

          <LensPicker lang={lang} d={d} lens={lens} />

          <BuyPanel
            {...props}
            key={variant.variant_code}
            variant={variant}
            chosen={[lens.missing ? undefined : chosen]}
            lenses={lens.lenses}
            lensPrice={lens.price}
            quantityLabel={d.pdp.quantity}
            choose={
              missing
                ? t(d.pdp.chooseOption, { name: missingName })
                : lens.missing && chosen?.quantity_available
                  ? lens.missing
                  : d.pdp.outOfStock
            }
            onChoose={left ? () => goTo(left) : undefined}
            onTried={() => {
              flushSync(() => setAsked(variant.variant_code)); // the line that says why, before going to it
              if (missing) toast("");
              else
                toast(
                  chosen?.quantity_available ? lens.missing : `${product.product_name} · ${d.pdp.outOfStock}`,
                  "error",
                );
              if (left) goTo(left);
            }}
            fromTryOn={asked === variant.variant_code}
            added={t(d.bag.addedItem, { name: product.product_name })}
            flyFrom={shot === 1 && worn && glasses ? ".wear__own img" : `.stage__slide:nth-child(${shot + 1}) img`}
            image={photos[0]?.media_url}
          />
        </div>
      </section>
      <div className="wrap story">
        {glasses && size && <FrameMeasures d={d} product={product} photos={photos} sku={size} />}
        {product.product_kind === "lashes" && <LashMeasures d={d} product={product} photos={photos} />}
        {story}
      </div>
    </>
  );
}

/** "Find my size": the three numbers printed inside the shopper's own pair pick the nearest size here. */
function FindSize({
  d,
  product,
  skus,
  onFound,
}: {
  d: PdpStrings["pdp"];
  product: ProductDetail;
  skus: Sku[];
  onFound: (skuCode: string) => void;
}) {
  const [mine, setMine] = useState<Record<string, string>>({});
  // A millimetre of lens or bridge is felt more than one of temple.
  const codes: [string, number, string][] = [
    ["frame_lens_width", 2, "52"],
    ["frame_bridge", 2, "18"],
    ["frame_temple", 1, "145"],
  ];
  const distance = (sku: Sku, numbers: Record<string, string>) =>
    codes.reduce(
      (sum, [code, weight]) => sum + weight * Math.abs(Number(sku.attributes[code]) - Number(numbers[code])),
      0,
    );
  const nearest = (numbers: Record<string, string>) =>
    codes.every(([code]) => Number(numbers[code]) > 0)
      ? skus.toSorted((a, b) => distance(a, numbers) - distance(b, numbers))[0]
      : undefined;
  const found = nearest(mine);
  return (
    <details className="more findsize">
      <summary>{d.findSize}</summary>
      <p className="note">{d.findSizeHelp}</p>
      <div className="findsize__in" dir="ltr">
        {codes.map(([code, , example]) => (
          <label className="field" key={code}>
            <span className="lbl">{product.item_details.find((x) => x.attribute_code === code)?.attribute_name}</span>
            <input
              type="number"
              inputMode="numeric"
              min={1}
              max={200}
              placeholder={example}
              value={mine[code] ?? ""}
              onChange={(e) => {
                const next = { ...mine, [code]: e.target.value };
                setMine(next);
                const size = nearest(next);
                if (size) onFound(size.sku_code);
              }}
            />
          </label>
        ))}
      </div>
      <p className="note" role="status">
        {found && t(d.findSizeFound, { size: found.item_label })}
      </p>
    </details>
  );
}
