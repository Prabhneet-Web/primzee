"use client";

import { useEffect, useRef, useState } from "react";

import type { Dictionary } from "@/app/[lang]/dictionaries";
import type { Locale } from "@/lib/api";
import { client, messageOf } from "@/lib/client";
import { t } from "@/lib/format";

import { useCommerce } from "./commerce";
import { Field } from "./Field";

type Strings = Dictionary["account"];

/**
 * A WhatsApp code to a mobile number. `mode="signin"` signs in (or creates) the phone account; `mode="verify"`
 * adds a verified phone to the signed-in shopper (Google/Apple), which cash on delivery needs.
 */
export function PhoneCode({
  d,
  mode,
  onDone,
  failed,
  defaultPhone = "",
}: {
  d: Strings;
  mode: "signin" | "verify";
  onDone: () => void;
  failed: string;
  defaultPhone?: string;
}) {
  const { refreshMe } = useCommerce();
  const [phone, setPhone] = useState(defaultPhone);
  const [sentTo, setSentTo] = useState("");
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const send = async () => {
    setBusy(true);
    setError("");
    const { data, error: err } =
      mode === "signin"
        ? await client.POST("/api/v1/auth/otp/request", { body: { phone_number: phone } })
        : await client.POST("/api/v1/store/me/phone/request", { body: { phone_number: phone } });
    setBusy(false);
    if (err) return setError(messageOf(err, failed));
    setSentTo((data as { phone_number?: string } | undefined)?.phone_number ?? phone);
  };

  const verify = async () => {
    setBusy(true);
    setError("");
    const { error: err } =
      mode === "signin"
        ? await client.POST("/api/v1/auth/otp/verify", { body: { phone_number: sentTo, code } })
        : await client.POST("/api/v1/store/me/phone/verify", { body: { phone_number: sentTo, code } });
    if (err) {
      setBusy(false);
      return setError(messageOf(err, failed));
    }
    await refreshMe();
    setBusy(false);
    onDone();
  };

  return sentTo ? (
    <form
      className="signin"
      onSubmit={(e) => {
        e.preventDefault();
        void verify();
      }}
    >
      <p className="note" aria-live="polite">
        {t(d.codeSent, { phone: sentTo })}
      </p>
      <Field
        id="otp"
        label={d.code}
        value={code}
        required
        inputMode="numeric"
        autoComplete="one-time-code"
        pattern="\d{6}"
        maxLength={6}
        error={error}
        onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
        autoFocus
      />
      <button className="btn btn--block" type="submit" disabled={busy || code.length !== 6} aria-busy={busy}>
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
    </form>
  ) : (
    <form
      className="signin"
      onSubmit={(e) => {
        e.preventDefault();
        void send();
      }}
    >
      <Field
        id="phone"
        label={d.phone}
        type="tel"
        value={phone}
        required
        inputMode="tel"
        autoComplete="tel"
        placeholder="+974 5555 1234"
        error={error}
        onChange={(e) => setPhone(e.target.value)}
      />
      <button className="btn btn--block" type="submit" disabled={busy || phone.trim().length < 8} aria-busy={busy}>
        {d.sendCode}
      </button>
    </form>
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

/** Sign in: WhatsApp code, or Google / Apple when their client ids are configured (scripts load only then). */
export function SignIn({ lang, d, failed, onDone }: { lang: Locale; d: Strings; failed: string; onDone: () => void }) {
  const { signIn, refreshMe } = useCommerce();
  const googleBox = useRef<HTMLDivElement>(null);
  const [error, setError] = useState("");

  const social = async (provider: "google" | "apple", idToken: string, first = "", last = "") => {
    const { error: err } = await client.POST("/api/v1/auth/social", {
      body: { provider, id_token: idToken, first_name: first, last_name: last },
    });
    if (err) return setError(messageOf(err, failed));
    await refreshMe();
    onDone();
  };

  useEffect(() => {
    if (!signIn.google || !googleBox.current) return;
    const box = googleBox.current;
    void loadScript("https://accounts.google.com/gsi/client").then(() => {
      const google = (window as unknown as { google: Google }).google;
      google.accounts.id.initialize({
        client_id: process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID,
        callback: ({ credential }: { credential: string }) => void social("google", credential),
      });
      google.accounts.id.renderButton(box, {
        theme: "outline",
        size: "large",
        shape: "pill",
        text: "continue_with",
        locale: lang,
        width: 320,
      });
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- render the Google button once
  }, [signIn.google, lang]);

  const apple = async () => {
    await loadScript(
      `https://appleid.cdn-apple.com/appleauth/static/jsapi/appleid/1/${lang === "ar" ? "ar_SA" : "en_US"}/appleid.auth.js`,
    );
    const AppleID = (window as unknown as { AppleID: Apple }).AppleID;
    AppleID.auth.init({
      clientId: process.env.NEXT_PUBLIC_APPLE_CLIENT_ID,
      scope: "name email",
      redirectURI: `${location.origin}/${lang}/account`,
      usePopup: true,
    });
    try {
      const result = await AppleID.auth.signIn();
      await social("apple", result.authorization.id_token, result.user?.name?.firstName, result.user?.name?.lastName);
    } catch {
      /* closed the popup */
    }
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
    </div>
  );
}
