"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";

import type { Dictionary } from "@/app/[lang]/dictionaries";
import { useCommerce } from "@/components/commerce";
import { Field } from "@/components/Field";
import { EmptyState, Icon } from "@/components/ui";
import type { Locale } from "@/lib/api";
import { client, messageOf, type ApiError } from "@/lib/client";
import { money, t } from "@/lib/format";

type Strings = Pick<Dictionary, "gift" | "checkout" | "bag">;
type Method = "card" | "apple_pay" | "google_pay";
const TOKEN_KEY = "primzee-gift-purchase"; // the purchase's token, kept across the payment page

const localDate = (offsetDays = 0) => {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

/** Choose a value, who it's for and when it's emailed; then pay on the gateway's page. */
export function GiftCardShop({
  lang,
  d,
  amounts,
  methods,
  months,
  side,
}: {
  lang: Locale;
  d: Strings;
  amounts: number[];
  methods: string[];
  months: number;
  side?: ReactNode; // under the card preview (the balance check)
}) {
  const g = d.gift;
  const { me } = useCommerce();
  const [amount, setAmount] = useState(amounts[1] ?? amounts[0] ?? 0);
  const [method, setMethod] = useState<Method>((methods[0] as Method) ?? "card");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [summary, setSummary] = useState("");
  const [busy, setBusy] = useState(false);
  const [to, setTo] = useState(""); // shown on the card preview as it's typed
  const form = useRef<HTMLFormElement>(null);
  // Today's date only exists in the browser (the page is prerendered): fill the date limits once it's there.
  useEffect(() => {
    const day = form.current?.querySelector<HTMLInputElement>("#send_on");
    if (!day) return;
    day.min = localDate();
    day.max = localDate(365);
    day.value ||= localDate();
  }, []);
  const names: Record<Method, string> = {
    card: d.checkout.card,
    apple_pay: d.checkout.applePay,
    google_pay: d.checkout.googlePay,
  };

  return (
    <>
      <form
        ref={form}
        className="sform"
        noValidate
        onSubmit={async (e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          const text = (k: string) => String(f.get(k) ?? "").trim();
          const body = {
            amount,
            recipient_name: text("recipient_name"),
            recipient_email: text("recipient_email"),
            gift_message: text("gift_message"),
            send_on: text("send_on"),
            purchaser_name: text("purchaser_name"),
            purchaser_email: text("purchaser_email"),
            payment_method: method,
            return_url: `${location.origin}/${lang}/gift-cards/thanks`,
          };
          const missing = Object.fromEntries(
            (["recipient_name", "recipient_email", "purchaser_name", "purchaser_email"] as const)
              .filter((k) => !body[k])
              .map((k) => [k, g.required]),
          );
          if (Object.keys(missing).length) {
            setErrors(missing);
            setSummary(d.checkout.fixFields);
            return form.current?.querySelector<HTMLElement>(`[name="${Object.keys(missing)[0]}"]`)?.focus();
          }
          setBusy(true);
          const { data, error } = await client.POST("/api/v1/store/gift-cards", { body });
          if (!data) {
            setBusy(false);
            const fields = (error as ApiError | undefined)?.error?.field_messages ?? {};
            setErrors(fields);
            setSummary(messageOf(error, d.bag.failed));
            return form.current?.querySelector<HTMLElement>(`[name="${Object.keys(fields)[0]}"]`)?.focus();
          }
          try {
            sessionStorage.setItem(TOKEN_KEY, data.purchase_token);
          } catch {
            /* private mode: the thank-you page says the email is on its way either way */
          }
          location.assign(data.redirect_url);
        }}
      >
        <p className="notice notice--error" role="alert">
          {summary}
        </p>
        <fieldset className="fs">
          <legend>
            <span>1</span>
            {g.stepAmount}
          </legend>
          <div className="chips" role="radiogroup" aria-label={g.amount}>
            {amounts.map((a) => (
              <label className="chip" key={a}>
                <input
                  type="radio"
                  className="sr-only"
                  name="amount"
                  value={a}
                  checked={amount === a}
                  onChange={() => setAmount(a)}
                />
                {money(a, lang)}
              </label>
            ))}
          </div>
        </fieldset>
        <fieldset className="fs">
          <legend>
            <span>2</span>
            {g.stepFor}
          </legend>
          <div className="grid2">
            <Field
              id="recipient_name"
              label={g.recipientName}
              required
              maxLength={120}
              error={errors.recipient_name}
              onChange={(e) => setTo(e.target.value)}
            />
            <Field
              id="recipient_email"
              label={g.recipientEmail}
              type="email"
              inputMode="email"
              required
              maxLength={254}
              error={errors.recipient_email}
            />
          </div>
          <div className="field">
            <label htmlFor="gift_message">{g.message}</label>
            <textarea id="gift_message" name="gift_message" maxLength={300} aria-describedby="gift_message-help" />
            <p className="field__help" id="gift_message-help">
              {g.messageHelp}
            </p>
          </div>
          <Field id="send_on" label={g.sendOn} type="date" help={g.sendOnHelp} error={errors.send_on} />
        </fieldset>
        <fieldset className="fs">
          <legend>
            <span>3</span>
            {g.stepFrom}
          </legend>
          <div className="grid2">
            <Field
              id="purchaser_name"
              label={g.yourName}
              required
              maxLength={120}
              autoComplete="name"
              defaultValue={me ? [me.first_name, me.last_name].filter(Boolean).join(" ") : ""}
              error={errors.purchaser_name}
            />
            <Field
              id="purchaser_email"
              label={g.yourEmail}
              type="email"
              inputMode="email"
              required
              autoComplete="email"
              defaultValue={me?.email ?? ""}
              error={errors.purchaser_email}
            />
          </div>
        </fieldset>
        <fieldset className="fs">
          <legend>
            <span>4</span>
            {d.checkout.payment}
          </legend>
          <div className="ship ship--list" role="radiogroup" aria-label={d.checkout.payment}>
            {methods.map((m) => (
              <label key={m}>
                <input
                  type="radio"
                  name="payment_method"
                  value={m}
                  checked={method === m}
                  onChange={() => setMethod(m as Method)}
                />
                <span>
                  <b>{names[m as Method]}</b>
                </span>
              </label>
            ))}
          </div>
          <p className="note sform__terms">{t(g.terms, { months })}</p>
          <button className="btn btn--block" type="submit" disabled={busy || !amount} aria-busy={busy}>
            <Icon name="lock" size={16} /> {t(g.pay, { amount: money(amount, lang) })}
          </button>
        </fieldset>
      </form>
      <div className="sform__side">
        {/* The card as it will arrive: value and name update as they're chosen. */}
        <div className="gcard" aria-hidden="true">
          <span className="gcard__brand">Primzee</span>
          <b className="gcard__value">{money(amount, lang)}</b>
          <span className="gcard__for">{to.trim() ? t(g.previewFor, { name: to.trim() }) : g.previewAnyone}</span>
        </div>
        {side}
      </div>
    </>
  );
}

/** How much is left on a card (rate-limited by the API). */
export function GiftCardBalance({ lang, d }: { lang: Locale; d: Strings }) {
  const g = d.gift;
  const [result, setResult] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <form
      className="panel"
      onSubmit={async (e) => {
        e.preventDefault();
        const code = String(new FormData(e.currentTarget).get("code") ?? "").trim();
        if (!code) return setError(g.codeMissing);
        setBusy(true);
        const { data, error: err } = await client.POST("/api/v1/store/gift-cards/balance", { body: { code } });
        setBusy(false);
        if (!data) {
          setResult("");
          return setError(messageOf(err, d.bag.failed));
        }
        setError("");
        setResult(
          t(g.balanceResult, {
            amount: money(data.balance, lang),
            date: data.expires_on
              ? new Date(`${data.expires_on}T12:00:00`).toLocaleDateString(lang === "ar" ? "ar-QA-u-nu-latn" : "en-GB")
              : "",
          }),
        );
      }}
    >
      <h2>{g.balanceTitle}</h2>
      <Field
        id="code"
        label={g.code}
        autoComplete="off"
        autoCapitalize="characters"
        spellCheck={false}
        placeholder="PRZG-XXXX-XXXX-XXXX"
        error={error}
      />
      <p className="note" role="status">
        {result}
      </p>
      <button className="btn btn--ghost btn--block" type="submit" disabled={busy} aria-busy={busy}>
        {g.check}
      </button>
    </form>
  );
}

