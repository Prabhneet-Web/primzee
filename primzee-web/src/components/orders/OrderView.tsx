"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";

import type { Dictionary } from "@/app/[lang]/dictionaries";
import { useCommerce, useReturned } from "@/components/commerce";
import { RxForm, type Prescription } from "@/components/account/Prescriptions";
import { Field } from "@/components/Field";
import { Sheet } from "@/components/Sheet";
import { SuccessMark } from "@/components/SuccessMark";
import { ItemPic } from "@/components/illustrations";
import { useShop } from "@/components/providers";
import { SignIn, useSignInWays } from "@/components/SignIn";
import { Crumbs, EmptyState, Icon, LoadFailed, Rich } from "@/components/ui";
import type { Locale } from "@/lib/api";
import type { components } from "@/lib/api-schema";
import { client, draft, messageOf, referral, type ApiError, type Order } from "@/lib/client";
import { itemLabel, money, signed, t } from "@/lib/format";
import { Skeleton } from "@/components/Skeleton";

type LensesInput = components["schemas"]["LensesInputRequest"];

/** The order's lines as the bag takes them: glasses with the same lenses and prescription, not a bare frame. */
const again = (order: Order) =>
  order.items.map(({ sku_code, quantity, lenses: l }) => ({
    sku_code,
    quantity,
    ...(l && {
      lenses: {
        use: l.use as LensesInput["use"],
        package_id: l.package_id,
        extra_ids: l.extra_ids,
        prescription_id: l.prescription_id ?? 0, // deleted since: the bag asks to choose a prescription
      },
    }),
  }));

export type OrderStrings = Pick<
  Dictionary,
  "order" | "bag" | "common" | "notFound" | "checkout" | "error" | "account" | "pdp"
>;

/** Guests reach their order with the signed token from checkout or tracking (kept for the browser session). */
export const orderTokens = {
  get: (n: string) => {
    try {
      return sessionStorage.getItem(`primzee-order:${n}`) ?? "";
    } catch {
      return "";
    }
  },
  set: (n: string, token: string) => {
    try {
      sessionStorage.setItem(`primzee-order:${n}`, token);
    } catch {
      /* private mode */
    }
  },
  /** The order this tab sent to the card page: the empty bag offers to pay it until it's no longer waiting. */
  unpaid: (n?: string, done = false) => {
    try {
      if (done && sessionStorage.getItem("primzee-unpaid") === n) sessionStorage.removeItem("primzee-unpaid");
      else if (n && !done) sessionStorage.setItem("primzee-unpaid", n);
      return sessionStorage.getItem("primzee-unpaid") ?? "";
    } catch {
      return "";
    }
  },
};

const STEPS = ["processing", "packed", "shipped", "delivered"] as const;
// "10 Dec 2026" / "10 ديسمبر 2026": the month by name in both languages (Arabic's medium style is all numbers).
const DAY = { day: "numeric", month: "short", year: "numeric" } as const;

