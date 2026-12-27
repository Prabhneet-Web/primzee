"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import type { Dictionary } from "@/app/[lang]/dictionaries";
import { useShop } from "@/components/providers";
import { EmptyState, Icon, LoadFailed } from "@/components/ui";
import type { Locale } from "@/lib/api";
import type { components } from "@/lib/api-schema";
import { client } from "@/lib/client";
import { money, signed, t } from "@/lib/format";
import { Skeleton } from "@/components/Skeleton";

type Summary = components["schemas"]["Rewards"];
type Strings = Pick<Dictionary, "account" | "error">;

/** Points (what they're worth, what's been earned and spent), the tier ladder, and the shopper's referral code. */
export function Rewards({ lang, d }: { lang: Locale; d: Strings }) {
  const { toast } = useShop();
  const a = d.account;
  const [r, setR] = useState<Summary | null | "failed">(null);
  const load = () =>
    client.GET("/api/v1/store/me/rewards").then(
      ({ data }) => setR(data ?? "failed"),
      () => setR("failed"),
    );
  useEffect(() => {
    void load();
  }, []);

  if (r === "failed")
    return (
      <LoadFailed
        d={d.error}
        onRetry={() => {
          setR(null);
          void load();
        }}
      />
    );
  if (!r) return <Skeleton shape="rows" lang={lang} />;
  if (!r.enabled) return <EmptyState icon="star" title={a.rewardsOff} text={a.rewardsOffText} action={null} />;

  const n = (x: number) => x.toLocaleString(lang);
  const date = (iso: string) => new Date(iso).toLocaleDateString(lang === "ar" ? "ar-QA-u-nu-latn" : "en-GB");
  const day = (iso: string) => date(`${iso}T12:00:00`); // a calendar day: midday, so no time zone shifts it
  const next = r.next_tier;
  const progress = next ? Math.min(100, (Number(r.spend_12m) / Number(next.min_spend_12m)) * 100) : 100;
  const offer = r.referral
    ? r.referral.offer_type === "percentage"
      ? t(a.referOfferPercent, { v: Number(r.referral.offer_value) })
      : r.referral.offer_type === "fixed_amount"
        ? t(a.referOfferFixed, { amount: money(r.referral.offer_value, lang) })
        : a.referOfferShipping
    : "";
  const link = r.referral ? `${location.origin}/${lang}?ref=${r.referral.code}` : "";
  const shareText = r.referral ? t(a.referShareText, { offer, link }) : "";

  return (
    <div className="split">
      <div className="stack">
        <section className="panel panel--club on-dark">
          {r.tier && <p className="eyebrow">{r.tier.tier_name}</p>}
          <h3 className="h-lg">{t(a.pointsBalance, { n: n(r.balance) })}</h3>
          <p className="lede">
            {t(a.pointsWorth, { value: money(r.balance_value, lang) })} ·{" "}
            {t(a.pointsEarnRate, { n: r.points_per_qar * Number(r.tier?.earn_multiplier ?? 1) })}
          </p>
          {next && (
            <>
              <div
                className="meter"
                role="progressbar"
                aria-label={t(a.tierProgress, { tier: next.tier_name })}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={Math.round(progress)}
              >
                <i style={{ width: `${progress}%` }} />
              </div>
              <p className="note">
                {t(a.tierNext, {
                  amount: money(Number(next.min_spend_12m) - Number(r.spend_12m), lang),
                  tier: next.tier_name,
                })}
              </p>
            </>
          )}
          {r.tier && r.tier.benefits.length > 0 && (
            <ul className="assure">
              {r.tier.benefits.map((b) => (
                <li key={b}>
                  <Icon name="check" /> {b}
                </li>
              ))}
            </ul>
          )}
          {r.expires_on && <p className="note">{t(a.pointsExpire, { date: day(r.expires_on) })}</p>}
          <p className="note">{t(a.pointsHow, { min: n(r.min_redeem) })}</p>
          <p className="note">
            <Link href={`/${lang}/terms`}>{a.walletTerms}</Link>
          </p>
          {r.pending.length > 0 && (
            <>
              <h4 className="panel__sub">{a.pointsComing}</h4>
              <ul className="ledger">
                {r.pending.map((p) => {
                  const [before, after] = t(a.pointsComingRow, { points: n(p.points) }).split("{order}");
                  return (
                    <li key={p.order_number}>
                      <span>
                        <b>
                          {before}
                          <span className="nowrap">{p.order_number}</span>
                          {after}
                        </b>
                        <small className="muted">
                          {p.on ? t(a.pointsComingOn, { date: day(p.on) }) : a.pointsComingReturn}
                        </small>
                      </span>
                      <span className="price">+{n(p.points)}</span>
                    </li>
                  );
                })}
              </ul>
            </>
          )}
        </section>

        {r.referral && (
          <section className="panel">
            <p className="eyebrow">{a.referTitle}</p>
            <h3>{t(a.referLede, { offer, points: n(r.referral.reward_points) })}</h3>
            <p className="refcode" aria-label={a.referCodeLabel}>
              {r.referral.code}
            </p>
            <div className="stack" style={{ maxWidth: 360 }}>
              <button
                type="button"
                className="btn"
                onClick={async () => {
                  if (navigator.share) {
                    try {
                      return await navigator.share({ text: shareText });
                    } catch {
                      return; // closed the share sheet
                    }
                  }
                  await navigator.clipboard?.writeText(shareText);
                  toast(a.referCopied);
                }}
              >
                {a.referShare}
              </button>
              <a
                className="btn btn--ghost"
                href={`https://wa.me/?text=${encodeURIComponent(shareText)}`}
                target="_blank"
                rel="noopener"
              >
                <Icon name="chat" size={16} /> {a.referWhatsApp}
              </a>
            </div>
            <p className="note">{t(a.referFriends, { n: n(r.referral.friends) })}</p>
          </section>
        )}
      </div>

      <section className="panel">
        <h3>{a.pointsHistory}</h3>
        {r.history.length ? (
          <ul className="ledger">
            {r.history.map((h, i) => (
              <li key={i}>
                <span>
                  <b>{a.pointsTypes[h.entry_type as keyof typeof a.pointsTypes] ?? h.entry_type}</b>
                  <small className="muted dots">
                    <span>{date(h.created_at)}</span>
                    {h.note && <span>{h.note}</span>}
                  </small>
                </span>
                <span className={`price${h.points < 0 ? " is-minus" : ""}`}>
                  {signed(h.points > 0 ? "+" : "−", n(Math.abs(h.points)), lang)}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="note">{a.pointsNone}</p>
        )}
        {r.tiers.length > 0 && (
          <>
            <h4 className="panel__sub">{a.tiersTitle}</h4>
            <ul className="ledger">
              {r.tiers.map((tier) => (
                <li key={tier.tier_name} aria-current={tier.tier_name === r.tier?.tier_name ? "true" : undefined}>
                  <span>
                    <b>{tier.tier_name}</b>
                    <small className="muted">
                      {Number(tier.min_spend_12m) ? t(a.tierFrom, { amount: money(tier.min_spend_12m, lang) }) : ""}
                      {Number(tier.earn_multiplier) > 1
                        ? ` · ${t(a.tierMultiplier, { x: Number(tier.earn_multiplier) })}`
                        : ""}
                    </small>
                  </span>
                </li>
              ))}
            </ul>
          </>
        )}
      </section>
    </div>
  );
}
