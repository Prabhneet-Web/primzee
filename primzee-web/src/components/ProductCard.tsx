"use client";

import Image, { getImageProps } from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type CSSProperties } from "react";
import { preload } from "react-dom";

import type { Dictionary } from "@/app/[lang]/dictionaries";
import type { Locale, ProductCard as Product, Variant } from "@/lib/api";
import { attr, highlightsOf, photosOf } from "@/lib/attributes";
import { client, messageOf } from "@/lib/client";
import { irisOf, itemOf, pupilsOf } from "@/lib/eyes";
import { money, t } from "@/lib/format";

import { useCommerce } from "./commerce";
import { still, travel } from "./open";
import { useShop } from "./providers";
import { TryOnButton } from "./TryOn";
import { Icon } from "./ui";

export type CardStrings = Pick<Dictionary, "card" | "common" | "bag">;

/** A photo by role: this shade's own, else one shared by every shade, else another shade's (never an empty card). */
const mediaOf = (product: Product, role: string, shade: string) =>
  product.media.find((m) => m.media_role === role && m.variant_code === shade) ??
  product.media.find((m) => m.media_role === role && !m.variant_code) ??
  product.media.find((m) => m.media_role === role);

const CARD_SIZES = "(max-width: 760px) 50vw, 32vw"; // the photos are zoomed to the eyes: a little more than the card
const BOX = { width: 640, height: 640 };

/** A card's second photo is a small file (for a lens the one its circle has already) until somebody is about to see it.
 *  This is the list's switch (Turn.tsx): every card's at once, those further down still when they come near. */
const SMALL = "96px";
export const allInFull = (grid: Element) =>
  grid.querySelectorAll<HTMLImageElement>(".card__b img").forEach((img) => {
    if (img.sizes.endsWith(SMALL)) img.sizes = img.sizes.replace(SMALL, CARD_SIZES);
  });

/** And one card, under a mouse or the keyboard: the small one stays until the large one can be drawn. */
function inFull(card: Element) {
  const img = card.querySelector<HTMLImageElement>(".card__b .card__photo:last-child img");
  if (!img?.sizes.endsWith(SMALL)) return;
  const sizes = img.sizes.replace(SMALL, CARD_SIZES);
  fetched(img.src, img.srcset, sizes).then(
    () => (img.sizes = sizes),
    () => {}, // it doesn't come: the small one stays
  );
}

/** A photo at that size, once it can be drawn. */
function fetched(src: string, srcset = "", sizes: string) {
  const img = new window.Image();
  Object.assign(img, { sizes, srcset, src });
  return img.decode();
}

type Media = Product["media"][number];

/** A card's photos. Frames and lash strips are compared by the product itself, so it comes first and the face or eye
 *  wearing it second (a shared worn photo before another angle of this colour). Owner, Dec 2026: the strips. */
const cardPhotos = (product: Product, code: string) => {
  const photos = photosOf(product, code);
  const rank = (m: Media) =>
    m.media_role === "packshot" ? 0 : m.media_role === "model" || m.media_role === "eye_closeup" ? 1 : 2;
  return ["glasses", "lashes"].includes(product.product_kind) ? photos.toSorted((a, b) => rank(a) - rank(b)) : photos;
};

/** What a card shows, and what it opens to: a lens on a face, then her eye close up; a frame or lash, then worn. With
 *  no photo of anybody wearing it, it stays as it is. */
function viewsOf(product: Product, code: string): [Media?, Media?] {
  if (product.product_kind === "lenses")
    return [mediaOf(product, "model", code), mediaOf(product, "eye_closeup", code)];
  const [first, second] = cardPhotos(product, code);
  return [first, second && ["model", "eye_closeup"].includes(second.media_role) ? second : undefined];
}

/** Fetches every shade's portrait of a card, at the size the card shows it (same srcset, so the same file), at low
 *  priority: pointing at a shade then shows it at once (owner, Dec 2026: they loaded a little slowly). When a mouse
 *  comes to the card, or a finger to its shades. */
function preloadPortraits(product: Product) {
  for (const v of product.variants) {
    const [face] = viewsOf(product, v.variant_code);
    if (!face) continue;
    const { props } = getImageProps({ src: face.media_url, alt: "", ...BOX, sizes: CARD_SIZES });
    preload(props.src, { as: "image", imageSrcSet: props.srcSet, imageSizes: props.sizes, fetchPriority: "low" });
  }
}

