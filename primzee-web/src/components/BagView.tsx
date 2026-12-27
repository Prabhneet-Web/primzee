"use client";

import Link from "next/link";
import type { CSSProperties, ReactNode } from "react";

import type { Dictionary } from "@/app/[lang]/dictionaries";
import type { Locale } from "@/lib/api";
import { cartToken } from "@/lib/client";
import { deliveryLine, paymentList } from "@/lib/delivery";
import { money, signed, t } from "@/lib/format";

import { LineItem, ToCheckout, useCommerce, WalletNote } from "./commerce";
import { EmptyState, Icon, LoadFailed, Rich } from "./ui";
import { Skeleton } from "@/components/Skeleton";

const onPhoneBar = () => {
  document.body.classList.add("has-bagbar");
  return () => document.body.classList.remove("has-bagbar");
};

export function BagView({
  lang,
  d,
  crumbs,
  offerCode = "",
}: {
  lang: Locale;
  d: Pick<Dictionary, "bag" | "pdp" | "home" | "checkout" | "error">;
  crumbs: ReactNode;
  /** The home page's welcome-offer code (Settings), suggested while no code is on the bag. */
  offerCode?: string;
}) {
  const { me, bag, lost, refreshMe, reloadBag, update, remove } = useCommerce();
  const b = d.bag;
  // A guest without a cart token has no bag to load: that's empty, not loading.
  const loading = bag === null && (me === undefined || lost.me || Boolean(me) || Boolean(cartToken.get()));
  const n = bag?.item_count ?? 0;
  const threshold = Number(bag?.free_shipping_from ?? 0);
  const left = threshold - Number(bag?.subtotal ?? 0) + Number(bag?.discount ?? 0);
  const delivery = bag ? deliveryLine(d, lang, bag.shipping_options, bag.free_shipping_from) : null;

  return (
    <>
      <section className="pagehead wrap">
        {crumbs}
        <div className="pagehead__row">
          <h1 className="h-lg" id="bag-title" tabIndex={-1}>
            <Rich text={b.heading} />
          </h1>
          {n > 0 && <p className="muted">{n === 1 ? b.piece : t(b.pieces, { n })}</p>}
        </div>
      </section>
      {loading && (lost.me || lost.bag) ? (
        <div className="wrap section-sm">
          <LoadFailed d={d.error} onRetry={() => void (lost.me ? refreshMe() : reloadBag())} />
        </div>
      ) : loading ? (
        <Skeleton shape="bag" lang={lang} />
      ) : !bag?.lines.length ? (
        <div className="wrap section-sm">
          <EmptyState
            icon="bag"
            as="h2"
            title={b.empty}
            text={b.emptyText}
            action={
              <Link className="btn btn--ghost" href={`/${lang}/shop`}>
                {b.explore} <Icon name="arrow" size={16} />
              </Link>
            }
          />
        </div>
      ) : (
        <div className="wrap split bagpage section-sm">
          <div>
            <div className="lines">
              {bag.lines.map((line) => (
                <LineItem key={line.line_key} lang={lang} d={b} line={line} update={update} remove={remove} />
              ))}
            </div>
            <Link className="link" style={{ marginTop: 22 }} href={`/${lang}/shop`}>
              <Icon name="arrow" size={14} className="flip" /> {b.continue}
            </Link>
          </div>
          <aside className="summary">
            <h2>{b.summary}</h2>
            {threshold > 0 && (
              <>
                <p className="note">{left > 0 ? t(b.freeFrom, { amount: money(left, lang) }) : b.freeNow}</p>
                <span className="freebar" aria-hidden="true">
                  <i style={{ transform: `scaleX(${Math.min(1, 1 - left / threshold)})` } as CSSProperties} />
                </span>
              </>
            )}
            <div className="sumrow">
              <span>{b.subtotal}</span>
              <span className="price">{money(bag.subtotal, lang)}</span>
            </div>
            {Number(bag.discount) > 0 && (
              <div className="sumrow">
                <span>{bag.coupon_code}</span>
                <span className="price">{signed("−", money(bag.discount, lang), lang)}</span>
              </div>
            )}
            <div className="sumrow">
              <span>{d.checkout.shipping}</span>
              <span className="muted">{b.deliveryAtCheckout}</span>
            </div>
            <div className="sumrow sumrow--total">
              <span>{b.estimated}</span>
              <span className="price">{money(Number(bag.subtotal) - Number(bag.discount), lang)}</span>
            </div>
            <WalletNote lang={lang} d={b} />
            {/* On a phone it stays at the thumb (globals.css); messages stand above it. */}
            <div className="bagpage__go" ref={onPhoneBar}>
              <ToCheckout lang={lang} d={b} lines={bag.lines} />
            </div>
            <ul className="assure">
              {delivery && (
                <li>
                  <Icon name="truck" /> {delivery}
                </li>
              )}
              <li>
                <Icon name="shield" />{" "}
                {t(d.pdp.secure, {
                  methods: paymentList(
                    d,
                    lang,
                    bag.payment_methods.filter((m) => m !== "cash_on_delivery" || bag.cod_available),
                  ),
                })}
              </li>
            </ul>
            {!bag.coupon_code && offerCode && (
              <p className="note" style={{ marginTop: 18 }}>
                {t(d.home.codeUse, { code: offerCode })}
              </p>
            )}
          </aside>
        </div>
      )}
    </>
  );
}
