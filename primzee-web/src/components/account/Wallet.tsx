"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import type { Dictionary } from "@/app/[lang]/dictionaries";
import { useCommerce, useReturned } from "@/components/commerce";
import { Field } from "@/components/Field";
import { SuccessMark } from "@/components/SuccessMark";
import { useShop } from "@/components/providers";
import { EmptyState, Icon, LoadFailed, Rich } from "@/components/ui";
import type { Locale } from "@/lib/api";
import type { components } from "@/lib/api-schema";
import { client, messageOf } from "@/lib/client";
import { money, signed, t } from "@/lib/format";
import { Skeleton } from "@/components/Skeleton";

type Summary = components["schemas"]["Wallet"];
type Row = components["schemas"]["WalletRow"];
type Kind = "" | "added" | "spent" | "refunds" | "top_ups";
type Strings = Pick<Dictionary, "account" | "bag" | "checkout" | "error" | "common">;
const TOP_UP_KEY = "primzee-top-up"; // the top-up's token, kept across the payment page

/** Balance, what it's made of, codes, card top-ups (when switched on), history and a CSV statement. */
export function Wallet({ lang, d }: { lang: Locale; d: Strings }) {
  const w = d.account;
  const { toast } = useShop();
  const { reloadWallet } = useCommerce();
  const [summary, setSummary] = useState<Summary | null>(null);
  const [rows, setRows] = useState<Row[] | null>(null);
  const [kind, setKind] = useState<Kind>("");
  const [codeError, setCodeError] = useState("");
  const [busy, setBusy] = useState(false);

  const [failed, setFailed] = useState(false);
  const [version, setVersion] = useState(0); // bumped to reload after a change
  const [landed, setLanded] = useState(""); // a top-up just paid: its amount, shown as its success moment
  const reload = () => {
    setVersion((v) => v + 1);
    void reloadWallet();
  };

  useEffect(() => {
    let alive = true;
    void Promise.all([
      client.GET("/api/v1/store/me/wallet"),
      client.GET("/api/v1/store/me/wallet/transactions", { params: { query: { type: kind || undefined } } }),
    ]).then(
      ([{ data: s }, { data: h }]) => {
        if (!alive) return;
        if (!s || !h) return setFailed(true); // a server error isn't an empty wallet
        setSummary(s);
        setRows(h.results);
      },
      () => alive && setFailed(true),
    );
    return () => {
      alive = false;
    };
  }, [kind, version]);

  // Back from the top-up payment page: wait for the gateway's confirmation, then refresh.
  useEffect(() => {
    let token = "";
    try {
      token = sessionStorage.getItem(TOP_UP_KEY) ?? "";
      sessionStorage.removeItem(TOP_UP_KEY);
    } catch {
      /* private mode */
    }
    if (!token) return;
    let tries = 0,
      timer: ReturnType<typeof setTimeout>;
    const tick = async () => {
      const { data } = await client.GET("/api/v1/store/me/wallet/top-ups/{token}", { params: { path: { token } } });
      if (data?.lot_status === "pending" && !data.failed && tries++ < 15) {
        timer = setTimeout(tick, 2000);
        return;
      }
      if (data?.lot_status === "active") setLanded(data.amount);
      else toast(w.topUpFailed, "error");
      setVersion((v) => v + 1);
      void reloadWallet();
    };
    void tick();
    return () => clearTimeout(timer);
  }, [toast, w.topUpFailed, reloadWallet]);

  if (failed)
    return (
      <LoadFailed
        d={d.error}
        onRetry={() => {
          setFailed(false);
          reload();
        }}
      />
    );
  if (!summary || rows === null) return <Skeleton shape="rows" lang={lang} />;
  if (!summary.enabled) return <EmptyState icon="wallet" title={w.walletOff} text={w.walletOffText} action={null} />;
  // A top-up that landed gets its moment, as in the app: the mark, the news, what changed, then the way on.
  if (landed)
    return (
      <section className="panel okscreen" aria-live="polite">
        <SuccessMark label={d.common.paymentSuccess} />
        <p className="eyebrow">{w.wallet}</p>
        <h3 className="h-lg" tabIndex={-1} ref={(el) => el?.focus()}>
          <Rich text={w.topUpTitle} />
        </h3>
        <p className="lede">{t(w.topUpText, { amount: money(landed, lang) })}</p>
        <ul className="ledger">
          <li>
            <span>{w.topUpAdded}</span>
            <span className="price">{money(landed, lang)}</span>
          </li>
          <li>
            <span>{w.topUpBalance}</span>
            <span className="price">{money(summary.balance, lang)}</span>
          </li>
        </ul>
        <div className="okscreen__btns">
          <button type="button" className="btn btn--block" onClick={() => setLanded("")}>
            {w.topUpBack}
          </button>
          <Link className="link" href={`/${lang}/shop`}>
            {d.bag.explore}
          </Link>
        </div>
      </section>
    );

  const date = (iso: string) => new Date(iso).toLocaleDateString(lang === "ar" ? "ar-QA-u-nu-latn" : "en-GB");
  const sources = Object.entries(summary.by_source).filter(([, v]) => Number(v) > 0);
  const own = Number(summary.by_source.refund ?? 0) + Number(summary.by_source.top_up ?? 0); // can be paid back
  const payBack = async () => {
    setBusy(true);
    const { data, error } = await client.POST("/api/v1/store/me/wallet/pay-back");
    setBusy(false);
    if (!data) return toast(messageOf(error, d.bag.failed), "error");
    toast(t(w.payBackAsked, { amount: money(data.amount, lang) }));
  };
  const kinds: [Kind, string][] = [
    ["", w.walletAll],
    ["added", w.walletAdded],
    ["spent", w.walletSpent],
    ["refunds", w.walletRefunds],
    ...(summary.top_ups_enabled ? ([["top_ups", w.walletTopUps]] as [Kind, string][]) : []),
  ];

  return (
    <div className="split">
      <div className="stack">
        <section className="panel panel--club on-dark">
          <h3 className="h-lg">{money(summary.balance, lang)}</h3>
          {sources.length > 0 && (
            <ul className="ledger">
              {sources.map(([source, value]) => (
                <li key={source}>
                  <span>{w.walletSources[source as keyof typeof w.walletSources] ?? source}</span>
                  <span className="price">{money(value, lang)}</span>
                </li>
              ))}
            </ul>
          )}
          {Number(summary.expiring_amount) > 0 && summary.expiring_on && (
            <p className="notice">
              {t(w.walletExpiring, { amount: money(summary.expiring_amount, lang), date: date(summary.expiring_on) })}
            </p>
          )}
          <p className="note">{w.walletHow}</p>
          {Number(summary.min_use) > 0 && (
            <p className="note">{t(w.walletMinUse, { amount: money(summary.min_use, lang) })}</p>
          )}
          {summary.top_ups_enabled && Number(summary.bonus_percent) > 0 && (
            <p className="note">
              {t(w.walletBonus, { percent: String(Number(summary.bonus_percent)), days: String(summary.bonus_days) })}
            </p>
          )}
          {own > 0 && (
            <p className="note">
              {t(w.payBackNote, { amount: money(own, lang) })}{" "}
              <button type="button" className="textbtn" disabled={busy} onClick={() => void payBack()}>
                {w.payBack}
              </button>
            </p>
          )}
          <p className="note">
            <Link href={`/${lang}/terms`}>{w.walletTerms}</Link>
          </p>
        </section>

        <form
          className="panel"
          onSubmit={async (e) => {
            e.preventDefault();
            const el = e.currentTarget;
            const code = String(new FormData(el).get("wallet_code") ?? "").trim();
            if (!code) return setCodeError(w.walletCodeMissing);
            setBusy(true);
            const { data, error } = await client.POST("/api/v1/store/me/wallet/redeem", { body: { code } });
            setBusy(false);
            if (!data) return setCodeError(messageOf(error, d.bag.failed));
            setCodeError("");
            el.reset();
            toast(w.walletCodeAdded);
            reload();
          }}
        >
          <h3>{w.walletAddCode}</h3>
          <Field
            id="wallet_code"
            label={w.walletCode}
            help={w.walletCodeHelp}
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            error={codeError}
          />
          <button className="btn btn--ghost btn--block" type="submit" disabled={busy} aria-busy={busy}>
            {w.walletAddCodeButton}
          </button>
        </form>

        {summary.top_ups_enabled && <TopUp lang={lang} d={d} summary={summary} />}
      </div>

      <section className="panel">
        <div className="pagehead__row" style={{ alignItems: "center" }}>
          <h3>{w.walletHistory}</h3>
          <button
            type="button"
            className="textbtn"
            onClick={async () => {
              const { data } = await client.GET("/api/v1/store/me/wallet/statement.csv", { parseAs: "blob" });
              if (!data) return toast(d.bag.failed, "error");
              const url = URL.createObjectURL(data as Blob);
              Object.assign(document.createElement("a"), {
                href: url,
                download: "primzee-wallet-statement.csv",
              }).click();
              URL.revokeObjectURL(url);
            }}
          >
            <Icon name="arrow" size={14} /> {w.walletStatement}
          </button>
        </div>
        <div className="chips" role="group" aria-label={w.walletFilter} style={{ margin: "12px 0" }}>
          {kinds.map(([value, label]) => (
            <button
              type="button"
              key={value}
              className="chip"
              aria-pressed={kind === value}
              onClick={() => setKind(value)}
            >
              {label}
            </button>
          ))}
        </div>
        {rows.length ? (
          <ul className="ledger">
            {rows.map((r) => (
              <li key={r.reference}>
                <span>
                  <b>{w.walletEntries[r.entry_type as keyof typeof w.walletEntries] ?? r.entry_type}</b>
                  <small className="muted dots">
                    <bdi>{r.reference}</bdi>
                    <bdi>{date(r.created_at)}</bdi>
                    {r.order_number && <span className="nowrap">{r.order_number}</span>}
                    {r.note && <span>{r.note}</span>}
                    {r.expires_on && Number(r.amount) > 0 && (
                      <span>{t(w.walletExpires, { date: date(r.expires_on) })}</span>
                    )}
                  </small>
                </span>
                <span className={`price${Number(r.amount) < 0 ? " is-minus" : ""}`}>
                  {signed(Number(r.amount) > 0 ? "+" : "−", money(Math.abs(Number(r.amount)), lang), lang)}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="note">{w.walletNone}</p>
        )}
      </section>
    </div>
  );
}

/** Add money by card (only shown once PRIMZEE switches top-ups on). */
function TopUp({ lang, d, summary }: { lang: Locale; d: Strings; summary: Summary }) {
  const w = d.account;
  const [amount, setAmount] = useState(summary.top_up_amounts[0] ?? Number(summary.top_up_min));
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useReturned(() => setBusy(false));
  return (
    <form
      className="panel"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        const { data, error: err } = await client.POST("/api/v1/store/me/wallet/top-ups", {
          body: {
            amount: String(amount),
            payment_method: "card",
            return_url: `${location.origin}/${lang}/account?tab=wallet`,
          },
        });
        if (!data) {
          setBusy(false);
          return setError(messageOf(err, d.bag.failed));
        }
        try {
          sessionStorage.setItem(TOP_UP_KEY, data.top_up_token);
        } catch {
          /* private mode: the balance still updates when the payment lands */
        }
        location.assign(data.redirect_url);
      }}
    >
      <h3>{w.topUp}</h3>
      <div className="chips" role="radiogroup" aria-label={w.topUpAmount}>
        {summary.top_up_amounts.map((a) => (
          <label className="chip" key={a}>
            <input
              type="radio"
              className="sr-only"
              name="top_up"
              checked={amount === a}
              onChange={() => setAmount(a)}
            />
            {money(a, lang)}
          </label>
        ))}
      </div>
      <Field
        id="top_up_amount"
        label={w.topUpOther}
        type="number"
        inputMode="decimal"
        step="0.01"
        min={Number(summary.top_up_min)}
        max={Number(summary.top_up_max)}
        value={amount}
        onChange={(e) => setAmount(Number(e.target.value))}
        help={t(w.topUpRange, { min: money(summary.top_up_min, lang), max: money(summary.top_up_max, lang) })}
        error={error}
      />
      <button className="btn btn--block" type="submit" disabled={busy || !(amount > 0)} aria-busy={busy}>
        <Icon name="lock" size={16} /> {t(w.topUpPay, { amount: money(Math.max(amount, 0), lang) })}
      </button>
    </form>
  );
}
