"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, type MouseEvent, type ReactNode } from "react";

import type { Dictionary } from "@/app/[lang]/dictionaries";
import { useCommerce } from "@/components/commerce";
import { Field } from "@/components/Field";
import { useShop } from "@/components/providers";
import { Addresses } from "@/components/account/Addresses";
import { BoughtGiftCards } from "@/components/account/BoughtGiftCards";
import { Orders } from "@/components/account/Orders";
import { Prescriptions } from "@/components/account/Prescriptions";
import { Reminders } from "@/components/account/Reminders";
import { Rewards } from "@/components/account/Rewards";
import { Wallet } from "@/components/account/Wallet";
import { Reorders } from "@/components/account/Reorders";
import { appleToken, googleButton, PhoneCode, SignIn, useSignInWays } from "@/components/SignIn";
import { Crumbs, Icon, Perks, Rich, type IconName } from "@/components/ui";
import type { Locale } from "@/lib/api";
import type { components } from "@/lib/api-schema";
import { client, messageOf } from "@/lib/client";
import { money, t } from "@/lib/format";
import { Skeleton } from "@/components/Skeleton";

type Strings = Pick<Dictionary, "account" | "order" | "bag" | "checkout" | "common" | "nav" | "pdp" | "error" | "gift">;

/** The sections, in their groups: the list at the side on wide screens, the account's first screen on phones. */
const GROUPS = (a: Strings["account"]): { title: string; links: [string, string, IconName][] }[] => [
  {
    title: a.navShopping,
    links: [
      ["orders", a.orders, "box"],
      ["reorders", a.reorders, "refresh"],
      ["reminders", a.reminders, "bell"],
      ["prescriptions", a.prescriptions, "eye"],
      ["addresses", a.addresses, "pin"],
      ["wishlist", a.wishlist, "heart"], // a page of its own
    ],
  },
  {
    title: a.navMoney,
    links: [
      ["wallet", a.wallet, "wallet"],
      ["rewards", a.rewards, "star"],
      ["gift-cards", a.giftCards, "gift"],
    ],
  },
  {
    title: a.navSettings,
    links: [
      ["profile", a.profile, "user"],
      ["privacy", a.privacy, "shield"],
    ],
  },
];

/** Their points, and whether they end within 30 days: only then is it worth a warning. */
type Rewarded = components["schemas"]["Rewards"] & { soon: boolean };

/** The black band at the top: whose account this is, and (signed in) their wallet and points beside it. */
export function AccountHead({ lang, d, children }: { lang: Locale; d: Strings; children?: ReactNode }) {
  const { me } = useCommerce();
  const a = d.account;
  return (
    <section className="accthead on-dark">
      <div className="wrap accthead__in">
        <div>
          <Crumbs
            label={d.nav.account}
            items={[{ label: d.common.home, href: `/${lang}` }, { label: d.nav.account }]}
          />
          <p className="eyebrow">{a.eyebrow}</p>
          <h1 className="title title--xl">
            {me ? (
              a.welcome.replace("{name}", me.first_name ? `${lang === "ar" ? "،" : ","} ${me.first_name}` : "")
            ) : (
              <Rich text={a.title} />
            )}
          </h1>
          {me && (
            <p className="accthead__who">
              <bdi>{me.phone_number ?? me.email}</bdi>
            </p>
          )}
        </div>
        {children}
      </div>
    </section>
  );
}

