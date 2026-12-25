"use client";

import Image, { getImageProps } from "next/image";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from "react";
import { flushSync } from "react-dom";

import { eyes, type Prescription } from "@/components/account/Prescriptions";
import { useCommerce } from "@/components/commerce";
import { EyeSvg, LensSvg } from "@/components/illustrations";
import { pullBack, still } from "@/components/open";
import { Price, Swatches } from "@/components/ProductCard";
import { useShop } from "@/components/providers";
import { TryOnButton } from "@/components/TryOn";

import { BuyPanel, stockNote, type PdpProps, type Sku } from "./BuyPanel";
import { LensMeasures } from "./Measures";
import { Spin360 } from "./Spin360";
import { Shown, SIZES, Stage, type Slide } from "./Stage";
import { attr } from "@/lib/attributes";
import { client } from "@/lib/client";
import { irisOf, pupilsOf } from "@/lib/eyes";
import { power, t } from "@/lib/format";
import { shopUrl } from "@/components/shop/state";
import { count } from "@/components/Track";

type View = "worn" | "face" | "lens" | "pack" | "spin" | "preview";

/** `story`: its details and folds, beside the measurements. */
type Props = PdpProps & { story: ReactNode };

/** Reads ?shade=, ?view= and ?pick=power (deep links from cards, the hero, the Shade Studio and the try-on). */
export function ProductViewFromUrl(props: Props) {
  const params = useSearchParams();
  return (
    <ProductView
      key={params.toString()} // a new link to this page (e.g. from the try-on) starts from its shade
      {...props}
      initialShade={params.get("shade")}
      initialView={params.get("view") as View | null}
      pickPower={params.get("pick") === "power"}
    />
  );
}

