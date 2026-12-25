"use client";

import Image from "next/image";
import { useEffect, useRef, useState, type ReactNode } from "react";

import type { Dictionary } from "@/app/[lang]/dictionaries";
import { useCommerce, type Reorder } from "@/components/commerce";
import { useShop } from "@/components/providers";
import { sayNoTint, usePageProduct } from "@/components/TryOn";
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
 *  buy bar. `chosen` is what the pickers above settled on (two boxes for two eyes); undefined: still to choose. The
 *  button is never dead: until everything is chosen it says what's missing and goes there. */
export function BuyPanel({
  lang,
  d,
  product,
  variant,
  assure,
  details,
  chosen,
  quantityLabel,
  quantityNote,
  choose,
  onChoose,
  onTried,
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
  quantityNote?: string; // what's in one: "10 lenses"
  choose: string; // the button until everything is chosen: "Choose your power"
  onChoose?: () => void; // takes the shopper to what's left to choose; none: it's sold out and there's no other
  onTried: () => void; // the try-on's "Add to cart" with something left to choose: says what, and goes there
  added: string; // read out: the tick and the bag show it
  flyFrom: string; // selector of the picture that flies to the bag
  image?: string; // for the compare tray (lenses are drawn there) and the phone buy bar
  fromTryOn?: boolean;
  lenses?: components["schemas"]["LensesInputRequest"] | null; // a frame made up with prescription lenses
  lensPrice?: number; // theirs, per pair
}) {
  const { wished, toggleWish, compare, toggleCompare, toast } = useShop();
  const { add, me, reorderDays, channels, bagOpen } = useCommerce();
  const [qty, setQty] = useState(1);
  const [busy, setBusy] = useState(false);
  const [reorder, setReorder] = useState<Reorder | null>(null);
  const buyRef = useRef<HTMLDivElement>(null);
  const [done, setDone] = useState(false); // it's in the bag: a tick for a moment
  const [buyGone, setBuyGone] = useState(false); // the main button isn't on the screen (phones)
  useEffect(() => {
    // A scroll check, not an IntersectionObserver: a jump (End key, restored scroll) passes the button between
    // frames, and the observer never reports it.
    const update = () => {
      const box = buyRef.current?.getBoundingClientRect();
      if (!box) return; // she's leaving the page
      const foot = innerHeight - (document.getElementById("tray")?.offsetHeight ?? 0); // under the compare tray it's gone too
      setBuyGone(matchMedia("(max-width: 760px)").matches && (box.bottom < 0 || box.top > foot));
    };
    update();
    addEventListener("scroll", update, { passive: true });
    addEventListener("resize", update);
    return () => {
      removeEventListener("scroll", update);
      removeEventListener("resize", update);
    };
  }, [compare.length]);
  useEffect(() => {
    if (!buyGone) return;
    document.body.classList.add("has-buybar"); // what else sits at the foot of the screen makes room (globals.css)
    return () => document.body.classList.remove("has-buybar");
  }, [buyGone]);
  useEffect(() => {
    if (!done || bagOpen) return; // still there when the bag closes
    const timer = setTimeout(() => setDone(false), 2000);
    return () => clearTimeout(timer);
  }, [done, bagOpen]);
  // No more than there are: of two boxes for two eyes, the scarcer power decides.
  const most = Math.min(10, ...chosen.map((s) => s?.quantity_available || 10));
  const boxes = Math.min(qty, most);
  const ready = chosen.every((s) => s && s.quantity_available > 0);
  const unit = Number(chosen[0]?.price_amount ?? product.price_from ?? 0) + lensPrice;
  const total = unit * boxes * chosen.length;
  const gone = !ready && !onChoose;
  const pic =
    image ??
    product.media.find((m) => m.media_role === "eye_closeup" && m.variant_code === variant.variant_code)?.media_url;
  const isWished = wished(variant.variant_code);
  const comparing = compare.some((c) => c.slug === product.product_slug);

  const addToBag = async (tried = fromTryOn) => {
    setBusy(true);
    const lines = chosen.flatMap((s) =>
      s ? [{ sku_code: s.sku_code, quantity: boxes, ...(lenses ? { lenses } : {}) }] : [],
    );
    // Then one thing after another (globals.css): the tick, her shade on its way to the bag, the bag.
    if (await add(lines, document.querySelector(flyFrom), reorder ?? undefined, tried)) {
      setDone(true);
      if (tried && !lenses) sayNoTint(product, variant.variant_code, d.tryOn.addedNoTint, toast);
    }
    setBusy(false);
  };
  // "Add to cart" in a try-on opened from here: what's chosen on this page goes in, or what's missing is asked for.
  usePageProduct({
    code: variant.variant_code,
    add: async () => {
      if (ready) return addToBag(true);
      if (variant.skus.some((s) => s.quantity_available > 0)) return onTried();
      toast(`${product.product_name} · ${d.pdp.outOfStock}`, "error");
    },
  });
  const answer = done && ready;
  /** The same button here and in the phone bar. */
  const buy = (words: string) => (
    <button
      type="button"
      className="btn buy"
      data-state={busy ? "busy" : answer ? "done" : undefined}
      aria-busy={busy}
      disabled={gone}
      onClick={() => {
        if (busy) return;
        if (ready) void addToBag();
        else onChoose?.();
      }}
    >
      {answer && !busy ? (
        <>
          <Icon name="check" size={20} /> {d.pdp.added}
        </>
      ) : ready ? (
        words
      ) : (
        choose
      )}
    </button>
  );

  return (
    <>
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

      <div className="buyrow">
        {!gone && (
          <div className="opt opt--row">
            <span>
              <span className="opt__label">{quantityLabel}</span>{" "}
              {quantityNote && <span className="note">{quantityNote}</span>}
            </span>
            <div className="stepper">
              <button type="button" aria-label={d.pdp.decrease} disabled={boxes <= 1} onClick={() => setQty(boxes - 1)}>
                <Icon name="minus" size={14} />
              </button>
              <output aria-live="polite">{boxes}</output>
              <button
                type="button"
                aria-label={d.pdp.increase}
                disabled={boxes >= most}
                onClick={() => setQty(boxes + 1)}
              >
                <Icon name="plus" size={14} />
              </button>
            </div>
          </div>
        )}
        <div className="pdp__buy" ref={buyRef}>
          {buy(t(d.pdp.addToBag, { price: money(total, lang) }))}
          <p className="sr-only" role="status">
            {answer && added}
          </p>
        </div>
      </div>
      <div className="pdp__more">
        <button
          type="button"
          className="textbtn is-wish"
          aria-pressed={isWished}
          onClick={() => toggleWish(variant.variant_code)}
        >
          <Icon name="heart" /> {isWished ? d.pdp.removeWish : d.pdp.saveWish}
        </button>
        <button
          type="button"
          className="textbtn"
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
          <Icon name={comparing ? "check" : "compare"} /> {comparing ? d.card.comparing : d.card.compare}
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
      {/* Phones: while the main button is off the screen, the price and the same action stay in reach. */}
      <div className="buybar" hidden={!buyGone}>
        {pic && (
          <Image
            className={`buybar__pic${image ? " is-whole" : ""}`}
            src={pic}
            alt=""
            width={96}
            height={96}
            sizes="48px"
          />
        )}
        <span className="buybar__txt">
          <b className="price">{money(total || unit, lang)}</b>
          {product.variants.length > 1 && <small>{variant.variant_name}</small>}
        </span>
        {buy(d.pdp.addShort)}
      </div>
    </>
  );
}
