"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";

import type { Dictionary } from "@/app/[lang]/dictionaries";
import { useCommerce } from "@/components/commerce";
import { Field } from "@/components/Field";
import { useShop } from "@/components/providers";
import { BoughtGiftCards } from "@/components/account/BoughtGiftCards";
import { Prescriptions } from "@/components/account/Prescriptions";
import { Reminders } from "@/components/account/Reminders";
import { Rewards } from "@/components/account/Rewards";
import { Wallet } from "@/components/account/Wallet";
import { Reorders } from "@/components/account/Reorders";
import { appleToken, googleButton, PhoneCode, SignIn, useSignInWays } from "@/components/SignIn";
import { EmptyState, Icon, LoadFailed, Perks, plain } from "@/components/ui";
import type { Locale } from "@/lib/api";
import type { components } from "@/lib/api-schema";
import { client, messageOf, type Order } from "@/lib/client";
import { money, t } from "@/lib/format";
import { Skeleton } from "@/components/Skeleton";

type Strings = Pick<Dictionary, "account" | "order" | "bag" | "checkout" | "common" | "pdp" | "error" | "gift">;
type Tab =
  | "orders"
  | "wallet"
  | "rewards"
  | "gift-cards"
  | "addresses"
  | "prescriptions"
  | "reorders"
  | "reminders"
  | "profile"
  | "privacy";
const TABS: Tab[] = [
  "orders",
  "wallet",
  "rewards",
  "gift-cards",
  "addresses",
  "prescriptions",
  "reorders",
  "reminders",
  "profile",
  "privacy",
];

/** The wallet and points at a glance, above the tabs; each opens its tab. */
function AccountStrip({ lang, d, open }: { lang: Locale; d: Strings; open: (tab: Tab) => void }) {
  const a = d.account;
  const { wallet } = useCommerce();
  const [points, setPoints] = useState<{ balance: number; value: string; soon: string | null } | null>(null);
  useEffect(() => {
    let alive = true;
    void client.GET("/api/v1/store/me/rewards").then(
      ({ data }) =>
        alive &&
        setPoints(
          data?.enabled
            ? {
                balance: data.balance,
                value: data.balance_value,
                // only worth a warning in the last 30 days
                soon:
                  data.expires_on && new Date(`${data.expires_on}T12:00:00`).getTime() - Date.now() < 30 * 864e5
                    ? data.expires_on
                    : null,
              }
            : null,
        ),
    );
    return () => {
      alive = false;
    };
  }, []);
  if (!wallet && points === null) return null;
  const locale = lang === "ar" ? "ar-QA-u-nu-latn" : "en-GB";
  const soon = wallet && Number(wallet.expiring_amount) > 0 && wallet.expiring_on;
  return (
    <div className="acct-strip" role="group" aria-label={a.atAGlance}>
      {wallet && (
        <button type="button" onClick={() => open("wallet")}>
          <span className="eyebrow">{a.wallet}</span>
          <b className="price">{money(wallet.balance, lang)}</b>
          {soon && (
            <small className="is-warn">
              {t(a.walletSoon, {
                amount: money(wallet.expiring_amount, lang),
                date: new Date(wallet.expiring_on ?? "").toLocaleDateString(locale, { day: "numeric", month: "short" }),
              })}
            </small>
          )}
        </button>
      )}
      {points !== null && (
        <button type="button" onClick={() => open("rewards")}>
          <span className="eyebrow">{a.rewards}</span>
          <b className="price">{points.balance.toLocaleString(locale)}</b>
          <small>{t(a.pointsWorthShort, { value: money(points.value, lang) })}</small>
          {points.soon && (
            <small className="is-warn">
              {t(a.pointsSoon, {
                date: new Date(`${points.soon}T12:00:00`).toLocaleDateString(locale, {
                  day: "numeric",
                  month: "short",
                }),
              })}
            </small>
          )}
        </button>
      )}
    </div>
  );
}