/** The photo a card opens with, fetched and ready to draw: before other products take its place (Bestsellers' tabs). */
export async function photoReady(product: Product) {
  const [face] = viewsOf(product, product.variants[0]?.variant_code ?? "");
  if (!face) return;
  const { props } = getImageProps({ src: face.media_url, alt: "", ...BOX, sizes: CARD_SIZES });
  await fetched(props.src, props.srcSet, CARD_SIZES).catch(() => {});
}

/** The photo with a point of it on the card's eye line (globals.css puts that point there) and zoomed by `z`; down to
 *  `least` on a card too flat for that (--fit there). */
const pin = (x: number, y: number, z: number, flip = false, least = z): CSSProperties => ({
  transformOrigin: `${x * 100}% ${y * 100}%`,
  transform: `translate(${(-x * 100).toFixed(2)}%, ${(-y * 100).toFixed(2)}%) scale(${
    least < z
      ? `max(${z.toFixed(3)} * var(--fit, 1), ${least.toFixed(3)})`
      : `${(flip ? -z : z).toFixed(3)}, ${z.toFixed(3)}`
  })`,
});

const EYES = { lenses: 0.38, glasses: 0.33, lashes: 0.42 } as Record<string, number>; // between the pupils, of the card's width
const USUAL = { left: { x: 0.38, y: 0.33 }, right: { x: 0.63, y: 0.33 }, most: Infinity }; // where the eyes are in a photo nobody measured yet
const LINE = 0.385; // the eye line, from the top, of the card's width: --eye in globals.css
const IRIS = 0.257; // the close-up's iris, of the card's width
const cqw = (share: number) => `${(share * 100).toFixed(2)}cqw`;

/** Where a photo stands: eyes, frame or lash on the one eye line every card shares, at one size, and no edge of the
 *  photo in view. `style` is the photo's; `pupils` says where they are then, so a colour can open from them. A packshot
 *  nobody measured is shown whole. */
function place(m: Media, kind: string): { style?: CSSProperties; pupils?: CSSProperties } {
  if (m.media_role === "eye_closeup") {
    const { x, y, r, flip } = irisOf(m.media_url);
    const z = Math.max(IRIS / r, (1.01 - LINE) / (1 - y)); // down to the card's foot
    return { style: pin(x, y, z, flip), pupils: { "--r": cqw(r * z) } as CSSProperties };
  }
  const item = m.media_role === "packshot" && itemOf(m.media_url);
  if (item) return { style: pin(item.x, item.y, (kind === "lashes" ? 0.66 : 0.78) / item.w, false, 0) };
  if (m.media_role !== "model") return {};
  const { left, right, most } = pupilsOf(m.media_url) ?? USUAL,
    glasses = kind === "glasses",
    x = (left.x + right.x) / 2,
    y = (left.y + right.y) / 2,
    tall = glasses ? 0.914 : 1; // their portraits are a little wider than high
  const side = 0.505 / Math.min(x, 1 - x); // as wide as the card
  const z = Math.max(Math.min(EYES[kind] / (right.x - left.x), most), side, LINE / (y * tall)); // never a gap beside her or above her head
  // A frame sits a little below the pupils (ItemView's wornAt too): its middle on the line, as in its own photo.
  const low = glasses ? 0.12 * (right.x - left.x) : 0;
  return {
    style: pin(x, y + low / tall, z, false, kind === "lenses" ? z : side),
    pupils: { "--ex": cqw((right.x - x) * z), "--ey": cqw((right.y - y) * z * tall), "--r": "6cqw" } as CSSProperties,
  };
}

/** One of a card's photos. A new shade's waits until it can be drawn, then its colour opens from the pupils and the
 *  rest follows; until then the one before stays, and only the last choice ever shows. */