export function ProductView({
  lang,
  d,
  product,
  assure,
  details,
  story,
  initialShade = null,
  initialView = null,
  pickPower = false,
}: Props & {
  initialShade?: string | null;
  initialView?: View | null;
  pickPower?: boolean;
}) {
  const { toast, viewed } = useShop();
  const { me } = useCommerce();
  const start = Math.max(
    0,
    product.variants.findIndex((v) => v.variant_code === initialShade),
  );
  const [selected, setSelected] = useState(start);
  const [pointed, setPointed] = useState<number | null>(null); // the shade under the mouse: shown, not chosen
  // null: the first picture, the on-eye photo when the shade has one (coloured lenses are judged on the eye).
  const [view, setView] = useState<View | null>(initialView);
  const [versus, setVersus] = useState<number | null>(null); // two shades on one eye: the other one
  const [eachEye, setEachEye] = useState(false);
  const [right, setRight] = useState("");
  const [left, setLeft] = useState("");
  const [saved, setSaved] = useState<Prescription[]>([]);
  const [rxId, setRxId] = useState("");
  const [asked, setAsked] = useState(pickPower ? initialShade : null); // the shade the try-on's "Add to cart" asked for
  const page = useRef<HTMLElement>(null); // a ref: Next keeps the last product page mounted, hidden
  const passing = useRef<ReturnType<typeof setTimeout>>(undefined);
  /** To what is left to choose: the power, the right eye's first, or the one that's sold out. The ruler gives a nudge,
   *  so she sees it slides. */
  const toPower = () => {
    const select = [...page.current!.querySelectorAll<HTMLSelectElement>(".power select")];
    const empty = select.find((s) => !s.value || s.classList.contains("is-sold")) ?? select[0];
    empty?.scrollIntoView({ block: "center", behavior: still() ? "instant" : "smooth" });
    empty?.focus({ preventScroll: true });
    if (still()) return;
    const way = getComputedStyle(page.current!).direction === "rtl" ? 1 : -1;
    empty
      ?.closest(".power")
      ?.querySelector(".ruler")
      ?.animate(
        { transform: ["none", `translateX(${way * 34}px)`, "none"] },
        { duration: 560, delay: 260, easing: "ease-in-out" },
      );
  };
  useEffect(() => {
    if (!pickPower) return;
    toPower(); // from the try-on: the power is all that's left to choose
    toast(""); // the wait for this page is over
  }, [pickPower, toast]);
  useEffect(() => {
    viewed(product.product_slug);
    count("product_view", product.product_slug);
  }, [product.product_slug]); // eslint-disable-line react-hooks/exhaustive-deps -- once per product
  useEffect(() => {
    if (!me) return;
    let alive = true;
    void client.GET("/api/v1/store/me/prescriptions").then(({ data }) => alive && setSaved(data ?? []));
    return () => {
      alive = false;
    };
  }, [me]);
  const mediaOf = (role: string, code = "") =>
    product.media.find((m) => m.media_role === role && (!m.variant_code || m.variant_code === code));
  const variant = product.variants[selected] ?? product.variants[0];
  const look = product.variants[pointed ?? selected] ?? variant; // the shade on the pictures
  const media = (role: string) => mediaOf(role, look?.variant_code);
  const pack = media("packshot"),
    worn = media("eye_closeup"),
    face = media("model"), // the shade worn by a model: each shade's own portrait
    lens = media("gallery");
  useCamera(page, worn?.media_url, face?.media_url);
  // The other shades' photos of the picture she's on, once she comes to the shades: one then opens when it's chosen.
  const [near, setNear] = useState(false);
  const role = view === "face" ? "model" : "eye_closeup";
  useEffect(() => {
    if (!near) return;
    for (const m of product.media) {
      if (m.media_role !== role) continue;
      const { props } = getImageProps({ src: m.media_url, alt: "", width: 1000, height: 1000, sizes: SIZES });
      const img = new window.Image();
      img.fetchPriority = "low";
      Object.assign(img, { sizes: props.sizes, srcset: props.srcSet, src: props.src });
    }
  }, [product.media, role, near]);
  if (!variant || !look) return null;

  // A turn needs enough frames to read as one; this shade's own, else ones shared by every shade.
  const spinOf = (code: string | null) =>
    product.media.filter((m) => m.media_role === "spin" && (m.variant_code ?? null) === code);
  const frames = spinOf(look.variant_code).length ? spinOf(look.variant_code) : spinOf(null);
  /** A shade's own eye. A photo they all share tells none apart: then the colour dots, and nothing to compare. */
  const ownEye = (code?: string) =>
    product.media.find((m) => m.media_role === "eye_closeup" && m.variant_code === code)?.media_url;
  // Two shades on one eye: photos of the same eye only, so never with a mirrored one.
  const eyeOf = (i: number) => ownEye(product.variants[i]?.variant_code);
  const twins = product.variants
    .map((_, i) => i)
    .filter((i) => i !== selected && eyeOf(i) && irisOf(eyeOf(i)).flip === irisOf(eyeOf(selected)).flip);
  const other = versus === null || !eyeOf(selected) ? undefined : twins.includes(versus) ? versus : twins[0];

  const thumb = (src: string) => <Image src={src} alt="" width={160} height={160} sizes="80px" />;
  const label = (v: View) => d.pdp.views[v].split(" ·")[0];
  const slides: (Slide & { key: View })[] = [];
  if (worn)
    slides.push({
      key: "worn",
      label: label("worn"),
      thumb: thumb(worn.media_url),
      node: (
        <>
          <span className="cam cam--eye">
            <span className="cam__in">
              <Shown src={worn.media_url} alt={worn.alt_text} kind="eye" first />
            </span>
          </span>
          {other !== undefined ? (
            <Duo
              key={other}
              a={variant.variant_name}
              b={product.variants[other].variant_name}
              src={eyeOf(other)!}
              label={t(d.pdp.twoLine, { a: variant.variant_name, b: product.variants[other].variant_name })}
            />
          ) : (
            worn.dark_eyes && <span className="stage__chip">{d.pdp.wornCaption}</span>
          )}
        </>
      ),
    });
  if (face)
    slides.push({
      key: "face",
      label: label("face"),
      thumb: thumb(face.media_url),
      node: (
        <span className="cam cam--face">
          <span className="cam__in">
            <Shown src={face.media_url} alt={face.alt_text} kind="face" />
          </span>
        </span>
      ),
    });
  slides.push({
    key: "lens",
    label: label("lens"),
    thumb: lens ? thumb(lens.media_url) : <LensSvg hex={look.color_hex} />,
    node: (
      <span className="stage__plate aura">
        {lens ? (
          <Shown src={lens.media_url} alt={lens.alt_text} className="stage__photo is-whole" />
        ) : (
          <LensSvg hex={look.color_hex} label={`${product.product_name}, ${look.variant_name}`} />
        )}
      </span>
    ),
  });
  if (pack)
    slides.push({
      key: "pack",
      label: label("pack"),
      thumb: thumb(pack.media_url),
      node: (
        <span className="stage__plate">
          <Shown src={pack.media_url} alt={pack.alt_text} className="stage__photo is-whole" />
        </span>
      ),
    });
  if (frames.length >= 8)
    slides.push({
      key: "spin",
      label: label("spin"),
      thumb: <b>360°</b>,
      node: (
        <Spin360 key={look.variant_code} frames={frames} label={t(d.pdp.spinLabel, { shade: look.variant_name })} />
      ),
    });
  // The drawn eye stands in for the on-eye photo a shade doesn't have (?view=preview opens whichever there is).
  if (!worn)
    slides.push({
      key: "preview",
      label: label("preview"),
      thumb: <EyeSvg hex={look.color_hex} label="" />,
      node: (
        <span className="stage__plate aura">
          <EyeSvg hex={look.color_hex} label={`${d.pdp.views.preview}: ${look.variant_name}`} />
        </span>
      ),
    });
  const index = Math.max(
    0,
    slides.findIndex((s) => s.key === view),
  );

  const skuFor = (value: string) => variant.skus.find((s) => s.attributes.lens_power === value);
  const chosen = eachEye ? [skuFor(right), skuFor(left)] : [skuFor(right)];
  const family = attr(variant.attributes, "color_family")?.value_label;
  const wear = attr(product.attributes, "replacement_schedule")?.value_label;
  const effect = attr(product.attributes, "effect_intensity")?.value as keyof typeof d.pdp.onDarkEyes | undefined;
  const perBox = chosen[0]?.attributes.pack_quantity ?? variant.skus[0]?.attributes.pack_quantity;

  /** Chooses a shade; the powers stay chosen where that shade has them. */
  const pick = (i: number) => {
    const has = (value: string) =>
      product.variants[i].skus.some((s) => s.attributes.lens_power === value) ? value : "";
    if (other !== undefined && i !== selected) setVersus(selected); // comparing: with the one she had
    setSelected(i);
    setPointed(null);
    setRight(has(right));
    setLeft(has(left));
    setRxId("");
  };

  /** Fills the power picker from a saved prescription; an eye left blank there stays to be chosen. */
  const applySaved = (id: string) => {
    const p = saved.find((x) => String(x.id) === id);
    if (!p) return;
    const valueOf = (sphere: string | null | undefined) =>
      sphere == null
        ? ""
        : variant.skus.find((s) => Number(s.attributes.lens_power) === Number(sphere))?.attributes.lens_power;
    const r = valueOf(p.right_sphere),
      l = valueOf(p.left_sphere);
    if (r === undefined || l === undefined) return toast(t(d.pdp.rxUnavailable, { name: p.profile_name }), "error");
    setRxId(id);
    setEachEye(r !== l);
    setRight(r);
    setLeft(l);
  };

  const powerOf = (id: string, name: string, value: string, set: (v: string) => void) => (
    <Power
      key={id === "power-l" ? "left" : "right"} // the first eye's stays the same one, and keeps the focus
      {...{ id, value, d }}
      label={name}
      sku={skuFor(value)}
      skus={variant.skus}
      soldOutHref={shopUrl(lang, { pick: { lens_power: value } })}
      onPick={(v) => {
        set(v);
        setRxId("");
      }}
      onSoldOut={() => count("power_sold_out", product.product_slug)}
      action={
        id !== "power-l" && (
          <button type="button" className="textbtn" aria-pressed={eachEye} onClick={() => setEachEye(!eachEye)}>
            {eachEye ? d.pdp.samePower : d.pdp.eachEye}
          </button>
        )
      }
    />
  );

  return (
    <>
      <section className="pdp pdp--lens wrap" ref={page} style={{ "--c": look.color_hex } as CSSProperties}>
        <Stage
          slides={slides}
          index={index}
          onIndex={(i) => {
            setView(slides[i].key);
            setVersus(null);
          }}
          label={d.pdp.viewsLabel}
        >
          {/* On a computer it's on the photo, as on every product page; tablets and phones have the button below. */}
          {variant.vto_available && other === undefined && (
            <div className="onphoto">
              <TryOnButton
                sku={variant.variant_code}
                label={d.card.tryOn}
                ariaLabel={d.pdp.tryOn}
                className="onphoto__b onphoto__b--try"
              />
            </div>
          )}
        </Stage>
        <div className="pdp__info">
          <p className="pdp__kind">
            {product.brand_name} · {t(d.pdp.eyebrow, { family: family ?? "", wear: wear ?? "" })}
          </p>
          <h1 className="pdp__title">{product.product_name}</h1>
          <div className="pdp__price">
            <span className="card__price">
              <Price
                amount={chosen[0]?.price_amount ?? product.price_from}
                was={chosen[0] ? chosen[0].compare_at_amount : product.compare_at_from}
                lang={lang}
                d={d.common}
              />
            </span>
            {product.rating.count > 0 && (
              <span className="note">
                {t(d.pdp.rating, { avg: Number(product.rating.average).toFixed(1), count: product.rating.count })}
              </span>
            )}
          </div>
          <p className="lede">{product.short_description}</p>

          <div className="opt opt--shade">
            <div className="opt__head">
              <span className="opt__value">
                <span className="sr-only">{d.pdp.shade}: </span>
                {look.variant_name}
              </span>
              {twins.length > 0 && (
                <button
                  type="button"
                  className="textbtn"
                  aria-pressed={other !== undefined}
                  onClick={() => {
                    setView("worn");
                    setVersus(other === undefined ? twins[0] : null);
                  }}
                >
                  {other === undefined ? d.pdp.twoShades : d.pdp.twoDone}
                </button>
              )}
            </div>
            {/* A mouse resting on a shade shows it; leaving brings back the chosen one. */}
            <div
              onPointerEnter={() => setNear(true)}
              onFocus={() => setNear(true)}
              onPointerOver={(e) => {
                const b = e.pointerType === "mouse" && other === undefined && (e.target as Element).closest("button");
                if (!b) return;
                const i = [...b.parentElement!.children].indexOf(b);
                clearTimeout(passing.current);
                passing.current = setTimeout(() => setPointed(i), 90); // passing over changes nothing
              }}
              onPointerLeave={() => {
                clearTimeout(passing.current);
                setPointed(null);
              }}
            >
              <Swatches
                variants={product.variants}
                selected={selected}
                large
                eyes
                photo={ownEye}
                label={t(d.card.shadeGroup, { name: product.product_name })}
                onSelect={(i) => {
                  clearTimeout(passing.current);
                  pick(i);
                }}
              />
            </div>
            {/* "Will it show on my brown eyes?": the top question here, answered for this shade's effect. */}
            {effect && d.pdp.onDarkEyes[effect] && <p className="note">{d.pdp.onDarkEyes[effect]}</p>}
            {variant.vto_available && (
              <TryOnButton sku={variant.variant_code} label={d.pdp.tryOn} className="btn btn--ghost btn--block tryon" />
            )}
          </div>

          <div className="opt opt--power">
            {saved.length > 0 && (
              <div className="field">
                <label htmlFor="saved-rx" className="opt__label">
                  {d.pdp.useRx}
                </label>
                <span className="select">
                  <select id="saved-rx" value={rxId} onChange={(e) => applySaved(e.target.value)}>
                    <option value="" disabled>
                      {d.pdp.chooseRx}
                    </option>
                    {saved.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.profile_name} · {eyes(p, d.pdp)}
                      </option>
                    ))}
                  </select>
                </span>
              </div>
            )}
            {asked && !chosen.every((s) => s?.quantity_available) && (
              // From the try-on's "Add to cart": on the page (not a pop-up), so it survives a reload and stays until done.
              <p className="notice" role="status">
                {t(d.tryOn.choosePower, { shade: variant.variant_name })}
              </p>
            )}
            {[
              powerOf(eachEye ? "power-r" : "power", eachEye ? d.pdp.rightEye : d.pdp.power, right, setRight),
              eachEye && powerOf("power-l", d.pdp.leftEye, left, setLeft),
            ]}
            <p className="note">{d.pdp.powerAdvice}</p>
          </div>

          <BuyPanel
            {...{ lang, d, product, variant, assure, details, chosen }}
            quantityLabel={eachEye ? d.pdp.boxesPerEye : d.pdp.boxes}
            quantityNote={[
              perBox &&
                // How many days a daily box lasts, for both eyes or for the one it's for: not just "10 lenses".
                (attr(product.attributes, "replacement_schedule")?.value === "daily"
                  ? eachEye
                    ? t(d.pdp.lensesDailyEye, { n: perBox })
                    : t(d.pdp.lensesDaily, { n: perBox, days: Math.floor(Number(perBox) / 2) })
                  : t(d.pdp.lensesPerBox, { n: perBox })),
              eachEye && d.pdp.eachEyeNote,
            ]
              .filter(Boolean)
              .join(". ")}
            choose={d.pdp.choosePower}
            onChoose={toPower}
            onTried={() => {
              flushSync(() => setAsked(variant.variant_code)); // the line that says why, before going to it
              toast("");
              toPower();
            }}
            added={t(d.bag.added, { name: product.product_name, shade: variant.variant_name })}
            flyFrom=".opt--shade .swatch[aria-pressed=true] i"
            fromTryOn={asked === variant.variant_code}
          />
        </div>
      </section>
      <div className="wrap story">
        <LensMeasures d={d} product={product} shade={variant.variant_code} />
        {story}
      </div>
    </>
  );
}

