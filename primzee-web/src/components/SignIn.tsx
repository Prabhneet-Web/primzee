"use client";

import Link from "next/link";
import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";

import type { Dictionary } from "@/app/[lang]/dictionaries";
import type { Locale } from "@/lib/api";
import { client, messageOf } from "@/lib/client";
import { latinDigits, t } from "@/lib/format";

import { useCommerce } from "./commerce";
import { Field } from "./Field";

type Strings = Dictionary["account"];

/**
 * A WhatsApp code to a mobile number. `mode="signin"` signs in (or creates) the phone account; `mode="verify"`
 * adds a verified phone to the signed-in shopper (Google/Apple), which cash on delivery needs. `forOrder` (checkout):
 * a number that isn't the account's own (a sister's) is confirmed for orders only, never becoming the account's.
 */
export function PhoneCode({
  d,
  mode,
  onDone,
  failed,
  defaultPhone = "",
  forOrder = false,
}: {
  d: Strings;
  mode: "signin" | "verify";
  forOrder?: boolean;
  onDone: () => void;
  failed: string;
  defaultPhone?: string;
}) {
  const { refreshMe } = useCommerce();
  const id = useId();
  const [phone, setPhone] = useState(defaultPhone);
  const [typed, setTyped] = useState(false); // the number follows the Contact field until she edits it here
  const [sentTo, setSentTo] = useState("");
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  if (!typed && phone !== defaultPhone) setPhone(defaultPhone); // adjusted during render

  const refused = (message: string, field: string) => {
    setError(message);
    document.getElementById(`${id}-${field}`)?.focus();
  };

  // The buttons are never grey: pressed too early, they show what's missing (the API says what's wrong with a number).
  // Busy, they keep the focus (a disabled button loses it).
  const send = async () => {
    if (busy) return;
    if (!phone.trim()) return document.getElementById(`${id}-phone`)?.focus();
    setBusy(true);
    setError("");
    const { data, error: err } =
      mode === "signin"
        ? await client.POST("/api/v1/auth/otp/request", { body: { phone_number: phone } })
        : await client.POST("/api/v1/store/me/phone/request", { body: { phone_number: phone } });
    setBusy(false);
    if (err) return refused(messageOf(err, failed), "phone");
    setSentTo((data as { phone_number?: string } | undefined)?.phone_number ?? phone);
  };

  const verify = async () => {
    if (busy) return;
    if (code.length !== 6) return document.getElementById(`${id}-otp`)?.focus();
    setBusy(true);
    setError("");
    const { error: err } =
      mode === "signin"
        ? await client.POST("/api/v1/auth/otp/verify", { body: { phone_number: sentTo, code } })
        : await client.POST("/api/v1/store/me/phone/verify", {
            body: { phone_number: sentTo, code, for_order: forOrder },
          });
    if (err) {
      setBusy(false);
      return refused(messageOf(err, failed), "otp");
    }
    await refreshMe();
    setBusy(false);
    onDone();
  };

  // Not a <form>: at checkout this sits inside the order form, and a nested form is dropped by the browser, so its
  // button submitted the page instead (round 4). Enter is handled here and never reaches the order form.
  const onEnter = (run: () => Promise<void>) => (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== "Enter") return;
    e.preventDefault();
    void run();
  };

  return sentTo ? (
    <div className="signin" role="group">
      <p className="note" aria-live="polite">
        {t(d.codeSent, { phone: sentTo })}
      </p>
      <Field
        id={`${id}-otp`}
        label={d.code}
        value={code}
        required
        inputMode="numeric"
        autoComplete="one-time-code"
        maxLength={6}
        error={error}
        onChange={(e) => setCode(latinDigits(e.target.value).replace(/\D/g, ""))}
        onKeyDown={onEnter(verify)}
        autoFocus
      />
      <button className="btn btn--block" type="button" aria-busy={busy} onClick={() => void verify()}>
        {d.verify}
      </button>
      <button
        className="textbtn"
        type="button"
        onClick={() => {
          setSentTo("");
          setCode("");
        }}
      >
        {d.change}
      </button>
    </div>
  ) : (
    <div className="signin" role="group">
      <Field
        id={`${id}-phone`}
        label={d.phone}
        type="tel"
        value={phone}
        required
        inputMode="tel"
        autoComplete="tel"
        placeholder="+974 5555 1234"
        error={error}
        onChange={(e) => {
          setTyped(true);
          setPhone(e.target.value);
        }}
        onKeyDown={onEnter(send)}
      />
      <button className="btn btn--block" type="button" aria-busy={busy} onClick={() => void send()}>
        {d.sendCode}
      </button>
    </div>
  );
}

type Google = {
  accounts: { id: { initialize: (o: object) => void; renderButton: (el: HTMLElement, o: object) => void } };
};
type Apple = {
  auth: {
    init: (o: object) => void;
    signIn: () => Promise<{
      authorization: { id_token: string };
      user?: { name?: { firstName?: string; lastName?: string } };
    }>;
  };
};

