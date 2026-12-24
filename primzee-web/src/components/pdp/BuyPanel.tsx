"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";

import type { Dictionary } from "@/app/[lang]/dictionaries";
import { useCommerce, type Reorder } from "@/components/commerce";
import { useShop } from "@/components/providers";
import { addedNoTint, usePageProduct } from "@/components/TryOn";
import { Icon } from "@/components/ui";
import type { Locale, ProductDetail } from "@/lib/api";
import type { components } from "@/lib/api-schema";
import { money, t } from "@/lib/format";

export type PdpStrings = Pick<
  Dictionary,
  "pdp" | "common" | "card" | "bag" | "tryOn" | "glasses" | "account" | "error"
>;
export type Sku = ProductDetail["variants"][number]["skus"][number];
export type PdpProps = {
  lang: Locale;
  d: PdpStrings;
  product: ProductDetail;
  assure: { icon: "truck" | "shield" | "chat"; text: string; href?: string }[]; // delivery, payments, WhatsApp help
  details: ReactNode; // server-rendered accordions
};

export const stockNote = (sku: Sku | undefined, d: PdpStrings["pdp"], onlyLeft = d.onlyLeft) =>
  !sku
    ? ""
    : sku.quantity_available <= 0
      ? d.outOfStock
      : sku.quantity_available <= 3
        ? t(onlyLeft, { n: sku.quantity_available })
        : d.inStock;

/** The end of every product page's choices: quantity, reminder, Add to bag, what we promise, details, and the phone
 *  buy bar. `chosen` is what the pickers above settled on (two boxes for two eyes); undefined: still to choose. */
