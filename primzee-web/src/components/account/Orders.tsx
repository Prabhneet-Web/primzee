"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import type { Dictionary } from "@/app/[lang]/dictionaries";
import { ItemPic } from "@/components/illustrations";
import { Skeleton } from "@/components/Skeleton";
import { EmptyState, Icon, LoadFailed } from "@/components/ui";
import type { Locale } from "@/lib/api";
import { client, type Order } from "@/lib/client";
import { money, t } from "@/lib/format";

type Strings = Pick<Dictionary, "account" | "order" | "bag" | "error">;
/** What an order's state asks of her: nothing left to come, something wrong, or on its way through. */
const TONE: Record<string, string> = {
  delivered: " is-ok",
  cancelled: " is-off",
  returned: " is-off",
  partially_returned: " is-off",
  payment_failed: " is-bad",
  pending_payment: " is-bad",
};

/** Every order, newest first: what was in it, where it is now and what it cost; the whole card opens it. */
export function Orders({ lang, d }: { lang: Locale; d: Strings }) {
  const [orders, setOrders] = useState<Order[] | null | "failed">(null);
  const load = () =>
    client.GET("/api/v1/store/orders").then(
      ({ data }) => setOrders(data ?? "failed"),
      () => setOrders("failed"),
    );
  useEffect(() => {
    void load();
  }, []);
  if (orders === "failed")
    return (
      <LoadFailed
        d={d.error}
        onRetry={() => {
          setOrders(null);
          void load();
        }}
      />
    );
  if (orders === null) return <Skeleton shape="rows" lang={lang} />;
  if (!orders.length)
    return (
      <EmptyState
        icon="box"
        title={d.order.none}
        text={d.order.noneText}
        action={
          <Link className="btn" href={`/${lang}/shop`}>
            {d.bag.explore}
          </Link>
        }
      />
    );
  return (
    <ul className="ocards">
      {orders.map((o) => {
        const [first, ...rest] = o.items;
        const coming = !TONE[o.order_status];
        const locale = lang === "ar" ? "ar-QA-u-nu-latn" : "en-GB";
        return (
          <li className={`ocard${coming ? " is-coming" : ""}`} key={o.order_number}>
            <span className="ocard__pic" aria-hidden="true">
              {first && <ItemPic kind={first.product_kind} hex={first.color_hex} image={first.image_url} size={72} />}
              {rest.length > 0 && <b>+{rest.length}</b>}
            </span>
            <div className="ocard__what">
              <p className={`ocard__state${TONE[o.order_status] ?? ""}`}>
                {d.order.status[o.order_status as keyof typeof d.order.status] ?? o.order_status}
              </p>
              <h3>
                {o.items
                  .map((i) => (i.quantity > 1 ? `${i.product_name}\u00a0×\u00a0${i.quantity}` : i.product_name))
                  .join(lang === "ar" ? "، " : ", ")}
              </h3>
              <p className="muted dots">
                <span>
                  {new Date(o.placed_at).toLocaleDateString(locale, {
                    day: "numeric",
                    month: "long",
                    year: "numeric",
                  })}
                </span>
                <bdi>{o.order_number}</bdi>
              </p>
              {coming && o.promised_by && (
                <p className="ocard__when">
                  {t(d.order.arrivesBy, {
                    date: new Date(`${o.promised_by}T12:00:00`).toLocaleDateString(locale, {
                      weekday: "short",
                      day: "numeric",
                      month: "short",
                    }),
                  })}
                </p>
              )}
            </div>
            <span className="price">{money(o.total, lang)}</span>
            <Link
              className="ocard__open"
              href={`/${lang}/account/orders/${o.order_number}`}
              aria-label={`${d.account.viewOrder} ${o.order_number}`}
            >
              {d.account.viewOrder} <Icon name="arrow" size={16} />
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
