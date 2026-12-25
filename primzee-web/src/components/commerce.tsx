"use client";

import Link from "next/link";
import {
  createContext,
  Suspense,
  use,
  useCallback,
  useEffect,
  useEffectEvent,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { flushSync } from "react-dom";

import type { Dictionary } from "@/app/[lang]/dictionaries";
import type { Locale } from "@/lib/api";
import type { components } from "@/lib/api-schema";
import { cartToken, client, hasSession, inTime, messageOf, type ApiError, type Cart, type Me } from "@/lib/client";
import { itemLabel, money, power, t } from "@/lib/format";

import { ItemPic } from "./illustrations";
import { still } from "./open";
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
  /** The shop didn't answer when asked for them (no connection): `me` and `bag` are then not known, not "none". */
  lost: { me: boolean; bag: boolean };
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

/** What was picked, as a small circle (its shade's iris, the frame, the lash), goes from `from` to the bag, which gives
 *  a little. A header that's scrolled away comes back for it. */
function flyToBag(from: Element | null | undefined, landed = () => {}) {
  const bag = document.getElementById("bag-btn");
  const pic = from?.closest(".card,.pdp")?.querySelector(".swatch[aria-pressed=true] i,.is-pack");
  if (!from || !bag || !pic || still()) return landed();
  const header = bag.closest(".header")!;
  const away = new DOMMatrix(getComputedStyle(header).transform).m42;
  if (away)
    header.animate(
      [0.12, 0.7].map((offset) => ({ offset, transform: "none" })),
      2200,
    );
  const a = from.getBoundingClientRect(),
    b = bag.getBoundingClientRect();
  const fly = document.createElement("span"), // across, and the circle in it up or down: together they make an arc
    disc = document.createElement("span");
  fly.className = "fly";
  disc.append(pic.cloneNode(true));
  fly.append(disc);
  document.body.append(fly);
  const middle = (r: DOMRect) => [r.left + r.width / 2 - 20, r.top + r.height / 2 - 20];
  const [ax, ay] = middle(a),
    [bx, by] = middle(b);
  const time = { duration: 580, fill: "forwards" } as const;
  fly.animate(
    { transform: [`translateX(${ax}px)`, `translateX(${bx}px)`] },
    { ...time, easing: "cubic-bezier(.5,0,.6,1)" },
  );
  disc.animate(
    [
      { transform: `translateY(${ay}px) scale(.3)`, easing: "ease-out" },
      { transform: `translateY(${ay - 24}px) scale(1)`, easing: "cubic-bezier(.5,0,.7,.9)", offset: 0.26 },
      { transform: `translateY(${by - away}px) scale(.4)` },
    ],
    time,
  ).onfinish = () => {
    fly.remove();
    flushSync(landed);
    bag.firstElementChild?.animate(
      { transform: ["none", "translateY(3px) scale(1.06,.9)", "none"] },
      { duration: 320, easing: "ease-out" },
    );
    bag.querySelector(".count")?.animate({ transform: ["scale(.4)", "scale(1.25)", "none"] }, 420);
  };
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
  const [lost, setLost] = useState({ me: false, bag: false }); // the shop didn't answer: not the same as "none"
  const [bagOpen, setBagOpen] = useState<boolean | "late">(false); // late: once the tick and the flight to it are seen
  const closeBag = useCallback(() => setBagOpen(false), []);
  const synced = useRef<string[] | null>(null);

  const reloadBag = useCallback(async () => {
    const { data } = await client.GET("/api/v1/store/cart");
    if (data) setBag(data);
    setLost((l) => ({ ...l, bag: !data }));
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
    const { data, response } = await client.GET("/api/v1/store/me");
    setMe(data ?? null);
    setLost((l) => ({ ...l, me: response.status >= 500 }));
    return data ?? null;
  }, []);

  useEffect(() => {
    void Promise.resolve().then(() => {
      if (hasSession()) void refreshMe();
      else setMe(null);
      if (cartToken.get()) void reloadBag();
    });
  }, [refreshMe, reloadBag]);

  // A page the browser kept, back on the screen: the drawer it was left with closes, the bag is asked for again, and
  // it starts over when somebody else has signed in since, or nobody is.
  useReturned(() => {
    setBagOpen(false);
    if (Boolean(me) !== hasSession()) return location.reload();
    void reloadBag();
    if (me)
      void refreshMe().then((now) => {
        if (now && (now.phone_number !== me.phone_number || now.email !== me.email)) location.reload();
      });
  });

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
      const { error } = await client.POST(everywhere ? "/api/v1/auth/logout-all" : "/api/v1/auth/logout");
      if ((error as ApiError | undefined)?.error?.code === "network") return toast(messageOf(error, d.failed), "error"); // still signed in, and the page couldn't load again
      cartToken.set(null);
      setMe(null);
      setBag(null);
      replaceWish([]);
      try {
        sessionStorage.clear(); // the typed address, the links to her orders: not for the next person in this tab
        sessionStorage.setItem("primzee-intro", "1"); // seen (layout.tsx)
      } catch {
        /* private mode: nothing was kept */
      }
      location.replace(`/${lang}/account`); // a fresh page: Next keeps the last ones, with her details in them
    },
    [replaceWish, toast, lang, d.failed],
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
        toast(messageOf(error, d.failed), "error");
        return false;
      }
      const added = now;
      if (from?.closest(".card")) {
        flyToBag(from, () => setBag(added)); // she stays in the list: the count opens when it lands, and the message leads to the bag
      } else {
        flyToBag(from);
        setBag(added);
        if (!document.getElementById("bag-title")?.offsetParent) setBagOpen(from ? "late" : true); // not over the bag page
      }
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
      else toast(messageOf(error, d.failed), "error");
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
            toast(messageOf(error, d.failed), "error"); // refused (the last boxes just sold…): the bag as the API holds it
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
      const { data, error } = await client.DELETE("/api/v1/store/cart/items/{sku_code}", {
        params: { path: { sku_code: key } },
      });
      if (!data) return toast(messageOf(error, d.failed), "error");
      setBag(data);
      // The button pressed is gone: a keyboard or screen reader goes on from the title, not the top of the page.
      document.getElementById(bagOpen ? "drawer-title" : "bag-title")?.focus({ preventScroll: true });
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
    [bag, bagOpen, add, toast, d.removed, d.undo, d.failed],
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
      lost,
      reloadBag,
      bagOpen: Boolean(bagOpen),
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
      lost,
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
        open={Boolean(bagOpen)}
        late={bagOpen === "late"}
        onClose={closeBag}
        update={update}
        remove={remove}
      />
    </CommerceContext>
  );
}

