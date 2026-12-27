"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type ChangeEvent } from "react";

import type { Dictionary } from "@/app/[lang]/dictionaries";
import { useCommerce, useReturned } from "@/components/commerce";
import { Field } from "@/components/Field";
import { ItemPic } from "@/components/illustrations";
import { orderTokens } from "@/components/orders/OrderView";
import { PhoneCode, SignIn } from "@/components/SignIn";
import { arrival, count } from "@/components/Track";
import { EmptyState, Icon, LoadFailed, Rich } from "@/components/ui";
import type { Locale } from "@/lib/api";
import type { components } from "@/lib/api-schema";
import { cartToken, client, draft, hasSession, messageOf, referral, type ApiError, type Me } from "@/lib/client";
import { itemLabel, latinDigits, money, onThisDevice, signed, t } from "@/lib/format";
import { Skeleton } from "@/components/Skeleton";

type Strings = Pick<Dictionary, "checkout" | "bag" | "account" | "common" | "info" | "error">;
type Quote = components["schemas"]["CheckoutQuote"];
type Address = components["schemas"]["SavedAddress"];
type Payment = components["schemas"]["PaymentMethodEnum"];
type Values = Record<string, string>;

const ADDRESS = ["recipient_name", "zone_number", "street_number", "building_number", "unit_number", "address_line"];
const PINNED = ["city", "zone_number", "street_number", "building_number"]; // typing another address drops the pin
const REQUIRED = ["phone_number", "recipient_name", "city"];

/** +974 for 8-digit Qatar numbers, as the API does, so "5555 1234" matches a verified "+97455551234". */
const e164 = (raw: string) => {
  const n = latinDigits(raw).replace(/[\s()-]/g, "");
  return /^\d{8}$/.test(n) ? `+974${n}` : n.startsWith("00") ? `+${n.slice(2)}` : n;
};
const PHONE = /^\+[1-9]\d{7,14}$/; // the API's own rule (identity/services.normalize_phone)

const fromAddress = (a: Address) => (v: Values) => ({
  ...v,
  ...Object.fromEntries(ADDRESS.map((k) => [k, String(a[k as keyof Address] ?? "")])),
  city: a.city,
  phone_number: v.phone_number || a.phone_number,
});

const fromMe = (me: Me) => (v: Values) => ({
  ...v,
  // A newly verified phone wins: cash on delivery checks the order's phone against it. Unless the typed one (a
  // sister's) was itself confirmed for orders.
  phone_number: me.order_phones.includes(e164(v.phone_number ?? ""))
    ? v.phone_number
    : (me.phone_verified && me.phone_number) || v.phone_number || me.phone_number || "",
  email: v.email || me.email || "",
  recipient_name: v.recipient_name || [me.first_name, me.last_name].filter(Boolean).join(" "),
});

