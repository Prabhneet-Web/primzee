"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import type { Dictionary } from "@/app/[lang]/dictionaries";
import { Field } from "@/components/Field";
import type { Locale } from "@/lib/api";
import { client, messageOf } from "@/lib/client";

import { orderTokens } from "./OrderView";

export function TrackForm({ lang, d }: { lang: Locale; d: Dictionary["track"] }) {
  const router = useRouter();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <form
      className="panel"
      onSubmit={async (e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        setBusy(true);
        const { data, error: err } = await client.POST("/api/v1/store/order-lookup", {
          body: { order_number: String(f.get("order_number")), phone_number: String(f.get("phone_number")) },
        });
        setBusy(false);
        if (!data) {
          setError(messageOf(err, d.notFound));
          return document.getElementById("order_number")?.focus();
        }
        orderTokens.set(data.order_number, data.order_token);
        router.push(`/${lang}/account/orders/${data.order_number}`);
      }}
    >
      <div className="grid2">
        <Field id="order_number" label={d.number} required autoComplete="off" placeholder="PRZ-26-XXXXXX" />
        <Field id="phone_number" label={d.phone} type="tel" required inputMode="tel" autoComplete="tel" error={error} />
      </div>
      <button className="btn btn--block" type="submit" disabled={busy} aria-busy={busy}>
        {d.submit}
      </button>
    </form>
  );
}
