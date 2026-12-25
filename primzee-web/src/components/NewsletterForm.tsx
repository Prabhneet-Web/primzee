"use client";

import { useState } from "react";

import type { Dictionary } from "@/app/[lang]/dictionaries";
import type { Locale } from "@/lib/api";

import { useShop } from "./providers";

const API = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";

/** PDPPL: an explicit, unticked opt-in; the API stores it with a timestamp. */
export function NewsletterForm({ lang, d }: { lang: Locale; d: Dictionary["footer"] }) {
  const { toast } = useShop();
  const [busy, setBusy] = useState(false);
  return (
    <form
      className="nl-form"
      onSubmit={async (e) => {
        e.preventDefault();
        const form = e.currentTarget;
        const data = new FormData(form);
        setBusy(true);
        try {
          const response = await fetch(`${API}/api/v1/store/newsletter`, {
            method: "POST",
            headers: { "Content-Type": "application/json", "Accept-Language": lang, "X-Client": "primzee-web/0.1.0" },
            body: JSON.stringify({
              email: data.get("email"),
              consent: data.get("consent") === "on",
              subscribed_from: "footer",
            }),
          });
          if (!response.ok) throw new Error(String(response.status));
          form.reset();
          toast(d.subscribed);
        } catch {
          toast(d.subscribeFailed, "error");
        } finally {
          setBusy(false);
        }
      }}
    >
      <div className="nl">
        <label className="sr-only" htmlFor="nl">
          {d.emailLabel}
        </label>
        <input
          id="nl"
          name="email"
          type="email"
          required
          autoComplete="email"
          inputMode="email"
          placeholder={d.emailPlaceholder}
        />
        <button className="btn" type="submit" disabled={busy} aria-busy={busy}>
          {d.subscribe}
        </button>
      </div>
      <label className="nl__consent">
        <input type="checkbox" name="consent" required /> <span>{d.consent}</span>
      </label>
    </form>
  );
}