export function BuyPanel({
  lang,
  d,
  product,
  variant,
  assure,
  details,
  chosen,
  quantityLabel,
  choose,
  onChoose,
  added,
  flyFrom,
  image,
  fromTryOn = false,
  lenses = null,
  lensPrice = 0,
}: PdpProps & {
  variant: ProductDetail["variants"][number];
  chosen: (Sku | undefined)[];
  quantityLabel: string;
  choose: string; // the button until everything is chosen: "Choose your power"
  onChoose: (fromTryOn?: boolean) => void; // takes the shopper to what's left to choose
  added: string;
  flyFrom: string; // selector of the picture that flies to the bag
  image?: string; // for the compare tray (lenses are drawn there)
  fromTryOn?: boolean;
  lenses?: components["schemas"]["LensesInputRequest"] | null; // a frame made up with prescription lenses
  lensPrice?: number; // theirs, per pair
}) {
  const { wished, toggleWish, compare, toggleCompare, toast } = useShop();
  const { add, me, reorderDays, channels } = useCommerce();
  const [qty, setQty] = useState(1);
  const [busy, setBusy] = useState(false);
  const [reorder, setReorder] = useState<Reorder | null>(null);
  const buyRef = useRef<HTMLDivElement>(null);
  const [buyGone, setBuyGone] = useState(false); // the main buy button has scrolled up out of view (phones)
  useEffect(() => {
    // A scroll check, not an IntersectionObserver: a jump (End key, restored scroll) passes the button between
    // frames, and the observer never reports it.
    const update = () => setBuyGone((buyRef.current?.getBoundingClientRect().bottom ?? 1) < 0);
    update();
    addEventListener("scroll", update, { passive: true });
    return () => removeEventListener("scroll", update);
  }, []);
  const ready = chosen.every((s) => s && s.quantity_available >= qty);
  const unit = Number(chosen[0]?.price_amount ?? product.price_from ?? 0) + lensPrice;
  const total = unit * qty * chosen.length;
  const isWished = wished(variant.variant_code);
  const comparing = compare.some((c) => c.slug === product.product_slug);

  const addToBag = async (tried = fromTryOn) => {
    setBusy(true);
    const lines = chosen.flatMap((s) =>
      s ? [{ sku_code: s.sku_code, quantity: qty, ...(lenses ? { lenses } : {}) }] : [],
    );
    const done = await add(lines, document.querySelector(flyFrom), reorder ?? undefined, tried);
    if (done) toast((tried && !lenses && addedNoTint(product, variant.variant_code, d.tryOn.addedNoTint)) || added);
    setBusy(false);
  };
  // "Add to cart" in a try-on opened from here: what's chosen on this page goes in, or what's missing is asked for.
  usePageProduct({
    code: variant.variant_code,
    add: async () => (ready ? addToBag(true) : onChoose(true)),
  });

  return (
    <>
      <div className="opt opt--row">
        <span className="opt__label">{quantityLabel}</span>
        <div className="stepper">
          <button
            type="button"
            aria-label={d.pdp.decrease}
            disabled={qty <= 1}
            onClick={() => setQty((q) => Math.max(1, q - 1))}
          >
            <Icon name="minus" size={14} />
          </button>
          <output aria-live="polite">{qty}</output>
          <button
            type="button"
            aria-label={d.pdp.increase}
            disabled={qty >= 10}
            onClick={() => setQty((q) => Math.min(10, q + 1))}
          >
            <Icon name="plus" size={14} />
          </button>
        </div>
      </div>

      {/* A reorder reminder is a message: offered only once one can be sent (round 4). */}
      {channels.length > 0 && product.category.can_reorder && (
        <div className="opt">
          <div className="opt__head">
            <span className="opt__label">{d.pdp.purchase}</span>
          </div>
          <div className="seg" role="group" aria-label={d.pdp.purchase}>
            <button type="button" aria-pressed={!reorder} onClick={() => setReorder(null)}>
              {d.bag.oneTime}
            </button>
            <button type="button" aria-pressed={Boolean(reorder)} onClick={() => setReorder(reorder ?? reorderDays[0])}>
              {d.pdp.subscribe}
            </button>
          </div>
          {reorder && (
            <div className="field">
              <label htmlFor="reorder-every" className="sr-only">
                {d.bag.reorderLabel}
              </label>
              <span className="select">
                <select
                  id="reorder-every"
                  value={reorder}
                  onChange={(e) => setReorder(Number(e.target.value) as Reorder)}
                >
                  {reorderDays.map((n) => (
                    <option key={n} value={n}>
                      {t(d.bag.reorderEvery, { n })}
                    </option>
                  ))}
                </select>
              </span>
              <p className="note">{me ? d.pdp.subscribeNote : d.pdp.subscribeSignIn}</p>
            </div>
          )}
        </div>
      )}

      <div className="pdp__buy" ref={buyRef}>
        <button type="button" className="btn" disabled={!ready || busy} aria-busy={busy} onClick={() => addToBag()}>
          {ready ? t(d.pdp.addToBag, { price: money(total, lang) }) : choose}
        </button>
        <button
          type="button"
          className="iconbtn iconbtn--box is-wish"
          aria-pressed={isWished}
          aria-label={isWished ? d.pdp.removeWish : d.pdp.saveWish}
          onClick={() => toggleWish(variant.variant_code)}
        >
          <Icon name="heart" size={20} />
        </button>
        <button
          type="button"
          className="iconbtn iconbtn--box"
          aria-pressed={comparing}
          aria-label={comparing ? d.pdp.removeCompare : d.pdp.addCompare}
          onClick={() =>
            toggleCompare({
              slug: product.product_slug,
              hex: variant.color_hex,
              kind: product.product_kind,
              image,
            })
          }
        >
          <Icon name="compare" size={20} />
        </button>
      </div>
      <ul className="assure">
        {assure.map((line) => (
          <li key={line.text}>
            <Icon name={line.icon} />{" "}
            {line.href ? (
              <a className="link" href={line.href} target="_blank" rel="noopener noreferrer">
                {line.text}
              </a>
            ) : (
              line.text
            )}
          </li>
        ))}
      </ul>
      {details}
      {/* Phones: once the main button has scrolled away, price and the same action stay in reach. */}
      <div className="buybar" hidden={!buyGone}>
        <b className="price">{money(total || unit, lang)}</b>
        <button
          type="button"
          className="btn"
          disabled={busy}
          aria-busy={busy}
          onClick={() => {
            if (ready) return void addToBag();
            onChoose();
          }}
        >
          {ready ? d.pdp.addShort : choose}
        </button>
      </div>
    </>
  );
}