export function AccountView({ lang, d }: { lang: Locale; d: Strings }) {
  const { me, signOut } = useCommerce();
  const ways = useSignInWays(d.account, lang);
  // ?tab=reminders (from a reminder email) opens that tab; read once, in the browser.
  const [tab, setTab] = useState<Tab>(() => {
    const asked = typeof window === "undefined" ? null : new URLSearchParams(location.search).get("tab");
    return TABS.includes(asked as Tab) ? (asked as Tab) : "orders";
  });
  const a = d.account;

  if (me === undefined) return <Skeleton shape="page" lang={lang} />;
  if (me === null)
    return (
      <div className="wrap acct section-sm">
        <section className="panel">
          <h2>{a.signInTitle}</h2>
          <p className="note" style={{ marginBottom: 20 }}>
            {ways}
          </p>
          {/* After signing in, stay on the tab a link asked for (?tab=wallet from an email). */}
          <SignIn lang={lang} d={a} failed={d.bag.failed} onDone={() => undefined} />
        </section>
        <Perks
          title={a.whyTitle}
          items={[
            { icon: "truck", title: a.whyOrders, text: a.whyOrdersText },
            { icon: "bag", title: a.whyReorder, text: a.whyReorderText },
            { icon: "pin", title: a.whySaved, text: a.whySavedText },
            { icon: "eye", title: a.whyTrack, text: a.whyTrackText, href: `/${lang}/track` },
          ]}
        />
      </div>
    );

  const tabs: [Tab, string][] = [
    ["orders", a.orders],
    ["wallet", a.wallet],
    ["rewards", a.rewards],
    ["gift-cards", a.giftCards],
    ["addresses", a.addresses],
    ["prescriptions", a.prescriptions],
    ["reorders", a.reorders],
    ["reminders", a.reminders],
    ["profile", a.profile],
    ["privacy", a.privacy],
  ];
  return (
    <div className="wrap section-sm">
      <p className="lede" style={{ marginBottom: 24 }}>
        {a.welcome.replace("{name}", me.first_name ? `, ${me.first_name}` : "")}
      </p>
      <AccountStrip
        lang={lang}
        d={d}
        open={(value) => {
          setTab(value);
          document.getElementById(`tab-${value}`)?.focus();
        }}
      />
      <div
        className="seg seg--tabs"
        role="tablist"
        aria-label={plain(a.title)}
        onKeyDown={(e) => {
          // WAI-ARIA tabs: arrows move between tabs (mirrored in RTL), Home/End jump to the ends.
          const i = tabs.findIndex(([v]) => v === tab);
          const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
          const rtl = getComputedStyle(e.currentTarget).direction === "rtl";
          const next =
            e.key === "Home" ? 0 : e.key === "End" ? tabs.length - 1 : step ? i + (rtl ? -step : step) : null;
          if (next === null) return;
          e.preventDefault();
          const [value] = tabs[(next + tabs.length) % tabs.length];
          setTab(value);
          document.getElementById(`tab-${value}`)?.focus();
        }}
      >
        {tabs.map(([value, label]) => (
          <button
            key={value}
            id={`tab-${value}`}
            type="button"
            role="tab"
            aria-selected={tab === value}
            aria-controls="account-panel"
            tabIndex={tab === value ? 0 : -1}
            onClick={(e) => {
              setTab(value);
              e.currentTarget.scrollIntoView({ block: "nearest", inline: "nearest" }); // phones: bring it fully into view
            }}
          >
            {label}
          </button>
        ))}
      </div>
      <div id="account-panel" role="tabpanel" aria-labelledby={`tab-${tab}`} style={{ marginTop: 32 }}>
        {tab === "orders" && <Orders lang={lang} d={d} />}
        {tab === "wallet" && <Wallet lang={lang} d={d} />}
        {tab === "rewards" && <Rewards lang={lang} d={d} />}
        {tab === "gift-cards" && <BoughtGiftCards lang={lang} d={d} />}
        {tab === "addresses" && <Addresses d={d} />}
        {tab === "prescriptions" && <Prescriptions d={d} />}
        {tab === "reorders" && <Reorders lang={lang} d={d} />}
        {tab === "reminders" && <Reminders lang={lang} d={d} />}
        {tab === "profile" && <Profile lang={lang} d={d} />}
        {tab === "privacy" && <Privacy lang={lang} d={d} />}
      </div>
      <div className="stack" style={{ maxWidth: 360 }}>
        <Link className="btn btn--ghost" href={`/${lang}/wishlist`}>
          <Icon name="heart" size={16} /> {a.wishlist}
        </Link>
        <button type="button" className="textbtn" onClick={() => signOut()}>
          {a.signOut}
        </button>
        <button type="button" className="textbtn" onClick={() => signOut(true)}>
          {a.signOutAll}
        </button>
      </div>
    </div>
  );
}

