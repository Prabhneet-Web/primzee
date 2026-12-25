"use client";

import { useRouter } from "next/navigation";
import Script from "next/script";
import { useEffect, useRef, type ReactNode } from "react";

import type { Dictionary } from "@/app/[lang]/dictionaries";
import { useShop } from "@/components/providers";
import type { Locale, ProductCard, ProductDetail } from "@/lib/api";
import { attr } from "@/lib/attributes";
import { client as api, inTime, messageOf } from "@/lib/client";
import { t } from "@/lib/format";

import { itemToAdd, useCommerce } from "./commerce";
import { count } from "./Track";
import { Icon } from "./ui";

const VTO_URL = process.env.NEXT_PUBLIC_VTO_URL ?? "https://vto.imailcode.workers.dev"; // the address the CSP allows

declare global {
  interface Window {
    VTO?: { open(sku: string): void; close(): void | Promise<void> }; // resolves once its Back entry is gone
    tryOnTap?: HTMLElement; // Try on tapped before its link worked (PRE_PAINT in the layout)
  }
}

/** The product page on show: the version chosen there, and what adding it from the try-on does. */
type PageProduct = { code: string; add: () => Promise<unknown> };
let onPage: PageProduct | null = null;

/** Each product page says what it shows, so the camera in the header opens on that and the try-on's "Add to cart" takes
 *  what is already chosen there (a size, a power). An effect: Next keeps earlier product pages mounted, hidden. */
export function usePageProduct(page: PageProduct) {
  useEffect(() => {
    onPage = page;
    return () => {
      if (onPage === page) onPage = null;
    };
  });
}

let adding = ""; // the version on its way to the bag: a second tap doesn't add it twice
let closedAt = -Infinity; // when "Add to cart" last took the try-on away
let tinted = ""; // the version last added with the try-on's tinted lenses on

/** Said when a frame is added, if so: the try-on shows optical frames with tinted lenses too; the shop sells them as they
 *  come. Over the open bag: opening it clears the message before. */
export function sayNoTint(product: ProductCard | ProductDetail, sku: string, text: string, toast: (s: string) => void) {
  if (sku !== tinted || attr(product.attributes, "glasses_type")?.value !== "optical") return;
  setTimeout(() => toast(t(text, { name: product.product_name })), 500);
}

/**
 * Loads the virtual try-on (our VTO app). Its SDK shows each [data-vto-sku] button only when the try-on has that
 * shade, and opens it full screen. The try-on's "Add to cart" sends the version tried on. With nothing left to choose
 * (a frame in one size) it goes straight in the bag; otherwise its page opens at the choice: a lens's power, a lash's
 * length, a frame's size.
 */
export function TryOn({
  lang,
  clientCode,
  d,
}: {
  lang: Locale;
  clientCode: string;
  d: Pick<Dictionary, "tryOn" | "bag" | "pdp">;
}) {
  const router = useRouter();
  const { toast, wait } = useShop();
  const { add } = useCommerce();
  useEffect(() => {
    const addToBag = async (sku: string) => {
      wait();
      if (onPage?.code === sku) return onPage.add();
      const { data, error } = await api.GET("/api/v1/store/products", {
        params: { query: { variant: sku } },
        signal: inTime(),
      });
      const product = data?.results[0];
      if (!product) return toast(messageOf(error, d.tryOn.unavailable), "error");
      wait(); // again: 20 s for each step
      const lenses = product.product_kind === "lenses"; // the power is always the shopper's to choose
      const { skus, item, error: lost } = lenses ? { skus: [] } : await itemToAdd(product.product_slug, sku);
      if (!skus) return toast(messageOf(lost, d.bag.failed), "error");
      if (lenses || (!item && skus.some((s) => s.quantity_available > 0))) {
        const page = `/${lang}/p/${product.product_slug}?shade=${encodeURIComponent(sku)}&pick=${lenses ? "power" : "item"}`;
        // Says why there. Already at that address, with another version chosen since: from the start.
        return router.push(location.href.endsWith(page) ? `${page}&again` : page);
      }
      if (!item) return toast(`${product.product_name} · ${d.pdp.outOfStock}`, "error");
      wait();
      if (!(await add([{ sku_code: item, quantity: 1 }], null, undefined, true))) return;
      toast(t(d.bag.addedItem, { name: product.product_name })); // on the bag page: anywhere else the bag opens over it
      sayNoTint(product, sku, d.tryOn.addedNoTint, toast);
    };
    const onAdd = async (event: Event) => {
      const { sku, lens } = (event as CustomEvent<{ sku?: unknown; lens?: unknown }>).detail ?? {};
      closedAt = performance.now();
      await window.VTO?.close(); // first, or the try-on's history step could land on top of the product page
      if (typeof sku !== "string" || adding === sku) return;
      adding = sku;
      tinted = lens && lens !== "clear" ? sku : "";
      await new Promise((r) => setTimeout(r, 50)); // that step puts the page's scroll back: only then to the choice
      await addToBag(sku)
        .catch(() => toast(d.bag.failed, "error")) // the answer stopped half way
        .finally(() => (adding = ""));
    };
    // The try-on goes on the first tap of a double tap, and the second one falls on the page behind: on another frame's
    // quick add, or a link. Judged by the tap's own time: on a busy phone it can arrive late (3 s at most here: should a
    // browser's two clocks disagree, the shop's buttons must not stay dead).
    const onTap = (event: Event) => {
      if (event.timeStamp > closedAt + 600 || performance.now() > closedAt + 3000) return;
      event.preventDefault();
      event.stopImmediatePropagation();
    };
    const onReady = () => count("tryon_open"); // it opened on a device that can run it (not just a click)
    addEventListener("vto:addtocart", onAdd);
    addEventListener("vto:ready", onReady);
    // mousedown takes the focus, or opens a list; a finger's mouseover picks a card's shade (in Safari a mouse does it
    // by leaving what it was over: React reads both as entering the shade).
    const taps = ["mouseout", "mouseover", "mousedown", "click"];
    taps.forEach((type) => addEventListener(type, onTap, true));
    return () => {
      removeEventListener("vto:addtocart", onAdd);
      removeEventListener("vto:ready", onReady);
      taps.forEach((type) => removeEventListener(type, onTap, true));
    };
  }, [lang, router, toast, wait, add, d]);
  return (
    <Script
      id="vto-sdk"
      src={`${VTO_URL}/v1/sdk.js`}
      data-client={clientCode}
      strategy="lazyOnload"
      onLoad={() => setTimeout(() => (settled = true), 5000)} // its list of products is in by then, or isn't coming
      onError={() => (settled = true)}
    />
  );
}