/** "Today", "Tomorrow", then "Tue 24 Nov" in the page language. Days are Doha's (the API's), wherever the browser is. */
function dayLabel(iso: string, lang: Locale, c: Strings["checkout"]): string {
  const doha = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Qatar" }).format(new Date()); // YYYY-MM-DD
  const days = Math.round((Date.parse(`${iso}T00:00:00Z`) - Date.parse(`${doha}T00:00:00Z`)) / 86_400_000);
  if (days === 0) return c.today;
  if (days === 1) return c.tomorrow;
  return new Date(`${iso}T12:00:00Z`).toLocaleDateString(lang === "ar" ? "ar-QA-u-nu-latn" : "en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });
}

/** The checkout is on the screen, loading or ready: the header is its own then (globals.css). Not while Next keeps the
 * page hidden after she left it by a link: the shop's header comes back. Never in the form's own markup: its totals can
 * arrive just after she left, and a form drawn while hidden would take the shop's menu away. */
const onScreen = (el: HTMLElement | null) => {
  if (el) el.dataset.on = "";
  return () => {
    if (el) delete el.dataset.on;
  };
};

/** "Sign in again" or an empty bag took the long form's place: into view, where a phone was left at the footer. */
const inSight = (el: HTMLElement | null) => {
  if (el && el.getBoundingClientRect().top < 0) el.scrollIntoView({ block: "center" });
};

/** `verifyPhone`: every order's mobile is confirmed by a WhatsApp code first (Admin › Settings; cash on delivery always).
 * `whatsapp`: a chat with the store for a question before ordering ("" when Settings has no number). */
export function Checkout({
  lang,
  d,
  verifyPhone,
  whatsapp,
  codFee,
}: {
  lang: Locale;
  d: Strings;
  verifyPhone: boolean;
  whatsapp: string;
  codFee: string;
}) {
  const c = d.checkout;
  const { me, lost: unread, refreshMe, bag, reloadBag, setCoupon, reloadWallet, channels } = useCommerce();
  const [quote, setQuote] = useState<Quote | null>(null);
  const [lost, setLost] = useState(""); // the newest quote didn't arrive: why, with a way to ask again
  const [quotedFor, setQuotedFor] = useState(""); // the method the current quote answers
  const [method, setMethod] = useState("standard");
  // ?pay=cash_on_delivery (from "Pay on delivery instead" after a refused card) starts with it chosen. Read in the
  // browser only; the payment rows render there too, once the quote is in.
  const [payment, setPayment] = useState<Payment>(() =>
    typeof window !== "undefined" && new URLSearchParams(location.search).get("pay") === "cash_on_delivery"
      ? "cash_on_delivery"
      : "card",
  );
  // An address typed before (not just our own first city) is kept over the saved one.
  const [hadDraft] = useState(() => {
    const kept: Values = typeof window === "undefined" ? {} : draft.get();
    return ADDRESS.slice(1).some((k) => kept[k]);
  });
  const [values, setValues] = useState<Values>(() => {
    const kept: Values = typeof window === "undefined" ? {} : draft.get();
    // Our own first city follows the language; one she typed stays.
    const start = { ...kept, city: /^(Doha|الدوحة)?$/.test(kept.city ?? "") ? c.cityStart : kept.city };
    return me ? fromMe(me)(start) : start; // signed in already (from the bag): the number they verified
  });
  const [errors, setErrors] = useState<Values>({});
  const [summary, setSummary] = useState("");
  const [requote, setRequote] = useState(0); // bumped after a refused order: totals, stock and options fresh again
  const [code, setCode] = useState("");
  const [codeError, setCodeError] = useState("");
  const [usePoints, setUsePoints] = useState(0); // 0: off; else as many as allowed (the API caps it)
  const [giftInput, setGiftInput] = useState("");
  const [giftCode, setGiftCode] = useState(""); // applied: sent with every quote and the order
  const [walletAmount, setWalletAmount] = useState(""); // QAR from the wallet ("" = not used)
  const walletSent = String(Math.max(0, Number(walletAmount) || 0)); // the API caps it at the balance
  const [walletAuto, setWalletAuto] = useState(true); // the wallet is used by itself until the shopper changes it
  const [giftError, setGiftError] = useState("");
  const [codesOpen, setCodesOpen] = useState(false); // opened by hand: it stays open while a refused code is corrected
  const [applying, setApplying] = useState(false); // a code is being checked: a double tap would send it twice
  const [pin, setPin] = useState<{ latitude: string; longitude: string } | null>(null);
  const [pickupId, setPickupId] = useState<number | null>(null);
  const [day, setDay] = useState("");
  const [slotId, setSlotId] = useState<number | null>(null);
  const [pinNote, setPinNote] = useState("");
  const [addresses, setAddresses] = useState<Address[]>([]);
  const [signingIn, setSigningIn] = useState(false);
  const [busy, setBusy] = useState(false);
  const idempotency = useRef("");
  const form = useRef<HTMLFormElement>(null);
  const signedIn = Boolean(me);
  useReturned(() => location.reload()); // the order was made: a fresh page offers to pay it

  // Prefill from the account whenever it changes (sign-in, phone verified): adjusted during render, no effect.
  const [seenMe, setSeenMe] = useState(me);
  if (me !== seenMe) {
    setSeenMe(me);
    if (me) {
      setValues(fromMe(me));
      setSummary((s) => (s === c.signedOutAgain ? "" : s));
    }
  }

  useEffect(() => {
    let alive = true;
    void client
      .POST("/api/v1/store/checkout/quote", {
        body: {
          shipping_method_code: method,
          payment_method: payment,
          use_points: usePoints,
          gift_card_code: giftCode,
          use_wallet: walletSent,
        },
      })
      .then(({ data, error }) => {
        if (!alive) return;
        setLost(data ? "" : messageOf(error, d.error.text));
        if (!data) return;
        if (unread.me) void refreshMe(); // the account didn't arrive with the page: she isn't signed out
        // "Place order" had no answer yet, and the bag is empty: it may have gone through. The form and its message stay,
        // and pressing again finds that order.
        if (!data.lines.length && idempotency.current) return setQuotedFor(method);
        // Signed out in another tab: the bag is the account's, so it isn't "empty". She's asked to sign in again.
        if (!data.lines.length && me && !hasSession()) {
          setSummary(c.signedOutAgain);
          void refreshMe();
          return;
        }
        // A gift card that's refused is let go: kept, it would refuse the order too, with nothing left to remove.
        if (data.gift_card_error) {
          setGiftError(data.gift_card_error);
          setGiftCode("");
        }
        setQuote(data);
        setQuotedFor(method);
      });
    return () => {
      alive = false;
    };
  }, [
    method,
    payment,
    bag,
    usePoints,
    giftCode,
    walletSent,
    me,
    unread.me,
    requote,
    refreshMe,
    d.error.text,
    c.signedOutAgain,
  ]); // me: a WhatsApp check just done

  useEffect(() => count("checkout"), []); // once per checkout opened (anonymous)
  useEffect(() => draft.set(values), [values]);

  // A friend's referral link (?ref=CODE, kept by the shop) applies its code once, if no other code is on the bag.
  const hasQuote = Boolean(quote);
  useEffect(() => {
    if (!hasQuote || bag?.coupon_code) return;
    const ref = referral.take();
    if (ref) void setCoupon(ref).then(setCodeError);
  }, [hasQuote, bag?.coupon_code, setCoupon]);

  useEffect(() => {
    if (!signedIn) return;
    let alive = true;
    void client.GET("/api/v1/store/me/addresses").then(({ data }) => {
      if (!alive || !data?.length) return;
      setAddresses(data);
      if (!hadDraft) setValues(fromAddress(data.find((a) => a.is_default_shipping) ?? data[0]));
    });
    return () => {
      alive = false;
    };
  }, [signedIn, hadDraft]);

  const ask = () => {
    setLost("");
    setRequote((n) => n + 1);
  };
  if (!quote)
    return (
      <div className="co co--wait" data-on="" ref={onScreen}>
        {lost ? (
          <div className="wrap section-sm">
            <LoadFailed d={d.error} onRetry={ask} />
          </div>
        ) : (
          <Skeleton shape="bag" lang={lang} />
        )}
      </div>
    );
  // The chosen method was switched off in PRIMZEE Admin: move to the first one offered (adjusted during render).
  const offered = onThisDevice(quote.payment_methods);
  if (offered.length && !offered.includes(payment)) setPayment(offered[0]);
  if (!quote.lines.length && !busy) {
    const unpaid = orderTokens.unpaid(); // back from the card page: the order waits there
    const out = !me && summary === c.signedOutAgain; // the bag is the account's: it's there once she signs in again
    return (
      <div className="wrap section-sm" ref={inSight}>
        <EmptyState
          icon="bag"
          as="h2"
          title={out ? d.account.signInTitle : d.bag.empty}
          text={out ? summary : d.bag.emptyText}
          action={
            out ? (
              <Link className="btn" href={`/${lang}/account`}>
                {c.signIn}
              </Link>
            ) : unpaid ? (
              <Link className="btn" href={`/${lang}/order/${unpaid}?pay=1`}>
                {t(c.payUnpaid, { number: unpaid })}
              </Link>
            ) : (
              <Link className="btn btn--ghost" href={`/${lang}/shop`}>
                {d.bag.explore} <Icon name="arrow" size={16} />
              </Link>
            )
          }
        />
      </div>
    );
  }

  const stored = Number(quote.gift_card_amount) + Number(quote.wallet_amount); // gift card and wallet
  const covered = stored > 0 && Number(quote.amount_due) === 0; // they pay it all
  const stepUp = Boolean(quote.wallet?.step_up_needed && Number(quote.wallet_amount) > 0);
  // Credit pays first, by itself: all of it, or up to what needs no WhatsApp code. Adjusted during render.
  const offer = quote.wallet && Number(quote.wallet.balance) > 0 ? quote.wallet : null;
  const cap = Number(offer?.step_up_amount ?? 0);
  const belowMin = offer ? Number(offer.balance) < Number(offer.min_use) : false; // can't pay yet: shown, off
  const autoWallet =
    offer && !belowMin ? String(cap > 0 ? Math.min(Number(offer.balance), cap) : Number(offer.balance)) : "";
  if (walletAuto && autoWallet && walletAmount !== autoWallet) setWalletAmount(autoWallet);
  const cod = payment === "cash_on_delivery" && !covered;
  const fresh = quotedFor === method; // false while the quote for a new choice is on its way
  const pickup = fresh && quote.pickup_points.length > 0; // only sent for a pickup method
  const days = fresh ? quote.delivery_days : [];
  const shownDay = days.find((x) => x.date === day) ?? days.find((x) => x.slots.some((w) => w.available)) ?? days[0];
  // A window that filled up (or a day no longer offered) is let go, adjusted during render.
  if (slotId && !shownDay?.slots.some((w) => w.slot_id === slotId && w.available)) setSlotId(null);
  const powered = quote.lines.some((l) => (l.attributes.lens_power ?? "0") !== "0");
  const typedPhone = e164(values.phone_number ?? "");
  // The account's own verified mobile, or another one (a sister's) confirmed at checkout for orders only.
  const verified = Boolean(
    me && ((me.phone_verified && me.phone_number === typedPhone) || me.order_phones.includes(typedPhone)),
  );
  const needsVerification = (cod || verifyPhone) && !verified;
  const names: Values = { phone_number: c.phone, recipient_name: c.recipient, city: c.city };

  const check = (name: string, value = values[name] ?? ""): string => {
    if (REQUIRED.includes(name) && !(name === "city" && pickup) && !value.trim())
      return t(c.required, { field: names[name].toLowerCase() });
    if (name === "email" && value && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) return c.invalidEmail;
    // Found 2026-11-22 (edge cases): "1234" passed here and only failed after the whole form was filled in.
    if (name === "phone_number" && value.trim() && !PHONE.test(e164(value))) return c.invalidPhone;
    return "";
  };
  // A pin is where the shopper stood: another address (picked or typed) no longer matches it.
  const clearPin = () => {
    setPin(null);
    setPinNote("");
  };
  const field = (name: string) => ({
    value: values[name] ?? "",
    error: errors[name],
    onChange: (e: ChangeEvent<HTMLInputElement>) => {
      const value = e.target.value;
      setValues((v) => ({ ...v, [name]: value }));
      if (pin && PINNED.includes(name)) clearPin();
      if (errors[name]) setErrors((x) => ({ ...x, [name]: check(name, value) }));
    },
    onBlur: () => setErrors((x) => ({ ...x, [name]: check(name) })),
  });

  /** A box ticked after it was asked for: its message goes, and the one by the button with the last of them. */
  const agree = (name: "terms" | "power") => {
    const left = { ...errors, [name]: "" };
    setErrors(left);
    if (summary === c.fixFields && !Object.values(left).some(Boolean)) setSummary("");
  };

  const fail = (found: Values, message: string) => {
    setErrors(found);
    setSummary(message);
    const first = Object.keys(found)[0];
    if (first) form.current?.querySelector<HTMLElement>(`[name="${first}"]`)?.focus();
  };

  const place = async (data: FormData) => {
    const found: Values = {};
    for (const name of [...REQUIRED, "email"]) {
      const e = check(name);
      if (e) found[name] = e;
    }
    if (pickup && !pickupId) found.pickup_point_id = c.choosePickup;
    if (days.length && !slotId) found.delivery_slot_id = c.chooseWindow;
    if (data.get("terms") !== "on") found.terms = c.accept;
    if (powered && data.get("power") !== "on") found.power = c.confirmPower;
    if (Object.keys(found).length) return fail(found, c.fixFields);

    setBusy(true);
    setSummary("");
    // One key per attempt: a double-click replays the same order, a retry after an error starts fresh.
    idempotency.current ||= crypto.randomUUID();
    const { data: order, error } = await client.POST("/api/v1/store/orders", {
      params: { header: { "Idempotency-Key": idempotency.current } },
      body: {
        ...Object.fromEntries(ADDRESS.map((k) => [k, values[k] ?? ""])),
        phone_number: values.phone_number ?? "",
        email: values.email ?? "",
        recipient_name: values.recipient_name ?? "",
        recipient_phone: pickup ? "" : (values.recipient_phone ?? ""),
        city: values.city ?? "",
        ...(pickup ? { pickup_point_id: pickupId } : pin),
        ...(days.length && slotId && shownDay ? { delivery_date: shownDay.date, delivery_slot_id: slotId } : {}),
        shipping_method_code: quote.shipping_method_code ?? method,
        payment_method: payment,
        customer_note: values.customer_note ?? "",
        marketing_opt_in: data.get("marketing") === "on",
        use_points: usePoints,
        gift_card_code: giftCode,
        use_wallet: walletSent,
        accept_terms: true,
        expected_amount_due: quote.amount_due, // the total on the button: a changed bag or price is refused (409)
        expected_total: quote.total, // and the total above it, which "nothing to pay" would hide
        ...arrival(), // where they came from, only with analytics consent
      },
    });
    if (!order) {
      const refusal = (error as ApiError | undefined)?.error;
      setBusy(false);
      // Lost on the way back, the order may exist and the bag be empty: keep the form, and the retry sends the same
      // key and gets that order, not a second.
      if (refusal?.code === "network") return fail({}, messageOf(error, d.bag.failed));
      idempotency.current = "";
      // Signed out in another tab: the bag here belongs to the account, so the API sees an empty guest bag.
      const out = refusal?.code === "empty_cart" && me && !(await refreshMe());
      setRequote((n) => n + 1); // sold out, cut-off passed, total changed: show what's true now
      void reloadBag();
      if (out) return fail({}, c.signedOutAgain);
      return fail(refusal?.field_messages ?? {}, messageOf(error, d.bag.failed));
    }
    orderTokens.set(order.order_number, order.order_token);
    draft.set(null);
    cartToken.set(null);
    // Left by a full load, not router.push: Next would keep this page as it is now ("Placing…", with this order's
    // key), and her next order would find it so.
    const confirmation = `/${lang}/order/${order.order_number}`;
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- on purpose, above
    if (cod || order.payment_status === "paid") return location.assign(confirmation); // nothing left to pay online
    const { data: session } = await client.POST("/api/v1/store/orders/{order_number}/payments", {
      params: { path: { order_number: order.order_number } },
      headers: { "X-Order-Token": order.order_token },
      body: { payment_method: payment as "card", return_url: `${location.origin}${confirmation}` },
    });
    orderTokens.unpaid(order.order_number);
    // No session (gateway down): the order's page, with "Pay now" there at once.
    location.assign(session ? session.redirect_url : `${confirmation}?pay=1`);
  };

  /** Signed in: the gift card goes into the wallet and is used at once. Guests: the code pays this order. */
  const applyGift = async () => {
    const giftCodeTyped = giftInput.trim();
    if (!giftCodeTyped || applying) return;
    setGiftError("");
    if (!me) return setGiftCode(giftCodeTyped);
    setApplying(true);
    const { data, error } = await client.POST("/api/v1/store/me/wallet/redeem", { body: { code: giftCodeTyped } });
    setApplying(false);
    if (!data) return setGiftError(messageOf(error, d.bag.failed));
    setGiftInput("");
    setWalletAuto(true); // used by itself, from the new balance: the next quote brings it
    setRequote((n) => n + 1);
    void reloadWallet();
  };

  const applyCode = async () => {
    if (!code.trim() || applying) return;
    setApplying(true);
    setCodeError(await setCoupon(code.trim()));
    setApplying(false);
  };
  // The radio follows the shopper's click at once; if the quote then moves the choice (e.g. same-day closed
  // meanwhile), follow the quote (adjusted during render).
  if (quotedFor === method && quote.shipping_method_code && quote.shipping_method_code !== method)
    setMethod(quote.shipping_method_code);
  const shipping = method;
  const methodNames: Record<Payment, string> = {
    card: c.card,
    apple_pay: c.applePay,
    google_pay: c.googlePay,
    cash_on_delivery: c.cod,
  };
  // Which methods appear, and in what order, is set in PRIMZEE Admin.
  const payments = offered.map((m): [Payment, string] => [m, methodNames[m]]);

  const lines = (
    <>
      {quote.lines.map((l) => (
        <div className="mini" key={l.line_key}>
          <span className="mini__img">
            <ItemPic kind={l.product_kind} hex={l.color_hex} image={l.image_url} />
            <span className="mini__q">
              <span className="sr-only">× </span>
              {l.quantity}
            </span>
          </span>
          <div>
            <b>
              <span className="brandtag">{l.brand_name}</span>
              {l.product_name}
            </b>
            <small className="muted">
              {l.variant_name} · {itemLabel(l, l.attributes.lens_power, d.bag.noPower)}
            </small>
            {l.lenses && (
              <small className="muted">
                {t(d.bag.withLenses, { lenses: [l.lenses.package_name, l.lenses.lens_index].join(" · ") })}
              </small>
            )}
            {l.quantity_available === 0 && (
              <Link className="field__err link" href={`/${lang}/bag`}>
                {d.bag.unavailable}
              </Link>
            )}
          </div>
          <span className="price">{money(Number(l.unit_price) * l.quantity, lang)}</span>
        </div>
      ))}
    </>
  );
  const shippingOnly = Number(quote.shipping) - Number(quote.cod_fee); // the COD fee has its own line
  const totals = (
    <div className="totals">
      <div className="sumrow">
        <span>{d.bag.subtotal}</span>
        <span className="price">{money(quote.subtotal, lang)}</span>
      </div>
      {Number(quote.discount) - Number(quote.points_discount) > 0 && (
        <div className="sumrow">
          <span>{c.discount}</span>
          <span className="price">
            {signed("−", money(Number(quote.discount) - Number(quote.points_discount), lang), lang)}
          </span>
        </div>
      )}
      {Number(quote.points_discount) > 0 && (
        <div className="sumrow">
          <span>{t(c.pointsRow, { n: quote.points_used.toLocaleString(lang) })}</span>
          <span className="price">{signed("−", money(quote.points_discount, lang), lang)}</span>
        </div>
      )}
      <div className="sumrow">
        <span>{c.shipping}</span>
        <span className="price">{shippingOnly ? money(shippingOnly, lang) : c.free}</span>
      </div>
      {Number(quote.cod_fee) > 0 && (
        <div className="sumrow">
          <span>{c.codFee}</span>
          <span className="price">{money(quote.cod_fee, lang)}</span>
        </div>
      )}
      <div className={`sumrow${stored > 0 ? "" : " sumrow--total"}`}>
        <span>{c.total}</span>
        <span className="price">{money(quote.total, lang)}</span>
      </div>
      {Number(quote.gift_card_amount) > 0 && (
        <div className="sumrow">
          <span>{t(c.giftCardEnding, { last: quote.gift_card_code.slice(-4) })}</span>
          <span className="price">{signed("−", money(quote.gift_card_amount, lang), lang)}</span>
        </div>
      )}
      {Number(quote.wallet_amount) > 0 && (
        <div className="sumrow">
          <span>{c.walletRow}</span>
          <span className="price">{signed("−", money(quote.wallet_amount, lang), lang)}</span>
        </div>
      )}
      {stored > 0 && (
        <>
          <div className="sumrow sumrow--total">
            <span>{c.toPay}</span>
            <span className="price">{money(quote.amount_due, lang)}</span>
          </div>
        </>
      )}
    </div>
  );

  return (
    <form
      ref={(el) => {
        form.current = el;
        const off = onScreen(el);
        return () => {
          form.current = null;
          off();
        };
      }}
      className="wrap split section-sm co"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        void place(new FormData(e.currentTarget));
      }}
    >
      <div>
        <details className="peek">
          <summary>
            <span>{c.summary}</span>
            <b className="price">{money(quote.amount_due, lang)}</b>
          </summary>
          {lines}
          {totals}
        </details>
        <fieldset className="fs">
          <legend>
            <span>1</span>
            {c.contact}
          </legend>
          {me ? (
            <p className="note">{t(c.signedInAs, { who: me.email || me.phone_number || "" })}</p>
          ) : (
            <p className="note">
              {c.haveAccount}{" "}
              <button
                type="button"
                className="textbtn"
                aria-expanded={signingIn}
                onClick={() => setSigningIn((s) => !s)}
              >
                {c.signIn}
              </button>
            </p>
          )}
          {signingIn && !me && (
            <SignIn lang={lang} d={d.account} failed={d.bag.failed} onDone={() => setSigningIn(false)} />
          )}
          <div className="grid2">
            <Field
              id="phone_number"
              label={c.phone}
              type="tel"
              required
              inputMode="tel"
              autoComplete="tel"
              help={channels.length ? c.phoneHelp : c.phoneHelpPlain}
              {...field("phone_number")}
            />
            <Field
              id="email"
              label={c.email}
              type="email"
              inputMode="email"
              autoComplete="email"
              help={c.emailHelp}
              {...field("email")}
            />
          </div>
        </fieldset>

        <fieldset className="fs">
          <legend>
            <span>2</span>
            {c.delivery}
          </legend>
          {quote.making_days > 0 && <p className="note">{t(c.makingDays, { n: quote.making_days })}</p>}
          <div className="ship ship--list">
            {quote.shipping_options.map((o) => (
              <label key={o.method_code}>
                <input
                  type="radio"
                  name="shipping"
                  value={o.method_code}
                  disabled={!o.available}
                  checked={shipping === o.method_code}
                  onChange={() => setMethod(o.method_code)}
                />
                <span>
                  <b>{o.method_name}</b>
                  {/* An option that can't be chosen says why instead (as the app) */}
                  {(o.available || !o.note) && (
                    <small>
                      {o.estimated_days_max === 0
                        ? c.today
                        : o.estimated_days_max === 1
                          ? c.nextDay
                          : o.estimated_days_min === o.estimated_days_max
                            ? t(c.daysExact, { n: o.estimated_days_max })
                            : t(c.days, { min: o.estimated_days_min, max: o.estimated_days_max })}
                    </small>
                  )}
                  {o.note && <small>{o.note}</small>}
                </span>
                <span className="ship__price">{Number(o.amount) ? money(o.amount, lang) : c.free}</span>
              </label>
            ))}
          </div>
          {days.length > 0 && shownDay && (
            <div className="when">
              <p className="opt__label" id="when-day">
                {c.deliveryDay}
              </p>
              <div className="chips" role="radiogroup" aria-labelledby="when-day">
                {days.map((x) => (
                  <label className="chip" key={x.date}>
                    <input
                      type="radio"
                      className="sr-only"
                      name="delivery_date"
                      value={x.date}
                      checked={shownDay.date === x.date}
                      onChange={() => {
                        setDay(x.date);
                        setSlotId(null);
                      }}
                    />
                    {dayLabel(x.date, lang, c)}
                  </label>
                ))}
              </div>
              <p className="opt__label" id="when-slot">
                {c.deliveryWindow}
              </p>
              <div
                className="ship"
                role="radiogroup"
                aria-labelledby="when-slot"
                aria-describedby="slot-err"
                aria-invalid={errors.delivery_slot_id ? true : undefined}
              >
                {shownDay.slots.map((w) => (
                  <label key={w.slot_id}>
                    <input
                      type="radio"
                      name="delivery_slot_id"
                      value={w.slot_id}
                      disabled={!w.available}
                      checked={slotId === w.slot_id}
                      onChange={() => {
                        setSlotId(w.slot_id);
                        setErrors((x) => ({ ...x, delivery_slot_id: "" }));
                      }}
                    />
                    <span>
                      <b>{w.slot_label}</b>
                      {!w.available && <small>{c.windowFull}</small>}
                    </span>
                  </label>
                ))}
              </div>
              <p className="field__err" id="slot-err" role="alert">
                {errors.delivery_slot_id}
              </p>
            </div>
          )}
        </fieldset>

        <fieldset className="fs">
          <legend>
            <span>3</span>
            {pickup ? c.pickupTitle : c.address}
          </legend>
          {pickup ? (
            <>
              <Field
                id="recipient_name"
                label={c.collector}
                required
                autoComplete="name"
                {...field("recipient_name")}
              />
              <p className="opt__label" id="pickup-label">
                {c.choosePickupLabel}
              </p>
              <div
                className="ship"
                role="radiogroup"
                aria-labelledby="pickup-label"
                aria-describedby="pickup-err"
                aria-invalid={errors.pickup_point_id ? true : undefined}
              >
                {quote.pickup_points.map((point) => (
                  <label key={point.id}>
                    <input
                      type="radio"
                      name="pickup_point_id"
                      value={point.id}
                      checked={pickupId === point.id}
                      onChange={() => {
                        setPickupId(point.id);
                        setErrors((x) => ({ ...x, pickup_point_id: "" }));
                      }}
                    />
                    <span>
                      <b>{point.point_name}</b>
                      <small>{point.address_text}</small>
                      {point.opening_hours && <small>{point.opening_hours}</small>}
                    </span>
                  </label>
                ))}
              </div>
              {quote.pickup_points
                .filter((point) => point.id === pickupId && point.map_url)
                .map((point) => (
                  <a key={point.id} className="textbtn" href={point.map_url} target="_blank" rel="noopener">
                    <Icon name="pin" size={16} /> {c.openMap}
                  </a>
                ))}
              <p className="field__err" id="pickup-err" role="alert">
                {errors.pickup_point_id}
              </p>
            </>
          ) : (
            <>
              <Field
                id="recipient_name"
                label={c.recipient}
                required
                autoComplete="name"
                {...field("recipient_name")}
              />
              <Field
                id="recipient_phone"
                label={c.recipientPhone}
                type="tel"
                inputMode="tel"
                autoComplete="off"
                help={c.recipientPhoneHelp}
                {...field("recipient_phone")}
              />
              {addresses.length > 1 && (
                <Field id="saved" label={c.savedAddress}>
                  <select
                    id="saved"
                    onChange={(e) => {
                      const a = addresses.find((x) => String(x.id) === e.target.value);
                      if (!a) return;
                      setValues(fromAddress(a));
                      clearPin();
                    }}
                  >
                    {addresses.map((a) => (
                      <option key={a.id} value={a.id}>
                        {[a.recipient_name, a.zone_number, a.street_number, a.building_number]
                          .filter(Boolean)
                          .join(" · ")}
                      </option>
                    ))}
                  </select>
                </Field>
              )}
              <button
                type="button"
                className="textbtn"
                onClick={() =>
                  navigator.geolocation?.getCurrentPosition(
                    async ({ coords }) => {
                      setPin({ latitude: coords.latitude.toFixed(6), longitude: coords.longitude.toFixed(6) });
                      setPinNote(c.locationLooking);
                      const { data, error } = await client
                        .GET("/api/v1/store/address-from-location", {
                          params: { query: { latitude: coords.latitude, longitude: coords.longitude } },
                        })
                        .catch(() => ({ data: undefined, error: undefined })); // offline: the pin still goes
                      if (!data) {
                        if ((error as ApiError | undefined)?.error?.code !== "outside_qatar")
                          return setPinNote(c.locationLookupFailed);
                        setPin(null);
                        return setPinNote(messageOf(error, c.locationFailed));
                      }
                      setValues((v) => ({
                        ...v,
                        ...(data.city && { city: data.city }),
                        ...(data.address_line && { address_line: data.address_line }),
                      }));
                      setPinNote(c.locationFilled);
                    },
                    () => setPinNote(c.locationFailed),
                    { timeout: 10000 },
                  )
                }
              >
                <Icon name="pin" size={16} /> {c.useLocation}
              </button>
              <p className="note" aria-live="polite">
                {pinNote}
              </p>
              {pin && (
                <p className="note">
                  {c.locationSaved} ·{" "}
                  <button type="button" className="textbtn" onClick={clearPin}>
                    {c.removePin}
                  </button>
                </p>
              )}
              <div className="grid2 grid2--keep">
                <Field id="zone_number" label={c.zone} inputMode="numeric" {...field("zone_number")} />
                <Field id="street_number" label={c.street} inputMode="numeric" {...field("street_number")} />
                <Field id="building_number" label={c.building} inputMode="numeric" {...field("building_number")} />
                <Field id="unit_number" label={c.unit} {...field("unit_number")} />
              </div>
              <Field id="city" label={c.city} required autoComplete="address-level2" {...field("city")} />
              <Field id="address_line" label={c.addressLine} autoComplete="address-line1" {...field("address_line")} />
            </>
          )}
        </fieldset>

        <fieldset className="fs">
          <legend>
            <span>4</span>
            {c.payment}
          </legend>
          {offer && (
            <div className="walletpay">
              <label className="check">
                <input
                  type="checkbox"
                  checked={Boolean(walletAmount)}
                  disabled={belowMin}
                  onChange={(e) => {
                    setWalletAuto(false);
                    setWalletAmount(e.target.checked ? autoWallet : "");
                  }}
                />
                <span>
                  <b>
                    <Icon name="wallet" size={18} /> {t(c.useWallet, { amount: money(offer.balance, lang) })}
                  </b>
                  <small className="note" aria-live="polite">
                    {belowMin
                      ? t(c.walletBelowMin, { least: money(offer.min_use, lang) })
                      : walletAmount
                        ? t(c.walletUses, {
                            used: money(quote.wallet_amount, lang),
                            balance: money(offer.balance, lang),
                          })
                        : t(c.walletKept, { amount: money(offer.balance, lang) })}
                  </small>
                </span>
              </label>
              {walletAmount && (
                <details className="more" open={!walletAuto || Boolean(quote.wallet_error)}>
                  <summary>{c.walletChange}</summary>
                  <Field
                    id="use_wallet"
                    label={c.walletAmount}
                    type="number"
                    inputMode="decimal"
                    min={0}
                    max={Number(offer.balance)}
                    step="0.01"
                    value={walletAmount}
                    onChange={(e) => {
                      setWalletAuto(false);
                      setWalletAmount(e.target.value);
                    }}
                    help={t(c.walletUsing, { amount: money(quote.wallet_amount, lang) })}
                    error={
                      Number(walletAmount) < 0 || Number(walletAmount) > Number(offer.balance)
                        ? t(c.walletRange, { amount: money(offer.balance, lang) })
                        : quote.wallet_error
                    }
                  />
                </details>
              )}
              {stepUp && (
                <div className="panel">
                  <p className="note">{c.walletStepUp}</p>
                  <PhoneCode
                    d={d.account}
                    mode="verify"
                    failed={d.bag.failed}
                    defaultPhone={me?.phone_number ?? values.phone_number}
                    onDone={() => setErrors((x) => ({ ...x, use_wallet: "" }))}
                  />
                </div>
              )}
            </div>
          )}
          <div className="ship" hidden={covered}>
            {payments.map(([value, name]) => {
              const off = value === "cash_on_delivery" && !quote.cod_available;
              return (
                <label key={value}>
                  <input
                    type="radio"
                    name="payment"
                    value={value}
                    checked={payment === value}
                    disabled={off}
                    onChange={() => setPayment(value)}
                  />
                  <span>
                    <b>{name}</b>
                    {value === "cash_on_delivery" && Number(codFee) > 0 && <small>+{money(codFee, lang)}</small>}
                    {off && <small>{quote.cod_unavailable_reason || c.codUnavailable}</small>}
                  </span>
                </label>
              );
            })}
          </div>
          <div className="pay" style={{ marginTop: 16 }}>
            <Icon name={cod ? "truck" : "lock"} size={22} />
            <div>{covered ? c.coveredNote : cod ? c.codNote : c.cardNote}</div>
          </div>
          {needsVerification && (
            <div className="panel" id="verify" style={{ marginTop: 16 }}>
              <p className="note">{cod ? c.codVerify : c.orderVerify}</p>
              <PhoneCode
                d={d.account}
                mode={me ? "verify" : "signin"}
                forOrder
                failed={d.bag.failed}
                defaultPhone={values.phone_number}
                onDone={() => {
                  setErrors((x) => ({ ...x, phone_number: "" }));
                  // This panel goes once verified: keyboards carry on from the next stop, not the top of the page.
                  form.current?.querySelector<HTMLElement>("details.more > summary")?.focus();
                }}
              />
            </div>
          )}
          <details className="more" open={Boolean(values.customer_note)}>
            <summary>{c.addNote}</summary>
            <div className="field">
              <label htmlFor="customer_note">{c.note}</label>
              <textarea
                id="customer_note"
                maxLength={500}
                value={values.customer_note ?? ""}
                onChange={(e) => setValues((v) => ({ ...v, customer_note: e.target.value }))}
              />
            </div>
          </details>
        </fieldset>
      </div>

      <aside className="summary">
        <h2>{c.summary}</h2>
        {lines}
        <details
          className="codes"
          open={codesOpen || Boolean(quote.coupon_code || giftCode || codeError || quote.coupon_error || giftError)}
          onToggle={(e) => setCodesOpen(e.currentTarget.open)}
        >
          <summary>{c.haveCode}</summary>
          {quote.coupon_code ? (
            <div className="coupon-on">
              <span>
                <Icon name="check" size={14} /> <b>{quote.coupon_code}</b>
              </span>
              <button type="button" className="textbtn" onClick={() => void setCoupon(null).then(setCodeError)}>
                {c.removeCoupon}
              </button>
            </div>
          ) : (
            <div className="coupon">
              <label className="sr-only" htmlFor="coupon">
                {c.coupon}
              </label>
              <input
                id="coupon"
                placeholder={c.coupon}
                autoComplete="off"
                autoCapitalize="characters"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key !== "Enter") return;
                  e.preventDefault(); // Enter here applies the code; it must not place the order
                  void applyCode();
                }}
              />
              <button
                className="btn btn--ghost"
                type="button"
                disabled={!code.trim() || applying}
                onClick={() => void applyCode()}
              >
                {c.apply}
              </button>
            </div>
          )}
          <p className="field__err" role="alert">
            {codeError || quote.coupon_error}
          </p>
          {giftCode && quote.gift_card_code ? (
            <div className="coupon-on">
              <span>
                <Icon name="check" size={14} /> <b>{t(c.giftCardEnding, { last: quote.gift_card_code.slice(-4) })}</b>
              </span>
              <button
                type="button"
                className="textbtn"
                onClick={() => {
                  setGiftCode("");
                  setGiftInput("");
                }}
              >
                {c.removeCoupon}
              </button>
            </div>
          ) : (
            <div className="coupon">
              <label className="sr-only" htmlFor="gift-card">
                {me ? c.giftCardToWallet : c.giftCard}
              </label>
              <input
                id="gift-card"
                placeholder={c.giftCard}
                autoComplete="off"
                autoCapitalize="characters"
                spellCheck={false}
                value={giftInput}
                onChange={(e) => {
                  setGiftInput(e.target.value);
                  setGiftError("");
                }}
                onKeyDown={(e) => {
                  if (e.key !== "Enter") return;
                  e.preventDefault();
                  void applyGift();
                }}
              />
              <button
                className="btn btn--ghost"
                type="button"
                disabled={!giftInput.trim() || applying}
                onClick={() => void applyGift()}
              >
                {c.apply}
              </button>
            </div>
          )}
          {me && (
            <p className="field__help" aria-hidden="true">
              {c.giftCardToWallet}
            </p>
          )}
          <p className="field__err" role="alert">
            {giftError}
          </p>
        </details>
        {quote.rewards && quote.rewards.balance >= quote.rewards.min_redeem && (
          <label className="check">
            <input
              type="checkbox"
              checked={usePoints > 0}
              onChange={(e) => setUsePoints(e.target.checked ? (quote.rewards?.balance ?? 0) : 0)}
            />
            <span>
              {t(c.usePoints, {
                n: quote.rewards.balance.toLocaleString(lang),
                value: money(quote.rewards.balance * Number(quote.rewards.point_value), lang),
              })}
              {usePoints > 0 && quote.points_used > 0 && (
                <small className="note"> {t(c.pointsApplied, { n: quote.points_used.toLocaleString(lang) })}</small>
              )}
            </span>
          </label>
        )}
        <p className="field__err" role="alert">
          {usePoints > 0 ? quote.points_error : ""}
        </p>
        {totals}
        <label className="check">
          <input
            type="checkbox"
            name="terms"
            onChange={() => agree("terms")}
            aria-invalid={errors.terms ? true : undefined}
            aria-describedby="consent-err"
          />
          <span>
            <Rich text={quote.lines.every((l) => l.product_kind === "lenses") ? c.terms : c.termsAny} />
          </span>
        </label>
        {powered && (
          <label className="check">
            <input
              type="checkbox"
              name="power"
              onChange={() => agree("power")}
              aria-invalid={errors.power ? true : undefined}
              aria-describedby="consent-err"
            />
            <span>{c.powerConfirm}</span>
          </label>
        )}
        <label className="check">
          <input type="checkbox" name="marketing" /> <span>{c.marketing}</span>
        </label>
        <p className="field__err" id="consent-err" role="alert">
          {errors.terms || errors.power}
        </p>
        {/* Beside the button that was pressed, so a refusal is seen (it used to sit far above the screen). */}
        <p className="notice notice--error" role="alert">
          {lost || summary}
          {lost && (
            <>
              {" "}
              <button type="button" className="textbtn" onClick={ask}>
                {d.error.retry}
              </button>
            </>
          )}
        </p>
        {needsVerification && (
          <button
            type="button"
            className="link"
            onClick={() => form.current?.querySelector<HTMLElement>("#verify :is(input,button)")?.focus()}
          >
            {cod ? c.codVerify : c.orderVerify}
          </button>
        )}
        <button
          id="place-order"
          className="btn btn--block"
          type="submit"
          disabled={busy || needsVerification || stepUp || !fresh}
          aria-busy={busy}
        >
          <Icon name="lock" size={16} />{" "}
          {busy
            ? c.placing
            : covered
              ? c.placeCovered
              : cod
                ? t(c.place, { total: money(quote.amount_due, lang) })
                : c.pay}
        </button>
        <ul className="assure">
          <li>
            <Icon name="shield" /> {c.secure}
          </li>
          {whatsapp && (
            <li>
              <Icon name="chat" />{" "}
              <a className="link" href={whatsapp} target="_blank" rel="noopener noreferrer">
                {d.info.whatsapp}
              </a>
            </li>
          )}
        </ul>
      </aside>
    </form>
  );
}