function Orders({ lang, d }: { lang: Locale; d: Strings }) {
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
        eyebrow={d.order.none}
        title={d.order.none}
        text={d.order.noneText}
        action={
          <Link className="btn btn--ghost" href={`/${lang}/shop`}>
            {d.bag.explore}
          </Link>
        }
      />
    );
  return (
    <div className="orders">
      {orders.map((o) => (
        <div className="orow" key={o.order_number}>
          <div>
            <p className="eyebrow">{o.order_number}</p>
            <h2>
              {new Date(o.placed_at).toLocaleDateString(lang === "ar" ? "ar-QA-u-nu-latn" : "en-GB", {
                day: "numeric",
                month: "long",
                year: "numeric",
              })}
            </h2>
          </div>
          <p className="muted">
            {o.items.reduce((n, i) => n + i.quantity, 0)} ·{" "}
            {d.order.status[o.order_status as keyof typeof d.order.status] ?? o.order_status}
          </p>
          <span className="price">{money(o.total, lang)}</span>
          <Link className="btn btn--ghost" href={`/${lang}/account/orders/${o.order_number}`}>
            {d.order.reference}
          </Link>
        </div>
      ))}
    </div>
  );
}

type Address = components["schemas"]["SavedAddress"];
const ADDRESS_FIELDS = [
  "recipient_name",
  "phone_number",
  "zone_number",
  "street_number",
  "building_number",
  "unit_number",
  "city",
  "address_line",
] as const;

function Addresses({ d }: { d: Strings }) {
  const { toast } = useShop();
  const { me } = useCommerce(); // a new address starts as the shopper's own name and mobile
  const [list, setList] = useState<Address[] | null>(null);
  const [editing, setEditing] = useState<Address | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  const [failed, setFailed] = useState(false);
  const load = () =>
    client.GET("/api/v1/store/me/addresses").then(
      ({ data }) => (data ? (setFailed(false), setList(data)) : setFailed(true)),
      () => setFailed(true),
    );
  useEffect(() => {
    void load();
  }, []);
  const c = d.checkout;
  const a = d.account;
  const edit = (ad: Address | null) => {
    setEditing(ad);
    setError("");
    form.current?.scrollIntoView({ block: "nearest" });
    form.current?.querySelector<HTMLInputElement>("input")?.focus();
  };
  return (
    <div className="split">
      <div className="lines">
        {failed && <LoadFailed d={d.error} onRetry={() => void load()} />}
        {(list ?? []).map((ad) => (
          <div className="orow" key={ad.id}>
            <div>
              <p className="eyebrow">{ad.is_default_shipping ? a.default : ""}</p>
              <h2>{ad.recipient_name}</h2>
            </div>
            <p className="muted">
              {[
                ad.zone_number && `${c.zone} ${ad.zone_number}`,
                ad.street_number && `${c.street} ${ad.street_number}`,
                ad.building_number && `${c.building} ${ad.building_number}`,
                ad.unit_number && `${c.unit} ${ad.unit_number}`,
                ad.city,
              ]
                .filter(Boolean)
                .join(" · ")}{" "}
              · {ad.phone_number}
            </p>
            <button
              type="button"
              className="textbtn"
              aria-label={t(a.editAddressOf, { name: ad.recipient_name })}
              onClick={() => edit(ad)}
            >
              {a.editAddress}
            </button>
            {!ad.is_default_shipping && (
              <button
                type="button"
                className="textbtn"
                onClick={async () => {
                  await client.PATCH("/api/v1/store/me/addresses/{address_id}", {
                    params: { path: { address_id: ad.id } },
                    body: { is_default_shipping: true },
                  });
                  void load();
                }}
              >
                {d.account.makeDefault}
              </button>
            )}
            <button
              type="button"
              className="textbtn textbtn--danger"
              onClick={async () => {
                if (!confirm(a.removeAddressConfirm)) return;
                await client.DELETE("/api/v1/store/me/addresses/{address_id}", {
                  params: { path: { address_id: ad.id } },
                });
                if (editing?.id === ad.id) setEditing(null);
                void load();
              }}
            >
              {a.removeAddress}
            </button>
          </div>
        ))}
      </div>
      <form
        ref={form}
        key={editing?.id ?? "new"} // a fresh form (and its default values) for each address edited
        className="panel"
        onSubmit={async (e) => {
          e.preventDefault();
          const el = e.currentTarget;
          const f = new FormData(el);
          const body = Object.fromEntries(ADDRESS_FIELDS.map((k) => [k, String(f.get(k) ?? "").trim()])) as Record<
            (typeof ADDRESS_FIELDS)[number],
            string
          >;
          setBusy(true);
          const { error: err } = editing
            ? await client.PATCH("/api/v1/store/me/addresses/{address_id}", {
                params: { path: { address_id: editing.id } },
                body,
              })
            : await client.POST("/api/v1/store/me/addresses", { body: { ...body, is_default_shipping: false } });
          setBusy(false);
          if (err) return setError(messageOf(err, d.bag.failed));
          setError("");
          toast(editing ? a.addressSaved : a.addressAdded);
          if (editing) setEditing(null);
          else el.reset();
          void load();
        }}
      >
        <h2>{editing ? a.editAddress : a.addAddress}</h2>
        <Field
          id="recipient_name"
          label={c.recipient}
          required
          autoComplete="name"
          defaultValue={editing ? editing.recipient_name : [me?.first_name, me?.last_name].filter(Boolean).join(" ")}
        />
        <Field
          id="phone_number"
          label={c.phone}
          type="tel"
          required
          inputMode="tel"
          autoComplete="tel"
          defaultValue={editing ? editing.phone_number : (me?.phone_number ?? "")}
        />
        <div className="grid2">
          <Field id="zone_number" label={c.zone} inputMode="numeric" defaultValue={editing?.zone_number} />
          <Field id="street_number" label={c.street} inputMode="numeric" defaultValue={editing?.street_number} />
          <Field id="building_number" label={c.building} inputMode="numeric" defaultValue={editing?.building_number} />
          <Field id="unit_number" label={c.unit} defaultValue={editing?.unit_number} />
        </div>
        <Field id="city" label={c.city} required defaultValue={editing?.city ?? "Doha"} autoComplete="address-level2" />
        <Field
          id="address_line"
          label={c.addressLine}
          autoComplete="address-line1"
          defaultValue={editing?.address_line}
        />
        <p className="field__err" role="alert">
          {error}
        </p>
        <button className="btn btn--block" type="submit" disabled={busy} aria-busy={busy}>
          {editing ? a.saveAddress : a.addAddress}
        </button>
        {editing && (
          <button type="button" className="textbtn" onClick={() => edit(null)}>
            {a.cancelEdit}
          </button>
        )}
      </form>
    </div>
  );
}