function loadScript(src: string): Promise<void> {
  return new Promise((resolve, reject) => {
    if (document.querySelector(`script[src="${src}"]`)) return resolve();
    const s = Object.assign(document.createElement("script"), {
      src,
      async: true,
      onload: () => resolve(),
      onerror: reject,
    });
    document.head.append(s);
  });
}

/**
 * Google's own button in `el`; `onToken` gets the ID token and the nonce made for it. The nonce is fresh each time
 * and echoed inside the token, so a token taken from elsewhere can't be replayed here (the API checks it).
 */
export async function googleButton(
  el: HTMLElement,
  lang: Locale,
  onToken: (token: string, nonce: string) => void,
): Promise<void> {
  await loadScript("https://accounts.google.com/gsi/client");
  const google = (window as unknown as { google: Google }).google;
  const nonce = crypto.randomUUID();
  google.accounts.id.initialize({
    client_id: process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID,
    nonce,
    callback: ({ credential }: { credential: string }) => onToken(credential, nonce),
  });
  google.accounts.id.renderButton(el, {
    theme: "outline",
    size: "large",
    shape: "pill",
    text: "continue_with",
    locale: lang,
    width: Math.max(200, Math.min(320, Math.floor(el.getBoundingClientRect().width) || 320)), // fits a phone
  });
}

/** Apple's popup: the ID token, its nonce and (first time only) the name; null when the shopper closes it. */
export async function appleToken(
  lang: Locale,
): Promise<{ token: string; nonce: string; first?: string; last?: string } | null> {
  await loadScript(
    `https://appleid.cdn-apple.com/appleauth/static/jsapi/appleid/1/${lang === "ar" ? "ar_SA" : "en_US"}/appleid.auth.js`,
  );
  const AppleID = (window as unknown as { AppleID: Apple }).AppleID;
  const nonce = crypto.randomUUID();
  AppleID.auth.init({
    clientId: process.env.NEXT_PUBLIC_APPLE_CLIENT_ID,
    scope: "name email",
    redirectURI: `${location.origin}/${lang}/account`,
    nonce,
    usePopup: true,
  });
  try {
    const result = await AppleID.auth.signIn();
    const name = result.user?.name;
    return { token: result.authorization.id_token, nonce, first: name?.firstName, last: name?.lastName };
  } catch {
    return null; // closed the popup
  }
}

/** "Use your mobile number, Google or Apple.", naming only the ways to sign in that are switched on. */
export function useSignInWays(d: Strings, lang: Locale): string {
  const { signIn } = useCommerce();
  const ways = [signIn.whatsapp && d.signInPhone, signIn.google && "Google", signIn.apple && "Apple"].filter(
    (w): w is string => Boolean(w),
  );
  return t(d.signInLede, { ways: new Intl.ListFormat(lang, { type: "disjunction" }).format(ways) });
}

/** Sign in: WhatsApp code, or Google / Apple when their client ids are configured (scripts load only then). */
export function SignIn({ lang, d, failed, onDone }: { lang: Locale; d: Strings; failed: string; onDone: () => void }) {
  const { signIn, refreshMe } = useCommerce();
  const googleBox = useRef<HTMLDivElement>(null);
  const [error, setError] = useState("");

  const social = async (provider: "google" | "apple", idToken: string, nonce: string, first = "", last = "") => {
    const { error: err } = await client.POST("/api/v1/auth/social", {
      body: { provider, id_token: idToken, nonce, first_name: first, last_name: last },
    });
    if (err) return setError(messageOf(err, failed));
    await refreshMe();
    onDone();
  };

  useEffect(() => {
    if (!signIn.google || !googleBox.current) return;
    void googleButton(googleBox.current, lang, (token, nonce) => void social("google", token, nonce));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- render the Google button once
  }, [signIn.google, lang]);

  const apple = async () => {
    const got = await appleToken(lang);
    if (got) await social("apple", got.token, got.nonce, got.first, got.last);
  };

  return (
    <div className="signin">
      {signIn.whatsapp && <PhoneCode d={d} mode="signin" onDone={onDone} failed={failed} />}
      {(signIn.google || signIn.apple) && <p className="signin__or">{d.or}</p>}
      {signIn.google && <div ref={googleBox} className="signin__social" aria-label={d.google} />}
      {signIn.apple && (
        <button type="button" className="btn btn--ghost btn--block" onClick={apple}>
          {d.apple}
        </button>
      )}
      {error && (
        <p className="field__err" role="alert">
          {error}
        </p>
      )}
      <p className="note">
        {d.signInAgree.split(/(\{terms\}|\{privacy\})/).map((part, i) =>
          part === "{terms}" ? (
            <Link key={i} href={`/${lang}/terms`}>
              {d.termsLink}
            </Link>
          ) : part === "{privacy}" ? (
            <Link key={i} href={`/${lang}/privacy`}>
              {d.privacyLink}
            </Link>
          ) : (
            part
          ),
        )}
      </p>
    </div>
  );
}
