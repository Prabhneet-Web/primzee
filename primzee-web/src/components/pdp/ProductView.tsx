"use client";

import Image from "next/image";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { flushSync } from "react-dom";

import { eyes, type Prescription } from "@/components/account/Prescriptions";
import { useCommerce } from "@/components/commerce";
import { EyeSvg, LensSvg } from "@/components/illustrations";
import { Price, Swatches } from "@/components/ProductCard";
import { useShop } from "@/components/providers";
import { TryOnButton } from "@/components/TryOn";

import { BuyPanel, stockNote, type PdpProps } from "./BuyPanel";
import { Spin360 } from "./Spin360";
import { attr } from "@/lib/attributes";
import { client } from "@/lib/client";
import { power, t } from "@/lib/format";
import { shopUrl } from "@/components/shop/state";
import { count } from "@/components/Track";

type View = "lens" | "pack" | "worn" | "face" | "spin" | "preview";

/** Reads ?shade=, ?view= and ?pick=power (deep links from cards, the hero, the Shade Studio and the try-on). */
export function ProductViewFromUrl(props: PdpProps) {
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
  initialShade = null,
  initialView = null,
  pickPower = false,
}: PdpProps & {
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
  // null: the default view, the on-eye photo when the shade has one (coloured lenses are judged on the eye).
  const [view, setView] = useState<View | null>(
    initialView && ["lens", "pack", "worn", "spin", "preview"].includes(initialView) ? initialView : null,
  );
  const [eachEye, setEachEye] = useState(false);
  const [right, setRight] = useState("");
  const [left, setLeft] = useState("");
  const [saved, setSaved] = useState<Prescription[]>([]);
  const [rxId, setRxId] = useState("");
  const [asked, setAsked] = useState(pickPower ? initialShade : null); // the shade the try-on's "Add to cart" asked for
  const powerRef = useRef<HTMLSelectElement>(null); // a ref: Next keeps the last product page mounted, hidden
  useEffect(() => {
    if (!pickPower) return;
    powerRef.current?.focus(); // from the try-on: the power is all that's left to choose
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
  const variant = product.variants[selected] ?? product.variants[0];
  if (!variant) return null;

  const media = (role: string) =>
    product.media.find((m) => m.media_role === role && (!m.variant_code || m.variant_code === variant.variant_code));
  const pack = media("packshot"),
    worn = media("eye_closeup"),
    face = media("model"); // the shade worn by a model: each shade's own portrait
  const photo = (v: View) => (v === "pack" ? pack : v === "face" ? face : worn)!;
  // A turn needs enough frames to read as one; this shade's own, else ones shared by every shade.
  const spinOf = (code: string | null) =>
    product.media.filter((m) => m.media_role === "spin" && (m.variant_code ?? null) === code);
  const frames = spinOf(variant.variant_code).length ? spinOf(variant.variant_code) : spinOf(null);
  const views: View[] = [
    ...(worn ? (["worn"] as View[]) : []),
    ...(face ? (["face"] as View[]) : []),
    "lens",
    ...(pack ? (["pack"] as View[]) : []),
    ...(frames.length >= 8 ? (["spin"] as View[]) : []),
    "preview",
  ];
  const shown: View = view && views.includes(view) ? view : worn ? "worn" : "lens";
  const skuFor = (value: string) => variant.skus.find((s) => s.attributes.lens_power === value);
  const powers = [...variant.skus].sort((a, b) => Number(b.attributes.lens_power) - Number(a.attributes.lens_power));
  const chosen = eachEye ? [skuFor(right), skuFor(left)] : [skuFor(right)];
  const stock = (i: number) => chosen[i]?.quantity_available ?? 0;
  const toChoose = !eachEye ? "power" : stock(1) < stock(0) ? "power-l" : "power-r";
  const family = attr(variant.attributes, "color_family")?.value_label;
  const wear = attr(product.attributes, "replacement_schedule")?.value_label;
  const badge = attr(product.attributes, "merch_badge")?.value_label;
  const perBox = chosen[0]?.attributes.pack_quantity ?? variant.skus[0]?.attributes.pack_quantity;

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
    if (r === undefined || l === undefined) return toast(t(d.pdp.rxUnavailable, { name: p.profile_name }));
    setRxId(id);
    setEachEye(r !== l);
    setRight(r);
    setLeft(l);
  };

  const powerSelect = (id: string, label: string, value: string, set: (v: string) => void, hideLabel = false) => (
    <div className="field">
      <label htmlFor={id} className={hideLabel ? "sr-only" : "opt__label"}>
        {label}
      </label>
      <span className="select">
        <select
          id={id}
          ref={id === toChoose ? powerRef : undefined}
          value={value}
          required
          onChange={(e) => {
            set(e.target.value);
            setRxId("");
            // A power sold out in this shade can still be chosen, so the shopper learns it and finds it elsewhere;
            // the pick is counted as demand the shop missed (Analytics).
            if ((skuFor(e.target.value)?.quantity_available ?? 1) <= 0) count("power_sold_out", product.product_slug);
          }}
        >
          <option value="" disabled>
            {d.pdp.choosePower}
          </option>
          {powers.map((s) => {
            const v = s.attributes.lens_power ?? "";
            return (
              <option key={s.sku_code} value={v}>
                {v === "0" ? d.pdp.noPower : power(v)}
                {s.quantity_available <= 0 ? ` · ${d.pdp.outOfStock}` : ""}
              </option>
            );
          })}
        </select>
      </span>
      <p className="note" aria-live="polite">
        {stockNote(skuFor(value), d.pdp)}
        {(skuFor(value)?.quantity_available ?? 1) <= 0 && (
          <>
            {" · "}
            <Link className="link" href={shopUrl(lang, { pick: { lens_power: value } })}>
              {t(d.pdp.soldOutInPower, { power: value === "0" ? d.pdp.noPower : power(value) })}
            </Link>
          </>
        )}
      </p>
    </div>
  );

  return (
    <section className="pdp wrap">
      <div>
        <div className="pdp__stage aura" data-view={shown} style={{ "--c": variant.color_hex } as CSSProperties}>
          <span className="pdp__no">N° {String(selected + 1).padStart(2, "0")}</span>
          {badge && <span className="pdp__tag">{badge}</span>}
          <div className="pdp__layer pdp__lens">
            <LensSvg hex={variant.color_hex} label={`${product.product_name}, ${variant.variant_name}`} />
          </div>
          {(shown === "pack" || shown === "worn" || shown === "face") && (
            <span
              className={`pdp__layer shot${shown === "worn" ? " shot--wide" : shown === "face" ? " shot--face" : ""}`}
            >
              <Image
                key={`${shown}${photo(shown).media_url}`}
                src={photo(shown).media_url}
                alt={photo(shown).alt_text}
                width={780}
                height={591}
                sizes="(max-width: 960px) 90vw, 50vw"
                priority
              />
              {shown === "worn" && worn?.dark_eyes && <span className="shot__caption">{d.pdp.wornCaption}</span>}
            </span>
          )}
          {shown === "spin" && (
            <div className="pdp__layer pdp__spin">
              <Spin360
                key={variant.variant_code}
                frames={frames}
                label={t(d.pdp.spinLabel, { shade: variant.variant_name })}
              />
            </div>
          )}
          <div className="pdp__layer pdp__iris">
            <EyeSvg hex={variant.color_hex} label={`${d.pdp.views.preview}: ${variant.variant_name}`} />
          </div>
          <p className="pdp__cap">{d.pdp.views[shown]}</p>
          {variant.vto_available && (
            <TryOnButton
              sku={variant.variant_code}
              label={d.card.tryOn}
              ariaLabel={t(d.card.tryOnShade, { shade: variant.variant_name })}
              className="card__try pdp__try"
            />
          )}
        </div>
        <div className="pdp__thumbs" role="group" aria-label={d.pdp.viewsLabel}>
          {views.map((v) => (
            <button type="button" key={v} className="thumb" aria-pressed={shown === v} onClick={() => setView(v)}>
              {v === "lens" ? (
                <span className="thumb__lens">
                  <LensSvg hex={variant.color_hex} />
                </span>
              ) : v === "preview" ? (
                <span className="thumb__iris" style={{ "--c": variant.color_hex } as CSSProperties} />
              ) : v === "spin" ? (
                <span className="thumb__spin" aria-hidden="true">
                  360°
                </span>
              ) : (
                <span className={`shot${v === "worn" ? " shot--wide" : v === "face" ? " shot--face" : ""}`}>
                  <Image src={photo(v).media_url} alt="" width={160} height={120} sizes="120px" />
                </span>
              )}
              {d.pdp.views[v].split(" ·")[0]}
            </button>
          ))}
        </div>
        <p className="note">{d.pdp.renderNote}</p>
      </div>
      <div className="pdp__info">
        <p className="eyebrow">
          {t(d.pdp.eyebrow, { family: family ?? "", wear: wear ?? "" })}
          {badge ? ` · ${badge}` : ""}
        </p>
        <p className="pdp__brand">{product.brand_name}</p>
        <h1 className="pdp__title">{product.product_name}</h1>
        <div className="pdp__price">
          <span className="card__price">
            <Price
              amount={chosen[0]?.price_amount ?? product.price_from}
              was={chosen[0]?.compare_at_amount ?? product.compare_at_from}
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
        {/* "Will it show on my brown eyes?": the top question here, answered for this shade's effect. */}
        {(() => {
          const effect = attr(product.attributes, "effect_intensity")?.value as
            keyof typeof d.pdp.onDarkEyes | undefined;
          return effect && d.pdp.onDarkEyes[effect] ? <p className="note">{d.pdp.onDarkEyes[effect]}</p> : null;
        })()}

        <div className="opt">
          <div className="opt__head">
            <span className="opt__label">{d.pdp.shade}</span>
            <span className="opt__value">{variant.variant_name}</span>
          </div>
          <Swatches
            variants={product.variants}
            selected={selected}
            large
            label={t(d.card.shadeGroup, { name: product.product_name })}
            onSelect={(i) => {
              setSelected(i);
              setRight("");
              setLeft("");
              setRxId("");
              if (shown === "pack" || shown === "worn" || shown === "spin") setView("lens");
            }}
          />
          {variant.vto_available && (
            <TryOnButton sku={variant.variant_code} label={d.pdp.tryOn} className="btn btn--ghost btn--block tryon" />
          )}
        </div>

        <div className="opt">
          <div className="opt__head">
            <span className="opt__label">{d.pdp.power}</span>
          </div>
          <div className="seg" role="group" aria-label={d.pdp.power}>
            <button type="button" aria-pressed={!eachEye} onClick={() => setEachEye(false)}>
              {d.pdp.samePower}
            </button>
            <button type="button" aria-pressed={eachEye} onClick={() => setEachEye(true)}>
              {d.pdp.eachEye}
            </button>
          </div>
          {eachEye && <p className="note">{d.pdp.eachEyeNote}</p>}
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
          <div className="power-grid">
            {eachEye ? (
              <>
                {powerSelect("power-r", d.pdp.rightEye, right, setRight)}
                {powerSelect("power-l", d.pdp.leftEye, left, setLeft)}
              </>
            ) : (
              powerSelect("power", d.pdp.power, right, setRight, true)
            )}
          </div>
          <p className="notice">{d.pdp.powerAdvice}</p>
        </div>

        <BuyPanel
          {...{ lang, d, product, variant, assure, details, chosen }}
          quantityLabel={`${eachEye ? d.pdp.boxesPerEye : d.pdp.boxes}${
            perBox
              ? ` · ${
                  // A daily box lasts half as many days as it has lenses (two eyes): say so, not just "10 lenses".
                  attr(product.attributes, "replacement_schedule")?.value === "daily"
                    ? t(d.pdp.lensesDaily, { n: perBox, days: Math.floor(Number(perBox) / 2) })
                    : t(d.pdp.lensesPerBox, { n: perBox })
                }`
              : ""
          }`}
          choose={d.pdp.choosePower}
          onChoose={(fromTryOn) => {
            if (fromTryOn) {
              flushSync(() => setAsked(variant.variant_code)); // the line that says why, before scrolling to it
              const left = Math.min(...chosen.map((s) => s?.quantity_available ?? 0)); // some: more boxes wanted than that
              toast(left ? `${product.product_name} · ${t(d.pdp.onlyLeft, { n: left })}` : "");
            }
            powerRef.current?.scrollIntoView({ block: "center" });
            powerRef.current?.focus();
          }}
          added={t(d.bag.added, { name: product.product_name, shade: variant.variant_name })}
          flyFrom={`.pdp__stage[data-view="${shown}"] .pdp__layer, .pdp__stage .pdp__lens`}
          fromTryOn={asked === variant.variant_code}
        />
      </div>
    </section>
  );
}
