"use client";

import Image from "next/image";
import { useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";

import { Swatches, Price } from "@/components/ProductCard";
import { useShop } from "@/components/providers";
import { ShapeIcon } from "@/components/shapes";
import { count } from "@/components/Track";
import { TryOnButton } from "@/components/TryOn";
import type { ProductDetail } from "@/lib/api";
import { attr, detailLabel, highlightsOf, photosOf } from "@/lib/attributes";
import { t } from "@/lib/format";

import { BuyPanel, stockNote, type PdpProps, type PdpStrings, type Sku } from "./BuyPanel";
import { LensPicker, useLenses } from "./Lenses";
import { Spin360 } from "./Spin360";

type Axis = { code: string; name: string; options: { value: string; label: string; hint: string }[] };
const SIZE = "size"; // a frame's three numbers are one size, not three choices
const valueOf = (sku: Sku, code: string) => (code === SIZE ? sku.sku_code : sku.attributes[code]);
const DENSITY = ["ultra_light", "light", "medium", "full", "extra_full", "mega"];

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

/** A group of choices in the middle of the screen, its first one focused. */
function show(group: Element | null | undefined) {
  group?.scrollIntoView({ block: "center" });
  group?.querySelector<HTMLElement>("button, input:not(:disabled)")?.focus({ preventScroll: true });
}

/** Reads ?shade= and ?pick= (from the try-on's "Add to cart": there's still a choice to make). */
export function ItemViewFromUrl(props: PdpProps) {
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

/** Glasses, lashes and any category that isn't lenses: photos, the version (a frame's colour), then what its items
 *  differ by. Only a lone choice is made for the shopper. */
export function ItemView({
  initialVersion = null,
  pickItem = false,
  ...props
}: PdpProps & { initialVersion?: string | null; pickItem?: boolean }) {
  const { lang, d, product } = props;
  const { toast, viewed } = useShop();
  const [selected, setSelected] = useState(() =>
    Math.max(
      0,
      product.variants.findIndex((v) => v.variant_code === initialVersion),
    ),
  );
  const [shot, setShot] = useState(0); // index in the photos, or -1 for the 360° view
  const [picks, setPicks] = useState<Record<string, string>>({});
  const [tried, setTried] = useState(pickItem ? initialVersion : null); // the version the try-on's "Add to cart" asked for
  const pickers = useRef<HTMLDivElement>(null);
  const lens = useLenses(product.product_slug, product.product_kind === "glasses", d.glasses);
  useEffect(() => {
    viewed(product.product_slug);
    count("product_view", product.product_slug);
  }, [product.product_slug]); // eslint-disable-line react-hooks/exhaustive-deps -- once per product
  useEffect(() => {
    if (!pickItem) return;
    show(pickers.current?.querySelector("[data-axis]")); // from the try-on: the first choice to make
    toast(""); // the wait for this page is over
  }, [pickItem, toast]);
  const variant = product.variants[selected] ?? product.variants[0];
  if (!variant) return null;

  const photos = photosOf(product, variant.variant_code);
  const frames = product.media.filter(
    (m) => m.media_role === "spin" && (!m.variant_code || m.variant_code === variant.variant_code),
  );
  const photo = photos[shot] ?? photos[0];
  const several = product.variants.length > 1;
  const badge = attr(product.attributes, "merch_badge")?.value_label;
  const density = attr(product.attributes, "lash_density");
  const step = DENSITY.indexOf(density?.value ?? "");
  const versionLabel = product.product_kind === "glasses" ? d.pdp.frameColour : d.pdp.version;

  const { skus } = variant;
  const axes = axesOf(product, skus, d.pdp);
  const picked = (axis: Axis) => (axis.options.length === 1 ? axis.options[0].value : picks[axis.code]);
  const matches = (sku: Sku, but?: Axis) =>
    axes.every((a) => a === but || !picked(a) || valueOf(sku, a.code) === picked(a));
  const optionName = (axis: Axis) => (lang === "ar" ? axis.name : axis.name.toLowerCase());
  const missing = axes.find((a) => !picked(a));
  const chosen = missing ? undefined : skus.find((s) => matches(s));
  const choose = (axis: Axis, value: string) =>
    setPicks(
      // Keeps the other choices while that item exists; otherwise the newest choice wins.
      skus.some((s) => valueOf(s, axis.code) === value && matches(s, axis))
        ? { ...picks, [axis.code]: value }
        : { [axis.code]: value },
    );
  const toChoice = () =>
    show(
      (missing && pickers.current?.querySelector(`[data-axis="${missing.code}"]`)) ||
        (lens.missing && document.getElementById("lenses")) ||
        pickers.current,
    );
  /** The try-on's "Add to cart" for this page's version, with something still to choose or none left. */
  const ask = () => {
    flushSync(() => setTried(variant.variant_code)); // the line that says why, before scrolling to it
    toChoice();
    const left = chosen?.quantity_available;
    const stock = left ? t(d.pdp.onlyLeftItem, { n: left }) : d.pdp.outOfStock;
    toast(missing ? "" : lens.missing || `${product.product_name} · ${stock}`);
  };

  return (
    <section className="pdp wrap">
      <div>
        <div className="pdp__stage pdp__stage--item">
          {badge && <span className="pdp__tag">{badge}</span>}
          {shot < 0 ? (
            <Spin360
              key={variant.variant_code}
              frames={frames}
              label={t(d.pdp.spinLabel, { shade: product.product_name })}
            />
          ) : (
            photo && (
              <Image
                key={photo.media_url}
                className={photo.media_role === "packshot" ? "is-pack" : undefined}
                src={photo.media_url}
                alt={photo.alt_text || product.product_name}
                width={900}
                height={900}
                sizes="(max-width: 960px) 90vw, 50vw"
                priority
              />
            )
          )}
          {variant.vto_available && (
            <TryOnButton
              sku={variant.variant_code}
              label={d.card.tryOn}
              ariaLabel={t(d.card.tryOnShade, { shade: several ? variant.variant_name : product.product_name })}
              className="card__try pdp__try"
            />
          )}
        </div>
        {photos.length + frames.length > 1 && (
          <div className="pdp__thumbs" role="group" aria-label={d.pdp.viewsLabel}>
            {photos.map((m, i) => (
              <button
                type="button"
                key={m.media_url}
                className="thumb thumb--item"
                aria-pressed={m === photo && shot >= 0}
                aria-label={t(d.pdp.photoN, { n: i + 1, total: photos.length })}
                onClick={() => setShot(i)}
              >
                <Image src={m.media_url} alt="" width={160} height={160} sizes="120px" />
              </button>
            ))}
            {frames.length >= 8 && (
              <button type="button" className="thumb" aria-pressed={shot < 0} onClick={() => setShot(-1)}>
                <span className="thumb__spin" aria-hidden="true">
                  360°
                </span>
                {d.pdp.views.spin.split(" ·")[0]}
              </button>
            )}
          </div>
        )}
      </div>
      <div className="pdp__info">
        <p className="eyebrow">{highlightsOf(product).join(" · ")}</p>
        <p className="pdp__brand">{product.brand_name}</p>
        <h1 className="pdp__title">{product.product_name}</h1>
        <div className="pdp__price">
          <span className="card__price">
            <Price
              amount={chosen?.price_amount ?? product.price_from}
              was={chosen ? chosen.compare_at_amount : product.compare_at_from}
              lang={lang}
              d={d.common}
            />
            {product.compare_at_from && <span className="card__badge is-sale">{d.common.sale}</span>}
          </span>
          <span className="note">
            {product.rating.count
              ? t(d.pdp.rating, { avg: Number(product.rating.average).toFixed(1), count: product.rating.count })
              : d.pdp.noRating}
          </span>
        </div>
        <p className="lede">{product.short_description}</p>
        {density && step >= 0 && (
          <p className="density">
            <span className="density__bar" aria-hidden="true">
              {DENSITY.map((code, i) => (
                <i key={code} className={i <= step ? "is-on" : undefined} />
              ))}
            </span>
            {density.attribute_name}: <b>{density.value_label}</b>
          </p>
        )}

        {(several || variant.vto_available) && (
          <div className="opt">
            {several && (
              <>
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
              </>
            )}
            {variant.vto_available && (
              <TryOnButton sku={variant.variant_code} label={d.pdp.tryOn} className="btn btn--ghost btn--block tryon" />
            )}
          </div>
        )}

        <div ref={pickers}>
          {axes.map((axis) => {
            const value = picked(axis);
            const option = axis.options.find((o) => o.value === value);
            return (
              <div className="opt" key={axis.code}>
                <div className="opt__head">
                  <span className="opt__label">{axis.name}</span>
                  <span className="opt__value">
                    <bdi>{option?.label}</bdi>
                    {option?.hint && <small> · {option.hint}</small>}
                  </span>
                </div>
                {tried === variant.variant_code && axis.code === missing?.code && (
                  <p className="notice" role="status">
                    {t(d.tryOn.chooseOption, { option: optionName(axis), name: product.product_name })}
                  </p>
                )}
                {axis.options.length > 1 && (
                  <div className="chips picks" role="group" aria-label={axis.name} data-axis={axis.code}>
                    {axis.options.map((o) => {
                      const made = skus.filter((s) => valueOf(s, axis.code) === o.value && matches(s, axis));
                      const sold = !made.some((s) => s.quantity_available > 0);
                      return (
                        <button
                          type="button"
                          key={o.value}
                          className={`chip${sold ? " is-sold" : ""}`}
                          aria-pressed={o.value === value}
                          onClick={() => choose(axis, o.value)}
                        >
                          <ShapeIcon of={axis.code} code={o.value} />
                          <bdi>{o.label}</bdi>
                          {sold && <span className="sr-only"> · {made.length ? d.pdp.outOfStock : d.pdp.notMade}</span>}
                        </button>
                      );
                    })}
                  </div>
                )}
                {axis.code === SIZE && axis.options.length > 1 && (
                  <FindSize d={d.pdp} product={product} skus={skus} onFound={(sku) => choose(axis, sku)} />
                )}
              </div>
            );
          })}
          <p className="note" aria-live="polite">
            {stockNote(chosen, d.pdp, d.pdp.onlyLeftItem)}
          </p>
        </div>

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
              ? t(d.pdp.chooseOption, { name: optionName(missing) })
              : lens.missing && chosen?.quantity_available
                ? lens.missing
                : d.pdp.outOfStock
          }
          onChoose={(fromTryOn) => (fromTryOn ? ask() : toChoice())}
          fromTryOn={tried === variant.variant_code}
          added={t(d.bag.addedItem, { name: product.product_name })}
          flyFrom=".pdp__stage--item img"
          image={photos[0]?.media_url}
        />
      </div>
    </section>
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
