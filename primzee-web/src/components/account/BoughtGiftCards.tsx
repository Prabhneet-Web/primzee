"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import type { Dictionary } from "@/app/[lang]/dictionaries";
import { GiftCode } from "@/components/giftcards/GiftCards";
import { Skeleton } from "@/components/Skeleton";
import { EmptyState, LoadFailed } from "@/components/ui";
import type { Locale } from "@/lib/api";
import type { components } from "@/lib/api-schema";
import { client } from "@/lib/client";
import { money, t } from "@/lib/format";

type Card = components["schemas"]["BoughtCard"];
type Strings = Pick<Dictionary, "account" | "gift" | "error">;

/** The gift cards this shopper bought, each with its code to pass on, what's left on it and whether it was emailed. */
export function BoughtGiftCards({ lang, d }: { lang: Locale; d: Strings }) {
  const a = d.account;
  const [cards, setCards] = useState<Card[] | null>(null);
  const [failed, setFailed] = useState(false);
  const load = () =>
    client.GET("/api/v1/store/me/gift-cards").then(
      ({ data }) => (data ? setCards(data) : setFailed(true)),
      () => setFailed(true),
    );
  useEffect(() => {
    void load();
  }, []);

  const day = (value: string) =>
    new Date(`${value.slice(0, 10)}T12:00:00`).toLocaleDateString(lang === "ar" ? "ar-QA-u-nu-latn" : "en-GB", {
      day: "numeric",
      month: "long",
      year: "numeric",
    });
  const ended: Record<string, string> = { used_up: a.giftCardUsedUp, expired: a.giftCardExpired, void: a.giftCardVoid };

  if (failed)
    return (
      <LoadFailed
        d={d.error}
        onRetry={() => {
          setFailed(false);
          void load();
        }}
      />
    );
  if (cards === null) return <Skeleton shape="rows" lang={lang} />;
  if (!cards.length)
    return (
      <EmptyState
        eyebrow={a.giftCards}
        title={a.giftCardsEmpty}
        text={a.giftCardsEmptyText}
        action={
          <Link className="btn btn--ghost" href={`/${lang}/gift-cards`}>
            {a.giftCardsBuy}
          </Link>
        }
      />
    );
  return (
    <div className="orders">
      {cards.map((card) => (
        <div className="orow orow--gift" key={card.code}>
          <div>
            <p className="eyebrow">
              {t(a.giftCardFor, { name: card.recipient_name })} · {day(card.created_at)}
            </p>
            <h2 className="price">{money(card.initial_amount, lang)}</h2>
            <p className="note">
              {[
                card.state === "active" &&
                  t(a.giftCardLeft, {
                    amount: money(card.balance_amount, lang),
                    total: money(card.initial_amount, lang),
                  }),
                card.state === "active" && card.expires_on && t(a.giftCardValid, { date: day(card.expires_on) }),
                card.recipient_email &&
                  (card.sent
                    ? t(a.giftCardEmailed, { email: card.recipient_email })
                    : t(a.giftCardEmailOn, { email: card.recipient_email, date: day(card.send_on) })),
              ]
                .filter(Boolean)
                .join(" · ")}
            </p>
          </div>
          {card.state === "active" ? (
            <GiftCode
              code={card.code}
              amount={card.balance_amount}
              expiresOn={card.expires_on}
              lang={lang}
              g={d.gift}
            />
          ) : (
            <span className="tag">{ended[card.state] ?? card.state}</span>
          )}
        </div>
      ))}
    </div>
  );
}