/** The wallet and points at a glance, each opening its section. */
function Glance({ lang, d, rewards, link }: { lang: Locale; d: Strings; rewards: Rewarded | null; link: Linked }) {
  const a = d.account;
  const { wallet } = useCommerce();
  if (!wallet && !rewards) return null;
  const locale = lang === "ar" ? "ar-QA-u-nu-latn" : "en-GB";
  const day = (iso: string) => new Date(iso).toLocaleDateString(locale, { day: "numeric", month: "short" });
  const walletSoon = wallet && Number(wallet.expiring_amount) > 0 && wallet.expiring_on;
  return (
    <div className="glance" role="group" aria-label={a.atAGlance}>
      {wallet && (
        <a {...link("wallet")}>
          <span className="glance__t">
            <Icon name="wallet" size={18} /> {a.wallet}
          </span>
          <b className="price">{money(wallet.balance, lang)}</b>
          {walletSoon ? (
            <small className="is-warn">
              {t(a.walletSoon, { amount: money(wallet.expiring_amount, lang), date: day(wallet.expiring_on ?? "") })}
            </small>
          ) : (
            !Number(wallet.balance) && <small>{a.walletCodeHelp}</small>
          )}
        </a>
      )}
      {rewards && (
        <a {...link("rewards")}>
          <span className="glance__t">
            <Icon name="star" size={18} /> {a.rewards}
          </span>
          <b className="price">{rewards.balance.toLocaleString(locale)}</b>
          {rewards.tier && <span className="tag">{rewards.tier.tier_name}</span>}
          <small>{t(a.pointsWorthShort, { value: money(rewards.balance_value, lang) })}</small>
          {rewards.soon && rewards.expires_on && (
            <small className="is-warn">{t(a.pointsSoon, { date: day(`${rewards.expires_on}T12:00:00`) })}</small>
          )}
        </a>
      )}
    </div>
  );
}

/** Opens a section without leaving the page. A real address, so it can be shared, and Back works. */
type Linked = (tab: string) => { href: string; "aria-current": "page" | undefined; onClick: (e: MouseEvent) => void };