export function OrderView({
  lang,
  d,
  number,
  whatsapp = "",
  codUpTo = null,
  confirmation = false,
}: {
  lang: Locale;
  d: OrderStrings;
  number: string;
  /** Support's WhatsApp number from Settings; without one, help goes to the Contact page. */
  whatsapp?: string;
  /** The cash on delivery limit when Settings offer it (null: not offered): a failed card payment can switch. */
  codUpTo?: number | null;
  confirmation?: boolean;
}) {
  const { add, bag, me, wallet } = useCommerce();
  const cancelDialog = useRef<HTMLDialogElement>(null);
  const ways = useSignInWays(d.account, lang);
  const { toast } = useShop();
  // undefined: loading; null: no such order (or not yours); "failed": the server or the network let us down
  const [order, setOrder] = useState<Order | null | undefined | "failed">(undefined);
  const [returning, setReturning] = useState(false);
  const [refundTo, setRefundTo] = useState<"original" | "wallet">("original");
  const [returnError, setReturnError] = useState("");
  const [sendingReturn, setSendingReturn] = useState(false);
  const [reason, setReason] = useState(""); // damaged or wrong: a photo to staff instead of a return
  const [bankErrors, setBankErrors] = useState<Record<string, string>>({});
  // Still unpaid once the wait for the gateway is over: the payment page was most likely closed (offer to pay).
  const [unpaid, setUnpaid] = useState(false);
  const [paying, setPaying] = useState(false);
  const [adding, setAdding] = useState(false); // a double click would put the order in the bag twice
  const [retry, setRetry] = useState(0); // "Try again" after a lost connection: the wait for the payment starts over
  const o = d.order;
  const chat = whatsapp.replace(/\D/g, ""); // the store's WhatsApp number, if Settings has one
  const locale = lang === "ar" ? "ar-QA-u-nu-latn" : "en-GB"; // day first, Latin digits: as Qatar reads dates
  // "5 Dec 2026, 21:44" in both languages: a 24-hour clock in Arabic too.
  const when = (iso: string) =>
    new Date(iso).toLocaleString(locale, { ...DAY, hour: "2-digit", minute: "2-digit", hourCycle: "h23" });

  const load = useCallback(async () => {
    const token = new URLSearchParams(location.search).get("token") || orderTokens.get(number);
    if (token) orderTokens.set(number, token);
    try {
      const { data, response } = await client.GET("/api/v1/store/orders/{order_number}", {
        params: { path: { order_number: number } },
        headers: token ? { "X-Order-Token": token } : {},
      });
      setOrder(data ?? (response.status === 404 ? null : "failed")); // a server error isn't "no such order"
      return data;
    } catch {
      setOrder("failed"); // offline: an answer and a retry, never a skeleton forever
      return undefined;
    }
  }, [number]);

  // Card payments are confirmed by the gateway's webhook: poll briefly while it lands. Back from paying (this page's
  // plain address), Pay now waits for that, so nobody pays twice; opened from the account, or to pay (?pay), it's there.
  useEffect(() => {
    const paid = confirmation && !new URLSearchParams(location.search).has("pay");
    let tries = 0,
      timer: ReturnType<typeof setTimeout>;
    const tick = async () => {
      const data = await load();
      if (data && data.order_status !== "pending_payment") orderTokens.unpaid(number, true);
      if (data?.order_status !== "pending_payment") return;
      if (!paid || tries >= 15) setUnpaid(true);
      if (tries++ < 15) timer = setTimeout(tick, 2000);
    };
    void tick();
    return () => clearTimeout(timer);
  }, [load, me, number, confirmation, retry]);
  useReturned(() => {
    setPaying(false);
    setAdding(false);
    void load();
  });

  if (order === undefined) return <Skeleton shape="order" lang={lang} />;
  if (order === "failed")
    return (
      <div className="wrap section-sm section-top">
        <LoadFailed
          d={d.error}
          onRetry={() => {
            setOrder(undefined);
            setRetry((n) => n + 1);
          }}
        />
      </div>
    );
  if (order === null && me === undefined) return <Skeleton shape="order" lang={lang} />;
  if (order === null && me === null)
    // Signed out (a link from a message, a session that ran out): the order is likely theirs, so ask them to sign in.
    // Signing in changes `me`, which loads the order again.
    return (
      <div className="wrap acct section-sm section-top">
        <section className="panel">
          <h1>{o.signInToSee}</h1>
          <p className="note" style={{ marginBottom: 20 }}>
            {ways}
          </p>
          <SignIn lang={lang} d={d.account} failed={d.bag.failed} onDone={() => undefined} />
        </section>
      </div>
    );
  if (order === null)
    return (
      <div className="wrap section-sm section-top">
        <EmptyState
          eyebrow={d.notFound.eyebrow}
          title={d.notFound.title}
          text={d.notFound.text}
          action={
            <Link className="btn btn--ghost" href={`/${lang}/track`}>
              {o.all}
            </Link>
          }
        />
      </div>
    );

  const status = o.status[order.order_status as keyof typeof o.status] ?? order.order_status;
  // Paid by card or cash (not the wallet or a gift card): the only part a refund choice is about.
  const paidElsewise = Number(order.total) - Number(order.wallet_amount) - Number(order.gift_card_amount);
  // Not paid yet: no day is promised, and buying it again isn't what comes next.
  const settled =
    !["unpaid", "authorized"].includes(order.payment_status) || order.payment_method === "cash_on_delivery";
  const refused = order.order_status === "payment_failed";
  const ended = refused || order.order_status === "cancelled"; // nothing more will happen to it
  const reached = STEPS.indexOf(order.order_status as (typeof STEPS)[number]);
  // Lenses have their own return words; anything else shows each category's condition from Admin › Categories.
  const lenses = order.items.filter((i) => i.product_kind === "lenses").length;
  const onlyLenses = lenses === order.items.length;
  // Boxes of a line already on a return (a rejected one gives them back), as the API counts them.
  const onReturn = (key: string) =>
    order.returns
      .filter((r) => r.return_status !== "rejected")
      .flatMap((r) => r.items)
      .filter((i) => i.line_key === key)
      .reduce((n, i) => n + i.quantity, 0);
  const tracking = order.shipments.find((s) => s.tracking_number);
  const headers = { "X-Order-Token": orderTokens.get(number) };

  /** Its card was refused: the same boxes back in the bag, then checkout with this order's code and address filled in. */
  const tryAgain = async (pay = "") => {
    setAdding(true);
    // Back from checkout and trying once more: what's already in the bag isn't added a second time.
    const missing = again(order).filter((l) => !bag?.lines.some((b) => b.sku_code === l.sku_code));
    if (missing.length && !(await add(missing))) return setAdding(false);
    if (order.coupon_code) referral.keep(order.coupon_code); // checkout puts it back on, or says why it can't
    const to = order.shipping_address;
    draft.set({
      ...(order.pickup_point ? { recipient_name: to.recipient_name } : to), // the collection point isn't her address
      phone_number: order.customer_phone,
      recipient_phone: to.phone_number === order.customer_phone ? "" : to.phone_number,
      email: order.customer_email,
    });
    // A fresh page, not router.push: checkout reads ?pay= on its first render, and the bag drawer add() opened
    // doesn't come along.
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- on purpose, above
    location.assign(`/${lang}/checkout${pay}`);
  };

  /** A new payment page for an order still waiting for its payment (the API refuses once it ran out of time). */
  const payNow = async () => {
    setPaying(true);
    const { data: session, error } = await client.POST("/api/v1/store/orders/{order_number}/payments", {
      params: { path: { order_number: number } },
      headers,
      body: {
        payment_method: order.payment_method as "card",
        return_url: `${location.origin}/${lang}/order/${number}`,
      },
    });
    if (session) return location.assign(session.redirect_url);
    setPaying(false);
    toast(messageOf(error, d.bag.failed), "error");
    void load(); // e.g. it ran out of time: show the order as it is now
  };

  // Asked in the page with plain answers: the browser's own box said "Cancel" for keeping the order (round 4).
  const cancel = async () => {
    cancelDialog.current?.close();
    const { data, error } = await client.POST("/api/v1/store/orders/{order_number}/cancel", {
      params: { path: { order_number: number } },
      body: { refund_to: refundTo },
      headers,
    });
    if (data) {
      setOrder(data);
      toast(o.cancelled);
    } else toast(messageOf(error, d.bag.failed), "error");
  };

  const requestReturn = async (form: HTMLFormElement) => {
    const f = new FormData(form);
    const items = order.items
      .filter((i) => Number(f.get(i.line_key)) > 0)
      .map((i) => ({ sku_code: i.line_key, quantity: Number(f.get(i.line_key)) }));
    if (!items.length) {
      setReturnError(o.returnNone);
      form.querySelector<HTMLInputElement>("input[type=number]")?.focus();
      return;
    }
    setReturnError("");
    setSendingReturn(true); // a double click would ask twice
    const { data, error } = await client.POST("/api/v1/store/orders/{order_number}/returns", {
      params: { path: { order_number: number } },
      headers,
      body: {
        items,
        reason_code: String(f.get("reason_code")) as keyof typeof o.returnReasons,
        reason: String(f.get("reason") ?? ""),
        unopened: f.get("unopened") === "on",
        refund_to: refundTo,
        refund_account_name: String(f.get("refund_account_name") ?? ""),
        refund_iban: String(f.get("refund_iban") ?? ""),
      },
    });
    setSendingReturn(false);
    if (data) {
      setReturning(false);
      setBankErrors({});
      toast(t(o.returnSent, { n: data.return_number }));
      void load(); // shows the return and what's left to return
    } else {
      setBankErrors((error as ApiError | undefined)?.error?.field_messages ?? {});
      toast(messageOf(error, d.bag.failed), "error");
    }
  };

  return (
    <>
      {confirmation && (
        <section className="confirm wrap">
          {/* The success mark once the order is really in (cash on delivery, or the card confirmed); a clock while a
              card is still confirming; a cross if it was refused. Never a tick before it's true. */}
          {order.order_status === "cancelled" ? null : order.order_status === "payment_failed" ||
            order.order_status === "pending_payment" ? (
            <div className="confirm__mark">
              <Icon name={order.order_status === "payment_failed" ? "close" : "clock"} size={34} />
            </div>
          ) : (
            <div className="okscreen" style={{ padding: 0 }}>
              <SuccessMark label={d.common.paymentSuccess} size={96} />
            </div>
          )}
          {/* Only a paid or cash order is "confirmed" (round 4: it sat above a refused card). */}
          {ended ? (
            <h1 className="h-lg">{refused ? o.notPaid : status}</h1>
          ) : (
            <>
              <p className="eyebrow">{order.order_status === "pending_payment" ? o.waitingPayment : o.confirmed}</p>
              <h1 className="h-lg">{t(o.thanks, { name: "" })}</h1>
            </>
          )}
          <p className="lede" aria-live="polite">
            {order.order_status === "pending_payment"
              ? unpaid
                ? o.unpaid
                : o.awaiting
              : order.order_status === "payment_failed"
                ? o.failed
                : order.order_status === "cancelled"
                  ? o.cancelled
                  : o.lede}
          </p>
          <div className="ref">
            <span>{o.reference}</span>
            <b>{order.order_number}</b>
            <span>{new Date(order.placed_at).toLocaleDateString(locale, DAY)}</span>
          </div>
        </section>
      )}
      {!confirmation && (
        <section className="accthead on-dark">
          <div className="wrap accthead__in">
            <div>
              <Crumbs
                label={d.account.orders}
                items={[
                  { label: d.common.home, href: `/${lang}` },
                  ...(me ? [{ label: d.account.orders, href: `/${lang}/account?tab=orders` }] : []),
                  { label: order.order_number },
                ]}
              />
              <p className="eyebrow">{status}</p>
              <h1 className="title title--xl">
                {o.reference} <em>{order.order_number}</em>
              </h1>
              <p className="accthead__who">
                {o.placed} {when(order.placed_at)}
              </p>
            </div>
          </div>
        </section>
      )}
      {unpaid && order.order_status === "pending_payment" && (
        <div className="wrap stack orderpay" role="status">
          {!confirmation && <p className="notice">{o.unpaid}</p>}
          <button type="button" className="btn" disabled={paying} aria-busy={paying} onClick={() => void payNow()}>
            {o.payNow}
          </button>
        </div>
      )}
      <div className="wrap split split--even section-sm">
        <div className="panel">
          {/* The day it should arrive, promised at checkout: so the shopper can tell whether it's late. */}
          {order.promised_by && settled && ["processing", "packed", "shipped"].includes(order.order_status) && (
            <p className="notice" role="status">
              {t(o.arrivesBy, {
                date: new Date(`${order.promised_by}T12:00:00`).toLocaleDateString(locale, {
                  weekday: "short",
                  day: "numeric",
                  month: "short",
                }),
              })}
            </p>
          )}
          <h2>
            <Rich text={o.items} />
          </h2>
          {order.items.map((item) => (
            <div className="mini" key={item.line_key}>
              <span className="mini__img">
                <ItemPic kind={item.product_kind} hex={item.color_hex} image={item.image_url} />
                {item.quantity > 1 && <span className="mini__q">{item.quantity}</span>}
              </span>
              <div>
                <b>{item.product_name}</b>
                <small className="muted">
                  {item.variant_name} · {itemLabel(item, item.attributes.lens_power, d.bag.noPower)}
                </small>
              </div>
              <span className="price">{money(Number(item.unit_price) * item.quantity, lang)}</span>
              {item.lenses && <GlassesLine number={number} lenses={item.lenses} d={d} onAnswered={load} />}
              {me &&
                ["delivered", "partially_returned"].includes(order.order_status) &&
                (item.reviewed ? (
                  <p className="note">{o.reviewDone}</p>
                ) : (
                  <ReviewForm number={number} item={item} d={d} />
                ))}
            </div>
          ))}
          {!ended && (
            <>
              <h3 className="panel__sub">{o.next}</h3>
              <ol className="track">
                {STEPS.map((step, i) => (
                  <li key={step} className={i <= reached ? "done" : ""}>
                    <b>
                      {order.pickup_point && step === "shipped"
                        ? o.readyToCollect
                        : order.pickup_point && step === "delivered"
                          ? o.collected
                          : o.status[step]}
                    </b>
                    <small>
                      {order.history.find((h) => h.status === step)
                        ? when(order.history.find((h) => h.status === step)!.at)
                        : ""}
                    </small>
                  </li>
                ))}
              </ol>
            </>
          )}
          {tracking && (
            <p className="note">
              {t(o.trackWith, {
                carrier: o.carriers[tracking.carrier_code as keyof typeof o.carriers] ?? tracking.carrier_code,
                number: tracking.tracking_number ?? "",
              })}
            </p>
          )}
        </div>
        <aside className="panel">
          {order.returns.map((r) => (
            <p key={r.return_number} className="notice" role="status">
              {t(o.returnLine, {
                n: r.return_number,
                status: o.returnStatuses[r.return_status as keyof typeof o.returnStatuses] ?? r.return_status,
              })}
            </p>
          ))}
          {order.collect_on && (
            <p className="notice" role="status">
              {t(o.collectOn, {
                date: new Date(`${order.collect_on}T12:00:00`).toLocaleDateString(locale, {
                  weekday: "short",
                  day: "numeric",
                  month: "short",
                }),
              })}
            </p>
          )}
          <h2>{o.summary}</h2>
          <div className="sumrow">
            <span>{d.bag.subtotal}</span>
            <span className="price">{money(order.subtotal, lang)}</span>
          </div>
          {Number(order.discount) - Number(order.points_discount) > 0 && (
            <div className="sumrow">
              <span>{d.checkout.discount}</span>
              <span className="price">
                {signed("−", money(Number(order.discount) - Number(order.points_discount), lang), lang)}
              </span>
            </div>
          )}
          {Number(order.points_discount) > 0 && (
            <div className="sumrow">
              <span>{t(d.checkout.pointsRow, { n: order.points_redeemed.toLocaleString(lang) })}</span>
              <span className="price">{signed("−", money(order.points_discount, lang), lang)}</span>
            </div>
          )}
          <div className="sumrow">
            <span>
              {d.checkout.shipping} · {order.shipping_method_name}
            </span>
            <span className="price">
              {Number(order.shipping) - Number(order.cod_fee)
                ? money(Number(order.shipping) - Number(order.cod_fee), lang)
                : d.checkout.free}
            </span>
          </div>
          {Number(order.cod_fee) > 0 && (
            <div className="sumrow">
              <span>{d.checkout.codFee}</span>
              <span className="price">{money(order.cod_fee, lang)}</span>
            </div>
          )}
          <div className="sumrow sumrow--total">
            <span>{d.checkout.total}</span>
            <span className="price">{money(order.total, lang)}</span>
          </div>
          {Number(order.gift_card_amount) > 0 && (
            <div className="sumrow">
              <span>{o.paidByGiftCard}</span>
              <span className="price">{money(order.gift_card_amount, lang)}</span>
            </div>
          )}
          {Number(order.wallet_amount) > 0 && (
            <div className="sumrow">
              <span>{o.paidByWallet}</span>
              <span className="price">{money(order.wallet_amount, lang)}</span>
            </div>
          )}
          {order.refunds.map((r, i) => (
            <p className="note" key={i}>
              {t(r.refund_status === "succeeded" ? o.refundDone : o.refundPending, {
                amount: money(r.refund_amount, lang),
                to:
                  r.refund_to === "wallet" || r.payment_method === "wallet"
                    ? o.toWallet
                    : r.payment_method === "gift_card"
                      ? o.toGiftCard
                      : o.toOriginal,
              })}
            </p>
          ))}
          {/* Wallet and gift card money comes straight back when an order is cancelled: no refund to wait for. */}
          {["cancelled", "payment_failed"].includes(order.order_status) && Number(order.wallet_amount) > 0 && (
            <p className="note">{t(o.walletBack, { amount: money(order.wallet_amount, lang) })}</p>
          )}
          {["cancelled", "payment_failed"].includes(order.order_status) && Number(order.gift_card_amount) > 0 && (
            <p className="note">{t(o.giftCardBack, { amount: money(order.gift_card_amount, lang) })}</p>
          )}
          {order.points_on_the_way && (
            <p className="note">
              {order.points_on_the_way.on
                ? t(o.pointsComing, {
                    points: order.points_on_the_way.points.toLocaleString(locale),
                    date: new Date(`${order.points_on_the_way.on}T12:00:00`).toLocaleDateString(locale, {
                      day: "numeric",
                      month: "short",
                    }),
                  })
                : t(o.pointsComingReturn, { points: order.points_on_the_way.points.toLocaleString(locale) })}
            </p>
          )}
          {order.payment_method === "cash_on_delivery" &&
            order.payment_status !== "paid" &&
            !["cancelled", "payment_failed"].includes(order.order_status) && (
              <p className="notice">
                {t(order.pickup_point ? o.collectPay : o.codPay, {
                  // What the courier collects: the total less what a gift card and the wallet already paid.
                  total: money(
                    Number(order.total) - Number(order.gift_card_amount) - Number(order.wallet_amount),
                    lang,
                  ),
                })}
              </p>
            )}
          {order.delivery_date && (
            <p className="note">
              {o.deliveryWindow}:{" "}
              {new Date(`${order.delivery_date}T12:00:00`).toLocaleDateString(
                lang === "ar" ? "ar-QA-u-nu-latn" : "en-GB",
                {
                  weekday: "long",
                  day: "numeric",
                  month: "long",
                },
              )}{" "}
              · {order.delivery_window}
            </p>
          )}
          {order.pickup_point ? (
            <p className="note">
              {o.collectFrom}: <b>{order.pickup_point.point_name}</b>, {order.pickup_point.address_text}
              {order.pickup_point.opening_hours && ` · ${order.pickup_point.opening_hours}`}
              {order.pickup_point.map_url && (
                <>
                  {" "}
                  <a className="link" href={order.pickup_point.map_url} target="_blank" rel="noopener">
                    {d.checkout.openMap}
                  </a>
                </>
              )}
            </p>
          ) : (
            <p className="note">
              {o.deliveryTo}: {order.shipping_address.recipient_name},{" "}
              {[
                order.shipping_address.zone_number && `${d.checkout.zone} ${order.shipping_address.zone_number}`,
                order.shipping_address.street_number && `${d.checkout.street} ${order.shipping_address.street_number}`,
                order.shipping_address.building_number &&
                  `${d.checkout.building} ${order.shipping_address.building_number}`,
                order.shipping_address.city,
              ]
                .filter(Boolean)
                .join(", ")}
            </p>
          )}
          <div className="stack">
            {/* A failed payment ends the order (its boxes go back on sale), so trying again is a new order. */}
            {refused && (
              <button type="button" className="btn btn--block" disabled={adding} onClick={() => void tryAgain()}>
                {o.retry}
              </button>
            )}
            {/* Many here would rather pay the courier: checkout opens with cash on delivery chosen (the order total must
                be within the limit). Not for prescription glasses: made for one person, they're paid online. */}
            {refused && codUpTo != null && Number(order.total) <= codUpTo && !order.items.some((i) => i.lenses) && (
              <button
                type="button"
                className="btn btn--ghost btn--block"
                disabled={adding}
                onClick={() => void tryAgain("?pay=cash_on_delivery")}
              >
                {o.payOnDelivery}
              </button>
            )}
            {!refused && (
              <button
                type="button"
                className={`btn btn--block${settled ? "" : " btn--ghost"}`}
                disabled={adding}
                onClick={async () => {
                  setAdding(true);
                  await add(again(order));
                  setAdding(false);
                }}
              >
                <Icon name="bag" size={16} /> {o.buyAgain}
              </button>
            )}
            <button type="button" className="btn btn--ghost btn--block" onClick={() => print()}>
              {o.print}
            </button>
            {/* Only money paid by card or cash has a choice: wallet and gift card parts always go straight back. */}
            {me && paidElsewise > 0 && (order.can_return || (order.can_cancel && order.payment_status === "paid")) && (
              <RefundChoice
                d={d}
                value={refundTo}
                onChange={setRefundTo}
                cash={order.payment_method === "cash_on_delivery"}
                // Under the wallet's minimum it can't pay yet: said before she picks it (round 4).
                walletNote={
                  wallet && Number(wallet.min_use) > Number(wallet.balance) + paidElsewise
                    ? t(o.refundWalletMin, { least: money(wallet.min_use, lang) })
                    : ""
                }
              />
            )}
            {order.can_cancel && (
              <>
                <button
                  type="button"
                  className="textbtn textbtn--danger"
                  onClick={() => cancelDialog.current?.showModal()}
                >
                  {o.cancel}
                </button>
                <dialog ref={cancelDialog} className="confirm-dialog" aria-labelledby="cancel-q">
                  <p id="cancel-q">{o.cancelConfirm}</p>
                  <div className="stack">
                    <button type="button" className="btn btn--block btn--danger" onClick={() => void cancel()}>
                      {o.cancelYes}
                    </button>
                    <button
                      type="button"
                      className="btn btn--ghost btn--block"
                      onClick={() => cancelDialog.current?.close()}
                    >
                      {o.cancelKeep}
                    </button>
                  </div>
                </dialog>
              </>
            )}
            {order.can_return && !returning && (
              <button type="button" className="textbtn" onClick={() => setReturning(true)}>
                {o.return}
              </button>
            )}
          </div>
          {returning && (
            <form
              className="stack"
              onSubmit={(e) => {
                e.preventDefault();
                void requestReturn(e.currentTarget);
              }}
            >
              <h3 className="panel__sub">{onlyLenses ? o.returnTitle : o.returnTitleAny}</h3>
              {order.items.some((i) => i.lenses) && <p className="notice">{o.returnMadeForYou}</p>}
              {order.items
                .map((item) => ({ item, left: item.quantity - onReturn(item.line_key) }))
                .filter(({ left }) => left > 0)
                .map(({ item, left }) => (
                  <label key={item.line_key} className="field">
                    <span>
                      {item.product_name} · {item.variant_name} ·{" "}
                      {itemLabel(item, item.attributes.lens_power, d.bag.noPower)}
                    </span>
                    <input name={item.line_key} type="number" min={0} max={left} defaultValue={0} inputMode="numeric" />
                  </label>
                ))}
              <p className="field__err" role="alert">
                {returnError}
              </p>
              <div className="field">
                <label htmlFor="reason_code">
                  {o.returnReason}{" "}
                  <span className="req" aria-hidden="true">
                    *
                  </span>
                </label>
                <select
                  id="reason_code"
                  name="reason_code"
                  required
                  defaultValue=""
                  onChange={(e) => setReason(e.target.value)}
                >
                  <option value="" disabled>
                    {o.returnChoose}
                  </option>
                  {Object.entries(o.returnReasons)
                    .filter(([code]) => lenses || code !== "wrong_power")
                    .map(([code, label]) => (
                      <option key={code} value={code}>
                        {label}
                      </option>
                    ))}
                </select>
              </div>
              {onlyLenses
                ? (reason === "colour" || reason === "comfort") && <p className="notice">{o.returnOpened}</p>
                : [...new Set(order.items.map((i) => i.return_condition))].filter(Boolean).map((condition) => (
                    <p className="notice" key={condition}>
                      {condition}
                    </p>
                  ))}
              {reason === "damaged" || reason === "wrong_item" ? (
                <div className="notice" role="status">
                  <p>{o.returnPhoto}</p>
                  {chat ? (
                    <a className="btn btn--ghost" href={`https://wa.me/${chat}?text=${encodeURIComponent(number)}`}>
                      {o.returnPhotoWhatsapp}
                    </a>
                  ) : (
                    <Link className="btn btn--ghost" href={`/${lang}/contact`}>
                      {o.returnPhotoContact}
                    </Link>
                  )}
                </div>
              ) : (
                <>
                  <div className="field">
                    <label htmlFor="reason">{o.returnDetails}</label>
                    <input id="reason" name="reason" maxLength={255} />
                  </div>
                  {order.payment_method === "cash_on_delivery" && refundTo === "original" && (
                    <>
                      <p className="note">{o.bankNote}</p>
                      <Field
                        id="refund_account_name"
                        label={o.bankName}
                        required
                        autoComplete="name"
                        maxLength={120}
                        error={bankErrors.refund_account_name}
                      />
                      <Field
                        id="refund_iban"
                        label={o.iban}
                        required
                        autoComplete="off"
                        spellCheck={false}
                        dir="ltr"
                        placeholder="QA58 DOHB 0000 1234 5678 90AB CDEF G"
                        maxLength={40}
                        error={bankErrors.refund_iban}
                      />
                    </>
                  )}
                  <label className="check">
                    <input type="checkbox" name="unopened" required />{" "}
                    <span>{onlyLenses ? o.returnUnopened : o.returnReady}</span>
                  </label>
                  <button className="btn" type="submit" disabled={sendingReturn} aria-busy={sendingReturn}>
                    {o.returnSend}
                  </button>
                </>
              )}
            </form>
          )}
          <p className="note" style={{ marginTop: 16 }}>
            {chat ? (
              <a href={`https://wa.me/${chat}?text=${encodeURIComponent(number)}`}>{o.help}</a>
            ) : (
              <Link href={`/${lang}/contact`}>{o.helpContact}</Link>
            )}
          </p>
        </aside>
      </div>
    </>
  );
}

