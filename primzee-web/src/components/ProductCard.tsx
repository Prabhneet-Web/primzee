"use client";

import Image, { getImageProps } from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type CSSProperties } from "react";
import { preload } from "react-dom";

import type { Dictionary } from "@/app/[lang]/dictionaries";
import type { Locale, ProductCard as Product, Variant } from "@/lib/api";
import { attr, highlightsOf, photosOf } from "@/lib/attributes";
import { client } from "@/lib/client";
import { money, t } from "@/lib/format";

import { useCommerce } from "./commerce";
import { useShop } from "./providers";
import { TryOnButton } from "./TryOn";
import { Icon } from "./ui";

export type CardStrings = Pick<Dictionary, "card" | "common" | "bag">;

/** A photo by role: this shade's own, else one shared by every shade, else another shade's (never an empty card). */
const mediaOf = (product: Product, role: string, shade: string) =>
  product.media.find((m) => m.media_role === role && m.variant_code === shade) ??
  product.media.find((m) => m.media_role === role && !m.variant_code) ??
  product.media.find((m) => m.media_role === role);

const CARD_SIZES = "(max-width: 760px) 50vw, 25vw";
const FACE = { width: 428, height: 724 }; // the portrait's box on a card (and in preloadPortraits)

/** A card's photos. Frames and lash strips are compared by the product itself, so it comes first and the face or eye
 *  wearing it second (a shared worn photo before another angle of this colour). Owner, Dec 2026: the strips. */
const cardPhotos = (product: Product, code: string) => {
  const photos = photosOf(product, code);
  const rank = (m: (typeof photos)[number]) =>
    m.media_role === "packshot" ? 0 : m.media_role === "model" || m.media_role === "eye_closeup" ? 1 : 2;
  return ["glasses", "lashes"].includes(product.product_kind) ? photos.toSorted((a, b) => rank(a) - rank(b)) : photos;
};

/** Fetches every shade's portrait of a card, at the size the card shows it (same srcset, so the same file), at low
 *  priority: pointing at a shade then shows it at once (owner, Dec 2026: they loaded a little slowly). Mouse only. */
function preloadPortraits(product: Product) {
  for (const v of product.variants) {
    const face =
      product.product_kind === "lenses"
        ? mediaOf(product, "model", v.variant_code)
        : cardPhotos(product, v.variant_code)[0];
    if (!face) continue;
    const { props } = getImageProps({ src: face.media_url, alt: "", ...FACE, sizes: CARD_SIZES });
    preload(props.src, { as: "image", imageSrcSet: props.srcSet, imageSizes: props.sizes, fetchPriority: "low" });
  }
}

/** Face photo with the eye close-up crossfading in on hover (the mockup's cardVis), for the shade picked. Glasses,
 *  lashes and the rest: their first photo, then the second. */
export function CardVisual({
  product,
  shade,
  alt = false,
  sizes,
}: {
  product: Product;
  shade: string;
  alt?: boolean;
  sizes: string;
}) {
  if (product.product_kind !== "lenses")
    return (
      <span className="card__vis card__vis--item">
        {cardPhotos(product, shade)
          .slice(0, 2)
          .map((m) => (
            // A packshot is shown whole; a worn photo fills the card.
            <Image
              key={m.media_url}
              className={m.media_role === "packshot" ? "is-pack" : undefined}
              src={m.media_url}
              alt=""
              {...FACE}
              sizes={sizes}
            />
          ))}
      </span>
    );
  const face = mediaOf(product, "model", shade),
    eye = mediaOf(product, "eye_closeup", shade);
  return (
    <span className={`card__vis${alt ? " is-alt" : ""}`}>
      {face && <Image className="card__face" src={face.media_url} alt="" {...FACE} sizes={sizes} />}
      {eye && <Image className="card__eye" src={eye.media_url} alt="" width={408} height={375} sizes={sizes} />}
    </span>
  );
}