/** Back from the payment page: wait for the gateway's confirmation, then say when the card is emailed. */
export function GiftCardThanks({ lang, d }: { lang: Locale; d: Strings }) {
  const g = d.gift;
  const [state, setState] = useState<{ status: string; text: string } | null>(null);
  useEffect(() => {
    let token = "";
    try {
      token = sessionStorage.getItem(TOKEN_KEY) ?? "";
    } catch {
      /* private mode */
    }
    let tries = 0,
      timer: ReturnType<typeof setTimeout>;
    const tick = async () => {
      const { data } = token
        ? await client.GET("/api/v1/store/gift-cards/purchases/{token}", { params: { path: { token } } })
        : { data: undefined };
      if (!data) return setState({ status: "unknown", text: g.thanksUnknown });
      if (data.card_status === "pending_payment" && tries++ < 15) {
        setState({ status: "pending", text: g.thanksWaiting });
        timer = setTimeout(tick, 2000);
        return;
      }
      if (data.card_status !== "active") return setState({ status: "failed", text: g.thanksFailed });
      const when = new Date(`${data.send_on}T12:00:00`).toLocaleDateString(
        lang === "ar" ? "ar-QA-u-nu-latn" : "en-GB",
        {
          day: "numeric",
          month: "long",
        },
      );
      setState({
        status: "active",
        text: data.sent
          ? t(g.thanksSent, { name: data.recipient_name, amount: money(data.amount, lang) })
          : t(g.thanksScheduled, { name: data.recipient_name, amount: money(data.amount, lang), date: when }),
      });
    };
    void tick();
    return () => clearTimeout(timer);
  }, [lang, g]);

  return (
    <div className="wrap section-sm" aria-busy={!state || state.status === "pending"}>
      <EmptyState
        eyebrow={g.crumb}
        title={state?.status === "failed" ? g.thanksFailedTitle : g.thanksTitle}
        text={state?.text ?? g.thanksWaiting}
        action={
          <Link className="btn btn--ghost" href={state?.status === "failed" ? `/${lang}/gift-cards` : `/${lang}/shop`}>
            {state?.status === "failed" ? g.tryAgain : d.bag.explore}
          </Link>
        }
      />
    </div>
  );
}