function Picture({ m, kind, className, sizes }: { m: Media; kind: string; className: string; sizes: string }) {
  const [shown, setShown] = useState([m]); // drawn, the newest on top
  const at = shown.findIndex((p) => p.media_url === m.media_url);
  if (at >= 0 && at < shown.length - 1) setShown([...shown.toSpliced(at, 1), m]); // back to one that's underneath
  return (
    <span className={className}>
      {(at < 0 ? [...shown, m] : shown).map((p, i) => {
        const { style, pupils } = place(p, kind);
        const pack = p.media_role === "packshot";
        return (
          <span
            key={p.media_url}
            className={`card__photo${pack ? " card__photo--item" : ""}${pupils ? "" : " is-plain"}`}
            style={pupils}
            data-new={i > 0 || undefined}
            data-ready={i < shown.length || undefined}
            onAnimationEnd={() => i === shown.length - 1 && setShown([p])}
          >
            <Image
              className={`${pack ? "is-pack" : ""}${pack && kind === "lashes" ? " is-strip" : ""}${style ? "" : " is-cover"}`}
              src={p.media_url}
              alt=""
              {...BOX}
              sizes={sizes}
              style={style}
              onLoad={i < shown.length ? undefined : () => setShown(still() ? [m] : [...shown, m])}
            />
          </span>
        );
      })}
    </span>
  );
}

export function Price({
  amount,
  was,
  lang,
  d,
  short = false,
}: {
  amount?: string | null;
  was?: string | null;
  lang: Locale;
  d: CardStrings["common"];
  short?: boolean; // the old price as a number alone: the new one beside it says the currency
}) {
  return was ? (
    <>
      <s>
        <span className="sr-only">{d.was} </span>
        {short ? money(was, lang).match(/\d[\d.,]*\d/)?.[0] : money(was, lang)}
      </s>
      <span className="price price--sale">
        <span className="sr-only">{d.now} </span>
        {money(amount, lang)}
      </span>
    </>
  ) : (
    <span className="price">{money(amount, lang)}</span>
  );
}

/** A shade's circle is its own iris from edge to edge; a frame's or lash's shows it whole. */
function inCircle(src: string, eye: boolean) {
  if (eye) {
    const { x, y, r, flip } = irisOf(src);
    return pin(x, y, 0.56 / r, flip);
  }
  const item = itemOf(src);
  return item && pin(item.x, item.y, 0.84 / item.w);
}

export function Swatches({
  variants,
  selected,
  onSelect,
  label,
  large = false,
  pickOnHover = false,
  photo,
  eyes = false,
}: {
  variants: Variant[];
  selected: number;
  onSelect: (index: number) => void;
  label: string;
  large?: boolean;
  /** A card: pointing at a shade picks it (its portrait shows), as a click does; it stays picked. */
  pickOnHover?: boolean;
  /** A version told apart by its photo (a frame's colour), where a shade has its own colour. */
  photo?: (variantCode: string) => string | undefined;
  /** The photo is the shade's own eye close-up: cropped to the iris, and the colour dot where there is none. */
  eyes?: boolean;
}) {
  return (
    <div className={`swatches${large ? " swatches--lg" : ""}`} role="group" aria-label={label}>
      {variants.map((v, i) => {
        const src = photo?.(v.variant_code);
        return (
          <button
            type="button"
            key={v.variant_code}
            className={`swatch${src || (photo && !eyes) ? " swatch--photo" : ""}${src && eyes ? " swatch--eye" : ""}`}
            aria-pressed={i === selected}
            aria-label={v.variant_name}
            title={v.variant_name}
            style={{ "--c": v.color_hex } as CSSProperties}
            onClick={() => onSelect(i)}
            onMouseEnter={pickOnHover ? () => onSelect(i) : undefined}
          >
            {src ? (
              <i>
                <Image
                  src={src}
                  alt=""
                  width={64}
                  height={64}
                  sizes="96px"
                  style={inCircle(src, eyes)}
                  onError={(e) => (e.currentTarget.hidden = true)} // its colour is behind it
                />
              </i>
            ) : photo && !eyes ? (
              <b aria-hidden="true">{v.variant_name[0]}</b>
            ) : (
              <span />
            )}
          </button>
        );
      })}
    </div>
  );
}

/** What a list says on its cards, only where it tells products apart. `brand`: who makes it, unless that's PRIMZEE (a
 *  lens's only among several makers: the shop has its own). `flag`: the one label on the photo, what she saves or the
 *  word staff gave it, while at most a third of the list carries it. */