export function Price({
  amount,
  was,
  lang,
  d,
}: {
  amount?: string | null;
  was?: string | null;
  lang: Locale;
  d: CardStrings["common"];
}) {
  return was ? (
    <>
      <s>
        <span className="sr-only">{d.was} </span>
        {money(was, lang)}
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

export function Swatches({
  variants,
  selected,
  onSelect,
  label,
  large = false,
  pickOnHover = false,
  photo,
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
}) {
  return (
    <div className={`swatches${large ? " swatches--lg" : ""}`} role="group" aria-label={label}>
      {variants.map((v, i) => (
        <button
          type="button"
          key={v.variant_code}
          className={`swatch${photo ? " swatch--photo" : ""}`}
          aria-pressed={i === selected}
          aria-label={v.variant_name}
          title={v.variant_name}
          style={{ "--c": v.color_hex } as CSSProperties}
          onClick={() => onSelect(i)}
          onMouseEnter={pickOnHover ? () => onSelect(i) : undefined}
        >
          {!photo ? (
            <span />
          ) : photo(v.variant_code) ? (
            <Image src={photo(v.variant_code)!} alt="" width={64} height={64} sizes="64px" />
          ) : (
            <b aria-hidden="true">{v.variant_name[0]}</b>
          )}
        </button>
      ))}
    </div>
  );
}

export function ProductCard({
  product,
  index,
  d,
  shade,
}: {
  product: Product;
  index: number;
  d: CardStrings;
  shade?: string;
}) {
  const { lang, wished, toggleWish, compare, toggleCompare, toast } = useShop();
  const { add } = useCommerce();
  const router = useRouter();
  const [adding, setAdding] = useState(false);
  const [selected, setSelected] = useState(() =>
    Math.max(
      0,
      product.variants.findIndex((v) => v.variant_code === shade),
    ),
  );
  const variant = product.variants[selected] ?? product.variants[0];
  if (!variant) return null;
  const href = `/${lang}/p/${product.product_slug}?shade=${variant.variant_code}`;
  const flag = product.compare_at_from ? d.common.sale : attr(product.attributes, "merch_badge")?.value_label;
  const lenses = product.product_kind === "lenses";
  const several = product.variants.length > 1;
  const name = lenses || several ? variant.variant_name : product.product_name; // one version: nothing to tell apart
  const photoOf = (code: string) => cardPhotos(product, code)[0]?.media_url;
  const isWished = wished(variant.variant_code);
  const comparing = compare.some((c) => c.slug === product.product_slug);
  const price = money(product.price_from, lang);

  return (
    <article
      className="card"
      data-reveal
      style={{ "--i": index % 4 } as CSSProperties}
      onPointerEnter={(e) => e.pointerType === "mouse" && preloadPortraits(product)}
    >
      <div className="card__media aura" style={{ "--c": variant.color_hex } as CSSProperties}>
        <Link
          className="card__open"
          data-cursor="" // empty: the cursor says its usual "View" (a bare attribute is "true")
          href={href}
          aria-label={t(d.card.view, { brand: product.brand_name, name: product.product_name, price })}
        >
          <CardVisual product={product} shade={variant.variant_code} alt={index % 2 === 1} sizes={CARD_SIZES} />
        </Link>
        {flag && <span className={`card__flag${product.compare_at_from ? " is-sale" : ""}`}>{flag}</span>}
        <TryOnButton
          sku={variant.variant_code}
          label={d.card.tryOn}
          ariaLabel={t(d.card.tryOnShade, { shade: name })}
          className="card__try"
        />
        <button
          type="button"
          className="card__quick"
          disabled={adding}
          aria-busy={adding}
          onClick={async (e) => {
            // Quick add = this shade with no power (0.00), the usual pick for coloured lenses. Powers: product page.
            // Anything else goes straight in when there's one size to buy; with a choice to make, its page opens.
            const visual = e.currentTarget.closest(".card")?.querySelector(".card__vis");
            setAdding(true);
            const { data } = await client.GET("/api/v1/store/products/{product_slug}", {
              params: { path: { product_slug: product.product_slug } },
            });
            const skus = data?.variants.find((v) => v.variant_code === variant.variant_code)?.skus ?? [];
            const pick = lenses ? skus.find((s) => s.attributes.lens_power === "0") : skus.length === 1 && skus[0];
            if (!pick || pick.quantity_available <= 0) router.push(href);
            else if (await add([{ sku_code: pick.sku_code, quantity: 1 }], visual))
              toast(
                lenses
                  ? t(d.bag.addedPlano, { name: product.product_name, shade: variant.variant_name })
                  : t(d.bag.addedItem, { name: product.product_name }),
              );
            setAdding(false);
          }}
          aria-label={t(lenses || several ? d.card.addShade : d.card.addItem, {
            brand: product.brand_name,
            name: product.product_name,
            shade: variant.variant_name,
          })}
        >
          <Icon name="bag" size={17} />
          <span>{d.card.addToBag}</span>
        </button>
      </div>
      <div className="card__body">
        <p className="card__brand">{product.brand_name}</p>
        <div className="card__row">
          <h3 className="card__title">
            <Link href={href}>{product.product_name}</Link>
          </h3>
          <button
            type="button"
            className="iconbtn card__wish is-wish"
            aria-pressed={isWished}
            aria-label={t(isWished ? d.card.unsave : d.card.save, { name: product.product_name })}
            onClick={() => toggleWish(variant.variant_code)}
          >
            <Icon name="heart" />
          </button>
        </div>
        <p className="card__meta">
          {lenses ? (
            <>
              {attr(product.attributes, "replacement_schedule")?.value_label} · <span>{variant.variant_name}</span>
            </>
          ) : (
            highlightsOf(product).slice(0, 2).join(" · ")
          )}
        </p>
        <p className="card__price">
          <Price amount={product.price_from} was={product.compare_at_from} lang={lang} d={d.common} />
        </p>
        <div className="card__foot">
          {(lenses || several) && (
            <Swatches
              variants={product.variants}
              selected={selected}
              onSelect={setSelected}
              label={t(lenses ? d.card.shadeGroup : d.card.versionGroup, { name: product.product_name })}
              pickOnHover
              photo={lenses ? undefined : photoOf}
            />
          )}
          <button
            type="button"
            className="card__cmp"
            aria-pressed={comparing}
            onClick={() =>
              toggleCompare({
                slug: product.product_slug,
                hex: variant.color_hex,
                kind: product.product_kind,
                image: lenses ? undefined : photoOf(variant.variant_code),
              })
            }
          >
            <Icon name={comparing ? "check" : "plus"} size={14} />
            {comparing ? d.card.comparing : d.card.compare}
          </button>
        </div>
      </div>
    </article>
  );
}