/** A verified-buyer review of one item's product (signed-in, delivered orders). Staff approve it before it shows. */
function ReviewForm({ number, item, d }: { number: string; item: Order["items"][number]; d: OrderStrings }) {
  const o = d.order;
  const [open, setOpen] = useState(false);
  const [rating, setRating] = useState(0);
  const [state, setState] = useState<"idle" | "busy" | "done">("idle");
  const [error, setError] = useState("");
  if (state === "done")
    return (
      <p className="note" role="status">
        {o.reviewThanks}
      </p>
    );
  if (!open)
    return (
      <button type="button" className="textbtn" onClick={() => setOpen(true)}>
        {o.review}
      </button>
    );
  return (
    <form
      className="review-form"
      aria-label={t(o.reviewOf, { name: item.product_name })}
      onSubmit={async (e) => {
        e.preventDefault();
        if (!rating) return setError(o.reviewRatingMissing);
        const f = new FormData(e.currentTarget);
        setState("busy");
        const { error: err } = await client.POST("/api/v1/store/orders/{order_number}/reviews", {
          params: { path: { order_number: number } },
          body: {
            sku_code: item.sku_code,
            rating,
            review_title: String(f.get("title") ?? ""),
            review_body: String(f.get("body") ?? ""),
          },
        });
        if (err) {
          setState("idle");
          return setError(messageOf(err, d.bag.failed));
        }
        setState("done");
      }}
    >
      <fieldset className="stars">
        <legend>{o.reviewRating}</legend>
        {[1, 2, 3, 4, 5].map((n) => (
          <label key={n} className={n <= rating ? "on" : ""}>
            <input type="radio" name="rating" value={n} checked={rating === n} onChange={() => setRating(n)} />
            <span aria-hidden="true">★</span>
            <span className="sr-only">{t(o.reviewStars, { n })}</span>
          </label>
        ))}
      </fieldset>
      <Field id={`title-${item.sku_code}`} name="title" label={o.reviewTitle} maxLength={120} />
      <div className="field">
        <label htmlFor={`body-${item.sku_code}`}>{o.reviewBody}</label>
        <textarea id={`body-${item.sku_code}`} name="body" maxLength={2000} />
      </div>
      <p className="field__err" role="alert">
        {error}
      </p>
      <button className="btn btn--ghost" type="submit" disabled={state === "busy"} aria-busy={state === "busy"}>
        {o.reviewSend}
      </button>
    </form>
  );
}