function Profile({ lang, d }: { lang: Locale; d: Strings }) {
  const { me, refreshMe } = useCommerce();
  const { toast } = useShop();
  const [verifying, setVerifying] = useState(false);
  if (!me) return null;
  const a = d.account;
  return (
    <div className="split">
      <form
        className="panel"
        onSubmit={async (e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          const { error } = await client.PATCH("/api/v1/store/me", {
            body: {
              first_name: String(f.get("first_name")),
              last_name: String(f.get("last_name")),
              email: String(f.get("email")) || null,
              preferred_language: String(f.get("preferred_language")),
              marketing_opt_in: f.get("marketing") === "on",
              whatsapp_offers: f.get("whatsapp_offers") === "on",
            },
          });
          if (error) return toast(messageOf(error, d.bag.failed));
          await refreshMe();
          toast(a.saved);
        }}
      >
        <h2>{a.profile}</h2>
        <div className="grid2">
          <Field id="first_name" label={a.firstName} defaultValue={me.first_name} autoComplete="given-name" />
          <Field id="last_name" label={a.lastName} defaultValue={me.last_name} autoComplete="family-name" />
        </div>
        <Field id="email" label={a.email} type="email" defaultValue={me.email ?? ""} autoComplete="email" />
        <Field id="preferred_language" label={a.language}>
          <select id="preferred_language" name="preferred_language" defaultValue={me.preferred_language}>
            <option value="en">English</option>
            <option value="ar">العربية</option>
          </select>
        </Field>
        <label className="check">
          <input type="checkbox" name="marketing" defaultChecked={me.marketing_opt_in} /> <span>{a.marketing}</span>
        </label>
        <label className="check">
          <input type="checkbox" name="whatsapp_offers" defaultChecked={me.whatsapp_offers} />{" "}
          <span>{a.whatsappOffers}</span>
        </label>
        <button className="btn btn--block" type="submit">
          {a.save}
        </button>
      </form>
      <section className="panel">
        <h2>{a.phone}</h2>
        {me.phone_number ? (
          <p>
            {me.phone_number} · {me.phone_verified ? a.phoneVerified : ""}
          </p>
        ) : null}
        {!me.phone_verified &&
          (verifying ? (
            <PhoneCode d={a} mode="verify" failed={d.bag.failed} onDone={() => setVerifying(false)} />
          ) : (
            <button type="button" className="btn btn--ghost" onClick={() => setVerifying(true)}>
              {a.verifyPhone}
            </button>
          ))}
      </section>
      <Connected lang={lang} d={d} />
    </div>
  );
}