/** From her eye to her face: while the first picture slides away, its photo and the portrait after it stay in place and
 *  one camera pulls back from the iris to the woman wearing it. It follows the finger (a scroll timeline), so a tap or
 *  an arrow key plays it too. Browsers without scroll timelines, photos without numbers, reduced motion: a plain slide. */
function useCamera(page: RefObject<HTMLElement | null>, eye?: string, face?: string) {
  useEffect(() => {
    const track = page.current?.querySelector<HTMLElement>(".stage__track"),
      [near, far] = [".cam--eye", ".cam--face"].map((s) => track?.querySelector<HTMLElement>(s));
    const ScrollTimeline = (
      window as { ScrollTimeline?: new (o: { source: Element; axis: string }) => AnimationTimeline }
    ).ScrollTimeline;
    if (!track || !near || !far || !ScrollTimeline || still()) return;
    let running: Animation[] = [];
    const inner = near.firstElementChild as HTMLElement;
    const stop = () => {
      running.forEach((a) => a.cancel());
      inner.style.maskImage = "";
    };
    const set = () => {
      stop();
      const W = track.clientWidth,
        way = getComputedStyle(track).direction === "rtl" ? -1 : 1,
        share = 1 / (track.children.length - 1); // of the whole track: the way from the first picture to the second
      const [a, b] = [near, far].map((el) => el.querySelector("img")!);
      const move = W && pullBack(a, irisOf(eye), b, pupilsOf(face));
      if (!move) return;
      const timeline = new ScrollTimeline({ source: track, axis: "x" });
      // Until she slides, the portrait waits unseen: it would show behind the lids when the eye blinks.
      const seen = { opacity: [0, 1, 1], offset: [0, share / 200, 1] };
      running = [far.animate(seen, { timeline, fill: "both" })];
      const play = (el: Element, frames: Keyframe[]) => {
        const kept = frames.map((f, i) => ({ ...f, offset: (i / (frames.length - 1)) * share }));
        running.push(el.animate([...kept, { ...frames.at(-1), offset: 1 }], { timeline, fill: "both" }));
      };
      inner.style.maskImage = move.mask;
      play(near, [{ transform: "none" }, { transform: `translateX(${way * W}px)` }]);
      play(far, [{ transform: `translateX(${-way * W}px)` }, { transform: "none" }]);
      play(inner, move.eye);
      play(far.firstElementChild!, move.face);
    };
    const sized = new ResizeObserver(set); // calls once at the start
    sized.observe(track);
    return () => {
      sized.disconnect();
      stop();
    };
  }, [page, eye, face]);
}