/** Where money goes back: the original payment (the default), or instant wallet credit. */
function RefundChoice({
  d,
  value,
  onChange,
  cash,
  walletNote,
}: {
  d: OrderStrings;
  value: "original" | "wallet";
  onChange: (v: "original" | "wallet") => void;
  cash: boolean; // paid in cash: "how I paid" means nothing, so it reads as a bank transfer
  walletNote: string;
}) {
  return (
    <fieldset className="refund-to">
      <legend className="opt__label">{d.order.refundTo}</legend>
      <label className="check">
        <input type="radio" name="refund_to" checked={value === "original"} onChange={() => onChange("original")} />
        <span>{cash ? d.order.refundBank : d.order.refundOriginal}</span>
      </label>
      <label className="check">
        <input type="radio" name="refund_to" checked={value === "wallet"} onChange={() => onChange("wallet")} />
        <span>
          {d.order.refundWallet}
          {walletNote && <small className="note"> {walletNote}</small>}
        </span>
      </label>
    </fieldset>
  );
}

type OrderLenses = NonNullable<Order["items"][number]["lenses"]>;

/** A pair made to the shopper's prescription: what's on it, how it's getting on, and the optician's question (answered
 *  by correcting the prescription it was ordered with, then sending it back). */
function GlassesLine({
  number,
  lenses,
  d,
  onAnswered,
}: {
  number: string;
  lenses: OrderLenses;
  d: OrderStrings;
  onAnswered: () => unknown;
}) {
  const { toast } = useShop();
  const o = d.order;
  const [rx, setRx] = useState<Prescription | null | undefined>(undefined); // undefined: the form is closed
  const open = async () => {
    const { data } = await client.GET("/api/v1/store/me/prescriptions");
    setRx(data?.find((p) => p.id === lenses.prescription_id) ?? null);
  };
  const answer = async (saved: Prescription) => {
    const { error } = await client.POST("/api/v1/store/orders/{order_number}/glasses/{job_id}/answer", {
      params: { path: { order_number: number, job_id: lenses.job_id } },
      body: { prescription_id: saved.id },
    });
    setRx(undefined); // closed first: the open panel would cover the message
    if (error) return toast(messageOf(error, d.bag.failed), "error");
    toast(o.lensAnswerSent);
    void onAnswered();
  };
  return (
    <div className="lensjob">
      <small className="muted dots">
        {[
          t(d.bag.withLenses, { lenses: lenses.package_name }),
          lenses.lens_index,
          ...lenses.extras,
          lenses.wearer_name && t(d.bag.lensesFor, { name: `\u2068${lenses.wearer_name}\u2069` }),
        ]
          .filter(Boolean)
          .map((part) => (
            <span key={part}>{part}</span>
          ))}
      </small>
      <span className="tag">{o.lensStatus[lenses.status]}</span>
      {lenses.status === "question" && (
        <div className="notice" role="status">
          <p>{t(o.lensQuestion, { question: lenses.question })}</p>
          <p>{o.lensAnswer}</p>
          <button type="button" className="btn btn--ghost" onClick={() => void open()}>
            {d.account.rxEdit}
          </button>
        </div>
      )}
      <Sheet title={d.account.rxEdit} close={d.common.close} open={rx !== undefined} onClose={() => setRx(undefined)}>
        {rx !== undefined && (
          <RxForm d={d} now={rx} glasses onCancel={() => setRx(undefined)} onSaved={(saved) => void answer(saved)} />
        )}
      </Sheet>
    </div>
  );
}