export function saysOf(products: Product[], lang: Locale, d: CardStrings) {
  const lensMakers = new Set(products.filter((p) => p.product_kind === "lenses").map((p) => p.brand_name)).size;
  const flags = products.map((p) =>
    p.compare_at_from
      ? t(d.common.save, { amount: money(Number(p.compare_at_from) - Number(p.price_from), lang) })
      : attr(p.attributes, "merch_badge")?.value_label,
  );
  return products.map((p, i) => ({
    brand: p.brand_name.toUpperCase() !== "PRIMZEE" && (p.product_kind !== "lenses" || lensMakers > 1),
    flag: flags.filter((f) => f === flags[i]).length <= Math.max(1, products.length / 3) ? flags[i] : undefined,
  }));
}

export function ProductCard({
  product,
  index,
  d,
  shade,
  brand = false,
  flag,
  large = "",
  worn = "",
  id,
}: {
  product: Product;
  index: number;
  d: CardStrings;
  shade?: string;
  brand?: boolean; // saysOf(), both
  flag?: string;
  large?: string; // a lens: the lists it's two columns wide in, by their number of columns (ShopGrid)
  worn?: string; // a frame or lash: the start of its worn photo's `sizes`, for the lists it's large in (ShopGrid)
  id?: string;
}) {
  const { lang, wished, toggleWish, compare, toggleCompare, toast } = useShop();
  const { add, openBag } = useCommerce();
  const router = useRouter();
  const [adding, setAdding] = useState(false);
  const [added, setAdded] = useState(false);
  const [selected, setSelected] = useState(() =>
    Math.max(
      0,
      product.variants.findIndex((v) => v.variant_code === shade),
    ),
  );
  const variant = product.variants[selected] ?? product.variants[0];
  if (!variant) return null;
  const href = `/${lang}/p/${product.product_slug}?shade=${variant.variant_code}`;
  const kind = product.product_kind;
  const lenses = kind === "lenses";
  const several = product.variants.length > 1;
  const name = lenses || several ? variant.variant_name : product.product_name; // one version: nothing to tell apart
  const photoOf = (code: string) => cardPhotos(product, code)[0]?.media_url;
  const eyeOf = (code: string) =>
    product.media.find((m) => m.media_role === "eye_closeup" && m.variant_code === code)?.media_url;
  const [first, second] = viewsOf(product, variant.variant_code);
  const isWished = wished(variant.variant_code);
  const comparing = compare.some((c) => c.slug === product.product_slug);
  const price = money(product.price_from, lang);
  const details = lenses
    ? [attr(product.attributes, "replacement_schedule")?.value_label ?? "", variant.variant_name]
    : [...new Set(highlightsOf(product).slice(0, 2))]; // "Mega volume" can be its style and its density

  return (
    <article
      id={id}
      className={`card${lenses ? "" : " card--item"}`}
      data-reveal
      style={{ "--i": index % 4 } as CSSProperties}
      // Also when another shade comes, and for a hand that was here before the page's scripts.
      ref={(card) => {
        if (card?.matches(":hover, :focus-within")) inFull(card);
      }}
      onPointerEnter={(e) => {
        if (e.pointerType !== "mouse") return;
        inFull(e.currentTarget);
        preloadPortraits(product);
      }}
      onFocus={(e) => inFull(e.currentTarget)}
    >
      <div className="card__media" style={{ "--c": variant.color_hex } as CSSProperties}>
        <Link
          className="card__open"
          href={href}
          aria-label={t(d.card.view, { brand: product.brand_name, name: product.product_name, price })}
        >
          {/* The close-up starts on her own iris: it needs to know where that is. */}
          <span
            className={`card__vis card__vis--${lenses ? "eye" : "worn"}`}
            style={first && place(first, kind).pupils}
            // The way to a lens's page goes into her eye: a phone hasn't fetched that photo yet (globals.css).
            onPointerDown={
              lenses ? (e) => e.currentTarget.querySelectorAll("img").forEach((i) => (i.loading = "eager")) : undefined
            }
            onClick={(e) => travel(e.currentTarget)}
          >
            {first && (
              <Picture
                className="card__a"
                m={first}
                kind={kind}
                sizes={
                  large
                    ? `(max-width: 760px) ${large.includes("2") ? 100 : 50}vw, ${/[34]/.test(large) ? 50 : 32}vw`
                    : (second ? "" : worn) + CARD_SIZES
                }
              />
            )}
            {second && <Picture className="card__b" m={second} kind={kind} sizes={worn + SMALL} />}
          </span>
        </Link>
        {flag && <span className={`card__flag${product.compare_at_from ? " is-sale" : ""}`}>{flag}</span>}
        <button
          type="button"
          className="card__wish"
          aria-pressed={isWished}
          aria-label={t(isWished ? d.card.unsave : d.card.save, { name: product.product_name })}
          onClick={(e) => {
            toggleWish(variant.variant_code);
            if (!isWished && !still())
              e.currentTarget.firstElementChild!.animate(
                { transform: ["scale(1)", "scale(.8)", "scale(1.16)", "scale(1)"] },
                { duration: 420, easing: "ease-out" },
              );
          }}
        >
          <span>
            <Icon name="heart" size={20} />
            <Icon name="heart" size={20} className="is-full" />
          </span>
        </button>
        <button
          type="button"
          className="card__cmp"
          aria-pressed={comparing}
          aria-label={t(d.card.compareItem, { name: product.product_name })}
          title={comparing ? d.card.comparing : d.card.compare}
          onClick={() =>
            toggleCompare({
              slug: product.product_slug,
              hex: variant.color_hex,
              kind: product.product_kind,
              image: lenses ? undefined : photoOf(variant.variant_code),
            })
          }
        >
          <Icon name={comparing ? "check" : "compare"} size={18} />
        </button>
        <TryOnButton
          sku={variant.variant_code}
          label={d.card.tryOn}
          ariaLabel={t(d.card.tryOnShade, { shade: name })}
          className="card__try"
        />
      </div>
      <div className="card__body">
        <h3 className="card__title">
          <Link href={href}>{product.product_name}</Link>
        </h3>
        <p className="card__meta">
          {brand && <b>{product.brand_name} · </b>}
          {(brand ? details.slice(-1) : details).filter(Boolean).join(" · ")}
        </p>
        {several && (
          <div className="card__shades" onPointerDown={() => preloadPortraits(product)}>
            <Swatches
              variants={product.variants}
              selected={selected}
              onSelect={setSelected}
              label={t(lenses ? d.card.shadeGroup : d.card.versionGroup, { name: product.product_name })}
              pickOnHover
              photo={lenses ? eyeOf : photoOf}
              eyes={lenses}
            />
            {product.variants.length > 4 && (
              // Phones show three and this, so the shades stay on one line.
              <Link
                className="card__more"
                href={href}
                aria-label={t(d.card.allShades, { n: product.variants.length, name: product.product_name })}
              >
                +{product.variants.length - 3}
              </Link>
            )}
          </div>
        )}
      </div>
      <p className="card__price">
        <Price amount={product.price_from} was={product.compare_at_from} lang={lang} d={d.common} short />
      </p>
      <button
        type="button"
        className="card__quick"
        disabled={adding}
        aria-busy={adding}
        data-added={added || undefined}
        onClick={async (e) => {
          // Quick add = this shade with no power (0.00), the usual pick for coloured lenses. Powers: product page.
          // Anything else goes straight in when there's one size to buy; with a choice to make, its page opens.
          const button = e.currentTarget;
          setAdding(true);
          const { data, error } = await client.GET("/api/v1/store/products/{product_slug}", {
            params: { path: { product_slug: product.product_slug } },
          });
          if (!data) {
            toast(messageOf(error, d.bag.failed), "error"); // no connection: she stays in the list
            return setAdding(false);
          }
          const skus = data.variants.find((v) => v.variant_code === variant.variant_code)?.skus ?? [];
          const pick = lenses ? skus.find((s) => s.attributes.lens_power === "0") : skus.length === 1 && skus[0];
          if (!pick || pick.quantity_available <= 0) router.push(href);
          else if (await add([{ sku_code: pick.sku_code, quantity: 1 }], button)) {
            setAdded(true);
            setTimeout(() => setAdded(false), 1700);
            const words = lenses
              ? t(d.bag.addedPlano, { shade: variant.variant_name })
              : t(d.bag.addedItem, { name: product.product_name });
            setTimeout(() => toast(words, { label: d.bag.view, run: openBag }), 500); // once it's in the bag
          }
          setAdding(false);
        }}
        aria-label={t(lenses || several ? d.card.addShade : d.card.addItem, {
          brand: product.brand_name,
          name: product.product_name,
          shade: variant.variant_name,
        })}
      >
        <Icon name="bag" size={19} />
        <Icon name="check" size={19} />
        <span>{d.card.addToBag}</span>
      </button>
    </article>
  );
}