let settled = false; // the try-on is here or can't come: nothing left to wait for
let tapped = false; // a tap on Try on is waiting for it

/** Whether the try-on has this product: its SDK has shown a button for it. */
const has = (sku?: string) =>
  Boolean(sku && window.VTO && document.querySelector(`[data-vto-sku="${CSS.escape(sku)}"]:not([hidden])`));

/** Hidden until the try-on confirms it has this shade. Keyed by shade so the SDK re-checks when it changes. */
export function TryOnButton({
  sku,
  label,
  className = "btn btn--ghost",
  ariaLabel,
}: {
  sku: string;
  label: string;
  className?: string;
  ariaLabel?: string; // when the visible label alone is ambiguous (one per product card)
}) {
  return (
    <button key={sku} type="button" className={className} data-vto-sku={sku} aria-label={ariaLabel} hidden>
      <Icon name="camera" size={18} /> {label}
    </button>
  );
}

/**
 * Always visible (the header, the home band): opens the try-on on the product in view (on its page), or on this shade;
 * without a try-on it goes to `href` (the shade's page with its preview). A tap before the try-on is here waits for it.
 * A hidden probe asks the SDK (keyed as above: the home opening's shade changes); the link itself carries no
 * data-vto-sku, so a try-on that can't load never opens a blank overlay.
 */
export function TryOnLink({
  sku,
  href,
  className,
  children,
}: {
  sku: string;
  href: string;
  className: string;
  children: ReactNode;
}) {
  const { toast, wait } = useShop();
  const link = useRef<HTMLAnchorElement>(null);
  useEffect(() => {
    // Only now does this link work: React takes over a page part by part, the header before the home band.
    link.current!.dataset.tryOn = "live"; // PRE_PAINT lets its taps through
    if (window.tryOnTap !== link.current) return;
    window.tryOnTap = undefined;
    link.current!.click();
  }, []);
  const find = () => [onPage?.code, sku].find(has);
  const openOnceHere = async () => {
    if (tapped) return;
    tapped = true;
    wait();
    const from = location.href;
    let found: string | undefined;
    for (let i = 0; !found && !settled && i < 100 && location.href === from; i++) {
      await new Promise((r) => setTimeout(r, 100)); // 10 s at most
      found = find();
    }
    tapped = false;
    toast("");
    if (location.href !== from) return; // gone elsewhere since
    if (found) window.VTO?.open(found);
    else location.assign(href);
  };
  return (
    <>
      <a
        ref={link}
        className={className}
        href={href}
        data-try-on=""
        onClick={(e) => {
          const found = find();
          if (!found && settled) return;
          e.preventDefault();
          if (found) window.VTO?.open(found);
          else void openOnceHere();
        }}
      >
        <Icon name="camera" size={18} />
        {children}
      </a>
      <button key={sku} type="button" className="vto-probe" data-vto-sku={sku} hidden tabIndex={-1} aria-hidden />
    </>
  );
}
