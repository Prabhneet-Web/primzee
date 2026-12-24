"use client";

import Link from "next/link";
import { createContext, Suspense, use, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";

import type { Dictionary } from "@/app/[lang]/dictionaries";
import type { Locale } from "@/lib/api";
import type { components } from "@/lib/api-schema";
import { cartToken, client, hasSession, inTime, messageOf, type ApiError, type Cart, type Me } from "@/lib/client";
import { itemLabel, money, power, t } from "@/lib/format";

import { ItemPic } from "./illustrations";
import { useShop } from "./providers";
import { Icon, Rich } from "./ui";

export type SignInOptions = { google: boolean; apple: boolean; whatsapp: boolean };
type Line = { sku_code: string; quantity: number; lenses?: components["schemas"]["LensesInputRequest"] };
type WalletSummary = components["schemas"]["Wallet"];
export type Reorder = number; // subscribe & reorder: remind every N days

type Commerce = {
  me: Me | null | undefined; // undefined while loading
  refreshMe: () => Promise<Me | null>;
  wallet: WalletSummary | null; // signed in and the wallet is on; null otherwise
  reloadWallet: () => Promise<void>;
  signOut: (everywhere?: boolean) => Promise<void>;
  bag: Cart | null;
  reloadBag: () => Promise<void>;
  bagOpen: boolean;
  openBag: () => void;
  add: (lines: Line[], from?: Element | null, reorderEveryDays?: Reorder, fromTryOn?: boolean) => Promise<boolean>;
  // `key` is the line's line_key: its SKU code, or for glasses with prescription lenses "SKU~line".
  update: (key: string, quantity: number, replaceWith?: string, reorder?: Reorder | null) => Promise<void>;
  /** The stepper: the number shows at once; see `setQuantity` in the provider. */
  setQuantity: (key: string, quantity: number) => void;
  wanted: Record<string, number>;
  remove: (key: string) => Promise<void>;
  setCoupon: (code: string | null) => Promise<string>;
  signIn: SignInOptions;
  /** How shoppers get messages now ("email", "whatsapp"); empty: none yet, so nothing promises a message. */
  channels: string[];
  // Choices staff set in PRIMZEE Admin › Settings › Lists (days).
  reorderDays: number[];
  reminderDays: number[];
};

const CommerceContext = createContext<Commerce | null>(null);

export function useCommerce(): Commerce {
  const value = use(CommerceContext);
  if (!value) throw new Error("useCommerce outside <CommerceProvider>");
  return value;
}

/** Shrinks a copy of the product visual into the bag icon (the mockup's flyToBag). */
function flyToBag(from: Element | null | undefined) {
  const bag = document.getElementById("bag-btn");
  if (!from || !bag || matchMedia("(prefers-reduced-motion: reduce)").matches || !Element.prototype.animate) return;
  const a = from.getBoundingClientRect(),
    b = bag.getBoundingClientRect();
  const ghost = from.cloneNode(true) as HTMLElement;
  ghost.removeAttribute("id");
  ghost.className = "fly";
  ghost.style.cssText = `left:${a.left}px;top:${a.top}px;width:${a.width}px;height:${a.height}px`;
  document.body.append(ghost);
  const dx = b.left + b.width / 2 - a.left - a.width / 2,
    dy = b.top + b.height / 2 - a.top - a.height / 2;
  ghost.animate(
    [
      { transform: "translate(0,0) scale(1)", opacity: 1 },
      { transform: `translate(${dx * 0.35}px,${dy * 0.35 - 140}px) scale(.5) rotate(-6deg)`, opacity: 1, offset: 0.45 },
      { transform: `translate(${dx}px,${dy}px) scale(.05) rotate(-14deg)`, opacity: 0.3 },
    ],
    { duration: 900, easing: "cubic-bezier(.55,0,.25,1)" },
  ).onfinish = () => ghost.remove();
}

export function CommerceProvider({
  lang,
  d,
  signIn,
  channels,
  reorderDays,
  reminderDays,
  children,
}: {
  lang: Locale;
  d: Dictionary["bag"];
  signIn: SignInOptions;
  channels: string[];
  reorderDays: number[];
  reminderDays: number[];
  children: ReactNode;
}) {
  const { toast, wishList, replaceWish } = useShop();
  const [me, setMe] = useState<Me | null | undefined>(undefined);
  const [wallet, setWallet] = useState<WalletSummary | null>(null);
  const [bag, setBag] = useState<Cart | null>(null);
  const bagNow = useRef(bag); // the newest one, for an add() made before it changed (Undo)
  useEffect(() => {
    bagNow.current = bag;
  }, [bag]);
  const [bagOpen, setBagOpen] = useState(false);
  const synced = useRef<string[] | null>(null);

  const reloadBag = useCallback(async () => {
    const { data } = await client.GET("/api/v1/store/cart");
    setBag(data ?? null);
  }, []);

  const reloadWallet = useCallback(async () => {
    const { data } = await client.GET("/api/v1/store/me/wallet");
    setWallet(data?.enabled ? data : null);
  }, []);

  // Signed in: what's in the wallet, for the header, the bag and checkout. Signed out: nothing is asked.
  useEffect(() => {
    if (!me) return;
    let alive = true;
    void client.GET("/api/v1/store/me/wallet").then(({ data }) => alive && setWallet(data?.enabled ? data : null));
    return () => {
      alive = false;
    };
  }, [me]);

  const refreshMe = useCallback(async () => {
    const { data } = await client.GET("/api/v1/store/me");
    setMe(data ?? null);
    return data ?? null;
  }, []);

  useEffect(() => {
    let alive = true;
    const me = hasSession() ? client.GET("/api/v1/store/me").then(({ data }) => data ?? null) : Promise.resolve(null);
    void me.then((data) => alive && setMe(data));
    if (cartToken.get()) void client.GET("/api/v1/store/cart").then(({ data }) => alive && setBag(data ?? null));
    return () => {
      alive = false;
    };
  }, []);

  // Signed in: merge the guest's saved shades once, then keep server and browser in step.
  useEffect(() => {
    if (!me) {
      synced.current = null;
      return;
    }
    if (synced.current === null) {
      synced.current = wishList;
      void client.POST("/api/v1/store/wishlist", { body: { variant_codes: wishList } }).then(({ data }) => {
        if (data) {
          synced.current = data.variant_codes;
          replaceWish(data.variant_codes);
        }
      });
      void reloadBag(); // the API merges the guest bag into the account's bag
      return;
    }
    const before = synced.current;
    const added = wishList.filter((c) => !before.includes(c)),
      removed = before.filter((c) => !wishList.includes(c));
    synced.current = wishList;
    if (added.length) void client.POST("/api/v1/store/wishlist", { body: { variant_codes: added } });
    removed.forEach(
      (code) =>
        void client.DELETE("/api/v1/store/wishlist/{variant_code}", { params: { path: { variant_code: code } } }),
    );
  }, [me, wishList, replaceWish, reloadBag]);

  const signOut = useCallback(
    async (everywhere = false) => {
      await client.POST(everywhere ? "/api/v1/auth/logout-all" : "/api/v1/auth/logout");
      cartToken.set(null);
      setMe(null);
      setBag(null);
      replaceWish([]);
    },
    [replaceWish],
  );

  const add = useCallback(
    async (lines: Line[], from?: Element | null, reorderEveryDays?: Reorder, fromTryOn = false) => {
      const boxes = (b: Cart) =>
        b.lines.reduce((n, l) => n + (lines.some((x) => x.sku_code === l.sku_code) ? l.quantity : 0), 0);
      const had = bagNow.current && boxes(bagNow.current);
      const { data, error } = await client
        .POST("/api/v1/store/cart/items", {
          body: {
            items: lines,
            ...(reorderEveryDays ? { reorder_every_days: reorderEveryDays } : {}),
            from_tryon: fromTryOn,
          },
          signal: inTime(),
        })
        .catch(() => ({ data: undefined, error: undefined })); // the answer stopped half way
      let now = data;
      if (!now && (!error || (error as ApiError).error?.code === "network")) {
        // No answer isn't "not added": look in the bag first, or trying again puts it in twice.
        const { data: held } = await client
          .GET("/api/v1/store/cart", { signal: inTime(5_000) })
          .catch(() => ({ data: undefined }));
        if (held) setBag(held);
        if (held && had !== null && boxes(held) > had) now = held; // these boxes: another tab may have added others
      }
      if (!now) {
        toast(messageOf(error, d.failed));
        return false;
      }
      flyToBag(from);
      setBag(now);
      setBagOpen(true);
      return true;
    },
    [toast, d.failed],
  );

  const update = useCallback(
    async (sku: string, quantity: number, replaceWith?: string, reorder?: Reorder | null) => {
      const { data, error } = await client.PATCH("/api/v1/store/cart/items/{sku_code}", {
        params: { path: { sku_code: sku } },
        body: {
          quantity,
          ...(replaceWith ? { replace_with: replaceWith } : {}),
          ...(reorder !== undefined ? { reorder_every_days: reorder } : {}),
        },
      });
      if (data) setBag(data);
      else toast(messageOf(error, d.failed));
    },
    [toast, d.failed],
  );

  // Quick clicks on + add up, as in the app: the number shows at once (`wanted`), and each line sends its changes
  // one at a time, always the newest (clicks while one is on its way become one more request). Before, two quick
  // clicks both sent "one more than now" and the second was lost.
  const [wanted, setWanted] = useState<Record<string, number>>({});
  const wantedNow = useRef<Record<string, number>>({});
  const sending = useRef(new Set<string>());
  const setQuantity = useCallback(
    (sku: string, quantity: number) => {
      const done = (n: number) => {
        if (wantedNow.current[sku] !== n) return;
        const rest = { ...wantedNow.current };
        delete rest[sku];
        wantedNow.current = rest;
        setWanted(rest);
      };
      wantedNow.current = { ...wantedNow.current, [sku]: quantity };
      setWanted(wantedNow.current);
      if (sending.current.has(sku)) return;
      sending.current.add(sku);
      void (async () => {
        for (let n = wantedNow.current[sku]; n !== undefined; n = wantedNow.current[sku]) {
          const { data, error } = await client.PATCH("/api/v1/store/cart/items/{sku_code}", {
            params: { path: { sku_code: sku } },
            body: { quantity: n },
          });
          if (data) {
            setBag(data);
            done(n);
          } else {
            toast(messageOf(error, d.failed)); // refused (the last boxes just sold…): the bag as the API holds it
            done(wantedNow.current[sku]);
          }
        }
        sending.current.delete(sku);
      })();
    },
    [toast, d.failed],
  );

  // Removed at once, with Undo on the toast (it puts the same boxes back), as in the app.
  const remove = useCallback(
    async (key: string) => {
      const line = bag?.lines.find((l) => l.line_key === key);
      const { data } = await client.DELETE("/api/v1/store/cart/items/{sku_code}", {
        params: { path: { sku_code: key } },
      });
      if (!data) return;
      setBag(data);
      const lenses = line?.lenses;
      if (line)
        toast(t(d.removed, { name: line.product_name }), {
          label: d.undo,
          run: () =>
            void add(
              [
                {
                  sku_code: line.sku_code,
                  quantity: line.quantity,
                  ...(lenses?.prescription_id
                    ? {
                        lenses: {
                          use: lenses.use as components["schemas"]["LensUseEnum"],
                          package_id: lenses.package_id,
                          extra_ids: lenses.extra_ids,
                          prescription_id: lenses.prescription_id,
                        },
                      }
                    : {}),
                },
              ],
              null,
              line.reorder_every_days ?? undefined,
            ),
        });
    },
    [bag, add, toast, d.removed, d.undo],
  );

  const setCoupon = useCallback(
    async (code: string | null) => {
      const { data, error } = code
        ? await client.POST("/api/v1/store/cart/coupon", { body: { coupon_code: code } })
        : await client.DELETE("/api/v1/store/cart/coupon");
      if (data) {
        setBag(data);
        return data.coupon_error;
      }
      return messageOf(error, d.failed);
    },
    [d.failed],
  );

  const value = useMemo<Commerce>(
    () => ({
      me,
      refreshMe,
      wallet: me ? wallet : null, // signed out: none, without a request
      reloadWallet,
      signOut,
      bag,
      reloadBag,
      bagOpen,
      openBag: () => setBagOpen(true),
      add,
      update,
      setQuantity,
      wanted,
      remove,
      setCoupon,
      signIn,
      channels,
      reorderDays,
      reminderDays,
    }),
    [
      me,
      refreshMe,
      wallet,
      reloadWallet,
      signOut,
      bag,
      reloadBag,
      bagOpen,
      add,
      update,
      setQuantity,
      wanted,
      remove,
      setCoupon,
      signIn,
      channels,
      reorderDays,
      reminderDays,
    ],
  );

  return (
    <CommerceContext value={value}>
      {children}
      <BagDrawer
        lang={lang}
        d={d}
        bag={bag}
        open={bagOpen}
        onClose={() => setBagOpen(false)}
        update={update}
        remove={remove}
      />
    </CommerceContext>
  );
}

/** The bag's way to checkout. It waits while a line can't be bought (sold out, or its category switched off): the line
 *  says to remove it, and the order would be refused at the very last step. */
export function ToCheckout({
  lang,
  d,
  lines,
  onClick,
}: {
  lang: Locale;
  d: Dictionary["bag"];
  lines: CartLine[];
  onClick?: () => void;
}) {
  const label = (
    <>
      <Icon name="lock" size={16} /> {d.checkout}
    </>
  );
  return lines.some((l) => l.quantity_available === 0) ? (
    <button type="button" className="btn btn--block" disabled>
      {label}
    </button>
  ) : (
    <Link className="btn btn--block" href={`/${lang}/checkout`} onClick={onClick}>
      {label}
    </Link>
  );
}

/** Signed in with credit: checkout uses the wallet by itself, so say so before they get there. */
export function WalletNote({ lang, d }: { lang: Locale; d: Dictionary["bag"] }) {
  const { wallet } = useCommerce();
  if (!wallet || !(Number(wallet.balance) > 0)) return null;
  const soon = Number(wallet.expiring_amount) > 0 && wallet.expiring_on;
  return (
    <p className="walletnote">
      <Icon name="wallet" size={18} />
      <span>
        {Number(wallet.balance) < Number(wallet.min_use)
          ? t(d.walletBelowMin, { amount: money(wallet.balance, lang), least: money(wallet.min_use, lang) })
          : t(d.walletApplied, { amount: money(wallet.balance, lang) })}
        {soon && (
          <b>
            {" "}
            {t(d.walletExpiring, {
              amount: money(wallet.expiring_amount, lang),
              date: new Date(wallet.expiring_on ?? "").toLocaleDateString(lang === "ar" ? "ar-QA-u-nu-latn" : "en-GB", {
                day: "numeric",
                month: "short",
              }),
            })}
          </b>
        )}
      </span>
    </p>
  );
}

type Detail = components["schemas"]["ProductDetail"];
type CartLine = Cart["lines"][number];

// ponytail: product SKUs cached per page load for the bag selects; the API re-checks stock on every swap.
const details = new Map<string, Promise<Detail | null>>();
function detailOf(slug: string) {
  let found = details.get(slug);
  if (!found) {
    found = client
      .GET("/api/v1/store/products/{product_slug}", { params: { path: { product_slug: slug } } })
      .then(({ data }) => data ?? null)
      .catch(() => (details.delete(slug), null));
    details.set(slug, found);
  }
  return found;
}

/** What one tap puts in the bag (a card's quick add, the try-on's "Add to cart"): the only item of this version, if it's
 *  in stock; of a lens on a card, the box with no power. No `item`: a choice to make, or nothing `inStock`. */
export async function itemToAdd(slug: string, variantCode: string, noPower = false) {
  const { data, error } = await client.GET("/api/v1/store/products/{product_slug}", {
    params: { path: { product_slug: slug } },
    signal: inTime(),
  });
  const skus = data?.variants.find((v) => v.variant_code === variantCode)?.skus ?? [];
  const only = noPower ? skus.find((s) => s.attributes.lens_power === "0") : skus.length === 1 ? skus[0] : undefined;
  return {
    item: only && only.quantity_available > 0 ? only.sku_code : undefined,
    inStock: skus.some((s) => s.quantity_available > 0),
    error,
  };
}

/** The mockup's line config: change shade or power in the bag (swaps the SKU, keeping power and pack size). */
function LineConfig({ line, d, update }: { line: CartLine; d: Dictionary["bag"]; update: Commerce["update"] }) {
  const product = use(detailOf(line.product_slug));
  const variant = product?.variants.find((v) => v.variant_code === line.variant_code);
  if (!product || !variant) return null;
  const pack = line.attributes.pack_quantity;
  const twin = (v: Detail["variants"][number] | undefined) =>
    v?.skus.find((s) => s.attributes.lens_power === line.attributes.lens_power && s.attributes.pack_quantity === pack);
  const swap = (sku?: string) => {
    if (sku && sku !== line.sku_code) void update(line.sku_code, line.quantity, sku);
  };
  const label = (p = "0") => (p === "0" ? d.noPower : power(p));
  return (
    <div className="cfg">
      <label className="select">
        <span className="lbl">{d.shade}</span>
        <select
          value={line.variant_code}
          onChange={(e) => swap(twin(product.variants.find((v) => v.variant_code === e.target.value))?.sku_code)}
        >
          {product.variants.map((v) => {
            const sku = twin(v);
            return (
              <option key={v.variant_code} value={v.variant_code} disabled={!sku?.quantity_available}>
                {v.variant_name}
              </option>
            );
          })}
        </select>
      </label>
      <label className="select">
        <span className="lbl">{d.power}</span>
        <select value={line.sku_code} onChange={(e) => swap(e.target.value)}>
          {variant.skus
            .filter((s) => s.attributes.pack_quantity === pack)
            .map((s) => (
              <option
                key={s.sku_code}
                value={s.sku_code}
                disabled={!s.quantity_available && s.sku_code !== line.sku_code}
              >
                {label(s.attributes.lens_power)}
              </option>
            ))}
        </select>
      </label>
    </div>
  );
}

export function LineItem({
  lang,
  d,
  line,
  update,
  remove,
  compact = false,
}: {
  lang: Locale;
  d: Dictionary["bag"];
  line: CartLine;
  compact?: boolean;
  update: Commerce["update"];
  remove: Commerce["remove"];
}) {
  const { reorderDays, setQuantity, wanted, channels } = useCommerce();
  const quantity = wanted[line.line_key] ?? line.quantity;
  const lenses = line.product_kind === "lenses";
  return (
    <div className={`line${compact ? " line--sm" : ""}`}>
      <Link
        className="line__img"
        href={`/${lang}/p/${line.product_slug}?shade=${line.variant_code}`}
        aria-label={line.product_name}
      >
        <ItemPic kind={line.product_kind} hex={line.color_hex} image={line.image_url} />
      </Link>
      <div>
        <div className="line__top">
          <h3 className="line__title">
            <span className="brandtag">{line.brand_name}</span>
            {line.product_name}
          </h3>
          <span className="price">{money(Number(line.unit_price) * line.quantity, lang)}</span>
        </div>
        <p className="line__meta">
          {line.attributes.pack_quantity
            ? `${t(d.lensesPerBox, { n: line.attributes.pack_quantity })} · `
            : lenses
              ? ""
              : `${line.variant_name} · ${itemLabel(line)} · `}
          {t(d.each, { price: money(line.unit_price, lang) })}
        </p>
        {line.lenses && (
          <p className="line__meta">
            {t(d.withLenses, {
              lenses: [line.lenses.package_name, line.lenses.lens_index, ...line.lenses.extras].join(" · "),
            })}
            {line.lenses.prescription_name &&
              ` · ${t(d.lensesFor, { name: `\u2068${line.lenses.prescription_name}\u2069` })}`}
          </p>
        )}
        {line.lenses?.problem && (
          <p className="field__err" role="status">
            {line.lenses.problem}
          </p>
        )}
        {line.quantity_available === 0 && (
          <p className="field__err" role="status">
            {d.unavailable}
          </p>
        )}
        {/* Glasses, lashes: another size or colour is picked on its page (the photo links there). */}
        {lenses && (
          <Suspense fallback={<div className="cfg" />}>
            <LineConfig line={line} d={d} update={update} />
          </Suspense>
        )}
        {((channels.length > 0 && line.can_reorder) || line.reorder_every_days) && (
          <label className="cfg__reorder">
            <span>{d.reorderLabel}</span>
            <span className="select">
              <select
                value={line.reorder_every_days ?? ""}
                onChange={(e) =>
                  update(
                    line.line_key,
                    line.quantity,
                    undefined,
                    e.target.value ? (Number(e.target.value) as Reorder) : null,
                  )
                }
              >
                <option value="">{d.oneTime}</option>
                {[...new Set([...reorderDays, ...(line.reorder_every_days ? [line.reorder_every_days] : [])])].map(
                  (n) => (
                    <option key={n} value={n}>
                      {t(d.reorderEvery, { n })}
                    </option>
                  ),
                )}
              </select>
            </span>
          </label>
        )}
        <div className="line__actions">
          <div className={`stepper${compact ? " stepper--sm" : ""}`}>
            <button
              type="button"
              aria-label={d.decrease}
              disabled={quantity <= 1}
              onClick={() => setQuantity(line.line_key, quantity - 1)}
            >
              <Icon name="minus" size={14} />
            </button>
            <output aria-live="polite">{quantity}</output>
            <button
              type="button"
              aria-label={d.increase}
              disabled={quantity >= Math.min(20, line.quantity_available)}
              onClick={() => setQuantity(line.line_key, quantity + 1)}
            >
              <Icon name="plus" size={14} />
            </button>
          </div>
          <button type="button" className="textbtn textbtn--danger" onClick={() => remove(line.line_key)}>
            <Icon name="close" size={16} /> {d.remove}
          </button>
        </div>
      </div>
    </div>
  );
}

function BagDrawer({
  lang,
  d,
  bag,
  open,
  onClose,
  update,
  remove,
}: {
  lang: Locale;
  d: Dictionary["bag"];
  bag: Cart | null;
  open: boolean;
  onClose: () => void;
  update: Commerce["update"];
  remove: Commerce["remove"];
}) {
  const closeButton = useRef<HTMLButtonElement>(null);
  const count = bag?.item_count ?? 0;

  useEffect(() => {
    document.body.classList.toggle("locked", open);
    if (!open) return;
    closeButton.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onClose();
        document.getElementById("bag-btn")?.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    addEventListener("popstate", onClose); // Back changes the page behind: the bag doesn't stay over it
    return () => {
      document.removeEventListener("keydown", onKey);
      removeEventListener("popstate", onClose);
    };
  }, [open, onClose]);

  return (
    <>
      <div className={`overlay${open ? " open" : ""}`} onClick={onClose} aria-hidden="true" />
      <aside
        className={`drawer${open ? " open" : ""}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby="drawer-title"
        inert={!open}
      >
        <div className="drawer__head">
          <h2 id="drawer-title">
            {d.title} <span className="muted">({count})</span>
          </h2>
          <button ref={closeButton} type="button" className="iconbtn" aria-label={d.close} onClick={onClose}>
            <Icon name="close" size={20} />
          </button>
        </div>
        <div className="drawer__body" data-lenis-prevent>
          {bag && bag.lines.length ? (
            bag.lines.map((line) => (
              <LineItem key={line.line_key} lang={lang} d={d} line={line} update={update} remove={remove} compact />
            ))
          ) : (
            <div className="drawer__empty">
              <p className="h-md">
                <Rich text={d.empty} />
              </p>
              <p className="muted">{d.emptyText}</p>
              <Link className="btn btn--ghost" href={`/${lang}/shop`} onClick={onClose}>
                {d.explore}
              </Link>
            </div>
          )}
        </div>
        {bag && bag.lines.length > 0 && (
          <div className="drawer__foot">
            <div className="sumrow">
              <span>{d.subtotal}</span>
              <span className="price">{money(bag.subtotal, lang)}</span>
            </div>
            <p className="note">{d.note}</p>
            <WalletNote lang={lang} d={d} />
            <ToCheckout lang={lang} d={d} lines={bag.lines} onClick={onClose} />
            <Link className="link" href={`/${lang}/bag`} onClick={onClose}>
              {d.viewFull}
            </Link>
          </div>
        )}
      </aside>
    </>
  );
}