export function AccountView({ lang, d }: { lang: Locale; d: Strings }) {
  const { me, signOut } = useCommerce();
  const ways = useSignInWays(d.account, lang);
  const a = d.account;
  const groups = GROUPS(a);
  const sections = groups.flatMap((g) => g.links).filter(([id]) => id !== "wishlist");
  const asked = useSearchParams().get("tab"); // ?tab=reminders, from a reminder email too
  const open = sections.some(([id]) => id === asked) ? asked : null; // phones: none = the list
  const tab = open ?? "orders";
  const title = useRef<HTMLHeadingElement>(null);
  const opened = useRef(false); // by a tap here, not by arriving at its address
  const [rewards, setRewards] = useState<Rewarded | null>(null);
  const signedIn = Boolean(me);
  useEffect(() => {
    if (!signedIn) return;
    let alive = true;
    void client
      .GET("/api/v1/store/me/rewards")
      .then(({ data }) => {
        if (!alive) return;
        const ends = data?.expires_on && new Date(`${data.expires_on}T12:00:00`).getTime();
        setRewards(data?.enabled ? { ...data, soon: Boolean(ends) && Number(ends) - Date.now() < 30 * 864e5 } : null);
      })
      .catch(() => undefined); // the section itself says what went wrong
    return () => {
      alive = false;
    };
  }, [signedIn]);

  // The section takes the list's place on phones: start at its title, for the eye and the screen reader.
  useEffect(() => {
    const h = title.current;
    if (!opened.current || !h) return;
    opened.current = false;
    h.focus({ preventScroll: true });
    if (h.getBoundingClientRect().top < 100 || innerWidth < 1024) h.scrollIntoView();
  }, [open]);

  const link: Linked = (id) => ({
    href: `/${lang}/account?tab=${id}`,
    "aria-current": (open ?? "orders") === id ? "page" : undefined,
    onClick: (e) => {
      if (e.metaKey || e.ctrlKey || e.shiftKey) return; // a new tab or window
      e.preventDefault();
      history.pushState(null, "", `/${lang}/account?tab=${id}`);
      opened.current = true;
    },
  });

  if (me === undefined)
    return (
      <>
        <AccountHead lang={lang} d={d} />
        <Skeleton shape="account" lang={lang} />
      </>
    );
  if (me === null)
    return (
      <>
        <AccountHead lang={lang} d={d} />
        <div className="wrap acct acct--in section-sm">
          <section className="panel">
            <h2>{a.signInTitle}</h2>
            <p className="note" style={{ marginBottom: 20 }}>
              {ways}
            </p>
            {/* After signing in, stay on the section a link asked for (?tab=wallet from an email). */}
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
      </>
    );

  return (
    <div className="account" data-open={open ?? undefined}>
      <AccountHead lang={lang} d={d}>
        <Glance lang={lang} d={d} rewards={rewards} link={link} />
      </AccountHead>
      <div className="wrap account__in">
        <nav className="acctnav" aria-label={a.sections}>
          {groups.map((g) => (
            <div key={g.title}>
              <h2>{g.title}</h2>
              <ul>
                {g.links.map(([id, label, icon]) => {
                  const body = (
                    <>
                      <Icon name={icon} size={20} /> <span>{label}</span> <Icon name="chev" size={16} />
                    </>
                  );
                  return (
                    <li key={id}>
                      {id === "wishlist" ? <Link href={`/${lang}/wishlist`}>{body}</Link> : <a {...link(id)}>{body}</a>}
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
          <button type="button" onClick={() => signOut()}>
            <Icon name="logout" size={20} /> {a.signOut}
          </button>
        </nav>
        <section className="acctmain" aria-labelledby="account-t">
          <a
            className="acctmain__back"
            href={`/${lang}/account`}
            onClick={(e) => {
              if (e.metaKey || e.ctrlKey || e.shiftKey) return;
              e.preventDefault();
              history.pushState(null, "", `/${lang}/account`);
              scrollTo(0, 0);
            }}
          >
            <Icon name="chev" size={16} /> {d.nav.account}
          </a>
          <h2 className="acctmain__t" id="account-t" tabIndex={-1} ref={title}>
            {sections.find(([id]) => id === tab)?.[1]}
          </h2>
          {tab === "orders" && <Orders lang={lang} d={d} />}
          {tab === "wallet" && <Wallet lang={lang} d={d} />}
          {tab === "rewards" && <Rewards lang={lang} d={d} />}
          {tab === "gift-cards" && <BoughtGiftCards lang={lang} d={d} />}
          {tab === "addresses" && <Addresses lang={lang} d={d} />}
          {tab === "prescriptions" && <Prescriptions lang={lang} d={d} />}
          {tab === "reorders" && <Reorders lang={lang} d={d} />}
          {tab === "reminders" && <Reminders lang={lang} d={d} />}
          {tab === "profile" && <Profile lang={lang} d={d} />}
          {tab === "privacy" && <Privacy lang={lang} d={d} />}
        </section>
      </div>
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
        <h3>{a.details}</h3>
        <div className="grid2">
          <Field id="first_name" label={a.firstName} defaultValue={me.first_name} autoComplete="given-name" />
          <Field id="last_name" label={a.lastName} defaultValue={me.last_name} autoComplete="family-name" />
        </div>
        <Field id="email" label={a.email} type="email" defaultValue={me.email ?? ""} autoComplete="email" />
        <Field id="preferred_language" label={a.language}>
          <span className="select">
            <select id="preferred_language" name="preferred_language" defaultValue={me.preferred_language}>
              <option value="en">English</option>
              <option value="ar">العربية</option>
            </select>
          </span>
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
        <h3>{a.phone}</h3>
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
      <h3>{a.connectTitle}</h3>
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
  const { signOut, wallet } = useCommerce();
  const { toast } = useShop();
  const a = d.account;
  return (
    <section className="panel" style={{ maxWidth: 640 }}>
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
        <button type="button" className="btn btn--ghost" onClick={() => signOut(true)}>
          {a.signOutAll}
        </button>
        <button
          type="button"
          className="textbtn textbtn--danger"
          onClick={async () => {
            // Gift card and promo credit can't be paid back: say what goes with the account. (Refunds and top-ups
            // can, so the API refuses while any is left.)
            const ownMoney = Number(wallet?.by_source.refund ?? 0) + Number(wallet?.by_source.top_up ?? 0);
            const left = ownMoney > 0 ? 0 : Number(wallet?.balance ?? 0);
            const lost = left > 0 ? `\n\n${t(a.deleteWallet, { amount: money(left, lang) })}` : "";
            if (!confirm(a.deleteConfirm + lost)) return;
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
    </section>
  );
}