/** Two shades on one eye: the other one lies over the chosen one, from a fine line that follows the finger or the arrow
 *  keys (a range input). Both are real photos of the same eye; each name stays on its own side. */
function Duo({ a, b, src, label }: { a: string; b: string; src: string; label: string }) {
  return (
    <span className="duo">
      <span className="stage__chip duo__a">{a}</span>
      <span className="duo__b">
        <Image className="stage__photo" src={src} alt="" width={1000} height={1000} sizes={SIZES} loading="eager" />
        <span className="stage__chip">{b}</span>
      </span>
      <input
        type="range"
        min={0}
        max={100}
        defaultValue={50}
        aria-label={label}
        onChange={(e) => e.currentTarget.parentElement!.style.setProperty("--x", e.currentTarget.value)}
      />
      <span className="duo__line" aria-hidden="true" />
    </span>
  );
}

/** The power, as an instrument: the number large (a plain select, for the keyboard, screen readers and the phone's own
 *  list), and under it a ruler of every power made: slide it or tap a number. A power that's sold out is struck
 *  through; it can still be chosen, so she learns it here and finds it elsewhere (counted as demand we missed). */
function Power({
  id,
  label,
  action,
  value,
  onPick,
  onSoldOut,
  sku,
  skus,
  soldOutHref,
  d,
}: {
  id: string;
  label: string;
  action: ReactNode;
  value: string;
  onPick: (value: string) => void;
  onSoldOut: () => void;
  sku: Sku | undefined;
  skus: Sku[];
  soldOutHref: string;
  d: PdpProps["d"];
}) {
  const ruler = useRef<HTMLDivElement>(null);
  const byHand = useRef(false); // the finger is on it: the number follows it, not the other way round
  const rest = useRef<ReturnType<typeof setTimeout>>(undefined); // set until it has come to rest
  const powers = skus
    .toSorted((x, y) => Number(y.attributes.lens_power) - Number(x.attributes.lens_power))
    .map((s) => ({ value: s.attributes.lens_power ?? "", sold: s.quantity_available <= 0 }));
  const at = Math.max(
    0,
    powers.findIndex((p) => p.value === (value || "0")), // nothing chosen yet: it waits at 0.00
  );
  const sold = sku && sku.quantity_available <= 0;
  const words = (v: string) => (v === "0" ? d.pdp.noPower : power(v));
  useEffect(() => {
    const el = ruler.current;
    if (!el || rest.current) return;
    byHand.current = false;
    const step = (el.children[1] as HTMLElement).offsetLeft - (el.children[0] as HTMLElement).offsetLeft;
    el.scrollTo({ left: at * step, behavior: el.dataset.set && !still() ? "smooth" : "instant" });
    el.dataset.set = "1";
  }, [at]);
  const choose = (v: string) => {
    byHand.current = false;
    clearTimeout(rest.current);
    rest.current = undefined;
    onPick(v);
    if (powers.find((p) => p.value === v)?.sold) onSoldOut();
  };
  return (
    <div className="power">
      <div className="opt__head">
        <label htmlFor={id} className="opt__label">
          {label}
        </label>
        <span className="note power__stock" aria-live="polite">
          {!sold && stockNote(sku, d.pdp, d.pdp.onlyLeftItem) /* sold out: the number itself says so */}
        </span>
        {action}
      </div>
      <div className="power__box">
        <select
          id={id}
          className={sold ? "is-sold" : undefined}
          value={value}
          required
          onChange={(e) => choose(e.target.value)}
        >
          <option value="" disabled>
            {d.pdp.slidePower}
          </option>
          {powers.map((p) => (
            <option key={p.value} value={p.value}>
              {words(p.value)}
              {p.sold ? ` · ${d.pdp.outOfStock}` : ""}
            </option>
          ))}
        </select>
        {powers.length > 4 && (
          <div className="ruler" aria-hidden="true">
            <div
              className="ruler__in"
              ref={ruler}
              tabIndex={-1} // the select above is the keyboard's way
              onPointerDown={() => (byHand.current = true)}
              onWheel={() => (byHand.current = true)}
              onScroll={(e) => {
                if (!byHand.current) return;
                const el = e.currentTarget,
                  step = (el.scrollWidth - el.clientWidth) / (powers.length - 1);
                const now = powers[Math.round(Math.abs(el.scrollLeft) / step)];
                if (now && now.value !== (value || "0")) onPick(now.value);
                clearTimeout(rest.current);
                rest.current = setTimeout(() => {
                  rest.current = undefined;
                  if (now?.sold) onSoldOut();
                }, 250);
              }}
            >
              {powers.map((p) => (
                <button
                  type="button"
                  tabIndex={-1}
                  key={p.value}
                  className={p.sold ? "is-sold" : undefined}
                  data-on={p.value === value || undefined}
                  data-whole={Number(p.value) % 1 === 0 || undefined}
                  onClick={() => choose(p.value)}
                >
                  {power(p.value)}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
      {sold && (
        <p className="note">
          <Link className="link" href={soldOutHref}>
            {t(d.pdp.soldOutInPower, { power: words(value) })}
          </Link>
        </p>
      )}
    </div>
  );
}