const PROVIDER_NAMES = { google: "Google", apple: "Apple" } as const;

/** Google and Apple connected to this account, so one person keeps one account (orders, wallet, points). Shown only
 *  for providers that are switched on; the API refuses to disconnect the last way to sign in, and says why. */
function Connected({ lang, d }: { lang: Locale; d: Strings }) {
  const { me, refreshMe, signIn } = useCommerce();
  const { toast } = useShop();
  const a = d.account;
  const googleBox = useRef<HTMLDivElement>(null);
  const [error, setError] = useState("");
  const linked = (provider: keyof typeof PROVIDER_NAMES) => me?.identities.find((i) => i.provider === provider);
  const google = linked("google");

  const done = async (err: unknown, words: string, provider: keyof typeof PROVIDER_NAMES) => {
    if (err) return setError(messageOf(err, d.bag.failed));
    setError("");
    await refreshMe();
    toast(t(words, { provider: PROVIDER_NAMES[provider] }));
  };
  const connect = async (provider: keyof typeof PROVIDER_NAMES, token: string, nonce: string) => {
    const { error: err } = await client.POST("/api/v1/store/me/identities", {
      body: { provider, id_token: token, nonce },
    });
    await done(err, a.connectedToast, provider);
  };
  const disconnect = async (provider: keyof typeof PROVIDER_NAMES) => {
    if (!confirm(t(a.disconnectConfirm, { provider: PROVIDER_NAMES[provider] }))) return;
    const { error: err } = await client.DELETE("/api/v1/store/me/identities/{provider}", {
      params: { path: { provider } },
    });
    await done(err, a.disconnectedToast, provider);
  };

  useEffect(() => {
    if (!signIn.google || google || !googleBox.current) return;
    void googleButton(googleBox.current, lang, (token, nonce) => void connect("google", token, nonce));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- render the Google button when it's needed
  }, [signIn.google, Boolean(google), lang]);

  if (!me || (!signIn.google && !signIn.apple)) return null;
  const row = (provider: keyof typeof PROVIDER_NAMES, action: ReactNode) => {
    const mine = linked(provider);
    return (
      <li key={provider}>
        <span>
          <b>{PROVIDER_NAMES[provider]}</b>
          <small className="muted">{mine ? t(a.connectedAs, { email: mine.email }) : a.notConnected}</small>
        </span>
        {mine ? (
          <button type="button" className="textbtn" onClick={() => void disconnect(provider)}>
            {a.disconnect}
          </button>
        ) : (
          action
        )}
      </li>
    );
  };
  return (
    <section className="panel">
      <h2>{a.connectTitle}</h2>
      <p className="note">{a.connectLede}</p>
      <ul className="ledger ledger--connect">
        {signIn.google && row("google", <div ref={googleBox} className="connect__google" />)}
        {signIn.apple &&
          row(
            "apple",
            <button
              type="button"
              className="btn btn--ghost"
              onClick={async () => {
                const got = await appleToken(lang);
                if (got) await connect("apple", got.token, got.nonce);
              }}
            >
              {t(a.connectWith, { provider: "Apple" })}
            </button>,
          )}
      </ul>
      {error && (
        <p className="field__err" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}

function Privacy({ lang, d }: { lang: Locale; d: Strings }) {
  const ways = useSignInWays(d.account, lang);
  const { signOut } = useCommerce();
  const { toast } = useShop();
  const a = d.account;
  return (
    <section className="panel" style={{ maxWidth: 640 }}>
      <h2>{a.privacy}</h2>
      <p>{a.privacyText}</p>
      <div className="stack">
        <button
          type="button"
          className="btn btn--ghost"
          onClick={async () => {
            const { data, error } = await client.POST("/api/v1/store/me/data-export");
            if (!data) return toast(messageOf(error, d.bag.failed));
            const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }));
            Object.assign(document.createElement("a"), { href: url, download: "primzee-my-data.json" }).click();
            URL.revokeObjectURL(url);
          }}
        >
          {a.download}
        </button>
        <button
          type="button"
          className="textbtn textbtn--danger"
          onClick={async () => {
            if (!confirm(a.deleteConfirm)) return;
            // Refused (money of hers still in the wallet): she stays signed in and reads why (round 4).
            const { error } = await client.DELETE("/api/v1/store/me");
            if (error) return toast(messageOf(error, d.bag.failed));
            await signOut();
            toast(a.deleted);
          }}
        >
          {a.delete}
        </button>
      </div>
      <p className="note" style={{ marginTop: 16 }}>
        {ways}
      </p>
    </section>
  );
}