/** Back from the card page, or another site: a browser that kept this page brings it back as it was left, its button
 * still busy. */
export function useReturned(run: () => void) {
  const returned = useEffectEvent((e: PageTransitionEvent) => {
    if (e.persisted) run();
  });
  useEffect(() => {
    const back = (e: PageTransitionEvent) => returned(e);
    addEventListener("pageshow", back);
    return () => removeEventListener("pageshow", back);
  }, []);
}

/** The bag's way to checkout. It waits while a line can't be bought (sold out, or its category switched off): the line
 *  says to remove it, and the order would be refused at the very last step. */
export function ToCheckout({ lang, d, lines }: { lang: Locale; d: Dictionary["bag"]; lines: CartLine[] }) {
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
    <Link className="btn btn--block" href={`/${lang}/checkout`}>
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
 *  in stock; of a lens on a card, the box with no power. No `item`: a choice to make, or none in stock. No `skus`: no
 *  answer (`error`). */
export async function itemToAdd(slug: string, variantCode: string, noPower = false) {
  const { data, error } = await client
    .GET("/api/v1/store/products/{product_slug}", { params: { path: { product_slug: slug } }, signal: inTime() })
    .catch(() => ({ data: undefined, error: undefined })); // the answer stopped half way
  const skus = data && (data.variants.find((v) => v.variant_code === variantCode)?.skus ?? []);
  const only = noPower ? skus?.find((s) => s.attributes.lens_power === "0") : skus?.length === 1 ? skus[0] : undefined;
  return { skus, item: only && only.quantity_available > 0 ? only.sku_code : undefined, error };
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
          {[
            line.attributes.pack_quantity
              ? t(d.lensesPerBox, { n: line.attributes.pack_quantity })
              : lenses
                ? ""
                : `${line.variant_name} · ${itemLabel(line)}`,
            line.quantity > 1 && t(d.each, { price: money(line.unit_price, lang) }), // one: the price beside the name
          ]
            .filter(Boolean)
            .join(" · ")}
        </p>
        {line.lenses && (
          <p className="line__meta dots">
            {[
              t(d.withLenses, { lenses: line.lenses.package_name }),
              line.lenses.lens_index,
              ...line.lenses.extras,
              line.lenses.prescription_name && t(d.lensesFor, { name: `\u2068${line.lenses.prescription_name}\u2069` }),
            ]
              .filter(Boolean)
              .map((part) => (
                <span key={part}>{part}</span>
              ))}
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
  late,
  onClose,
  update,
  remove,
}: {
  lang: Locale;
  d: Dictionary["bag"];
  bag: Cart | null;
  open: boolean;
  late: boolean;
  onClose: () => void;
  update: Commerce["update"];
  remove: Commerce["remove"];
}) {
  const { toast } = useShop();
  const closeButton = useRef<HTMLButtonElement>(null);
  const count = bag?.item_count ?? 0;
  const state = open ? (late ? " open is-late" : " open") : "";

  useEffect(() => {
    document.body.classList.toggle("locked", open);
    if (!open) return;
    toast(""); // "Added", with its "View bag": she's looking at it
    // The page behind can't be reached until the bag closes, however it closes; then the focus is back where it was.
    // Not a <dialog>, which would shut out the message with "Undo" too.
    const from = document.activeElement;
    const site = document.getElementById("site")!;
    site.inert = true;
    closeButton.current?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    addEventListener("popstate", onClose); // Back changes the page behind: the bag doesn't stay over it
    return () => {
      document.removeEventListener("keydown", onKey);
      removeEventListener("popstate", onClose);
      site.inert = false;
      const back = from !== document.body && from?.isConnected ? from : document.getElementById("bag-btn");
      (back as HTMLElement | null)?.focus({ preventScroll: true });
    };
  }, [open, onClose, toast]);

  return (
    <>
      <div className={`overlay${state}`} onClick={onClose} aria-hidden="true" data-lenis-prevent />
      <aside
        className={`drawer${state}`}
        data-lenis-prevent
        role="dialog"
        aria-modal="true"
        aria-labelledby="drawer-title"
        inert={!open}
        onClick={(e) => (e.target as Element).closest("a[href]") && onClose()} // on to another page
      >
        <div className="drawer__head">
          <h2 id="drawer-title" tabIndex={-1}>
            {d.title} <span className="muted">({count})</span>
          </h2>
          <button ref={closeButton} type="button" className="iconbtn" aria-label={d.close} onClick={onClose}>
            <Icon name="close" size={20} />
          </button>
        </div>
        <div className="drawer__body">
          {bag && bag.lines.length ? (
            bag.lines.map((line) => (
              <LineItem key={line.line_key} lang={lang} d={d} line={line} update={update} remove={remove} compact />
            ))
          ) : (
            <div className="drawer__empty">
              <h3 className="h-md">
                <Rich text={d.empty} />
              </h3>
              <p className="muted">{d.emptyText}</p>
              <Link className="btn btn--ghost" href={`/${lang}/shop`}>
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
            <ToCheckout lang={lang} d={d} lines={bag.lines} />
            <Link className="link" href={`/${lang}/bag`}>
              {d.viewFull}
            </Link>
          </div>
        )}
      </aside>
    </>
  );
}
