"use client";

import Link from "next/link";
import { useState } from "react";

import type { Dictionary } from "@/app/[lang]/dictionaries";
import { useCommerce } from "@/components/commerce";
import type { Locale } from "@/lib/api";
import { client, messageOf } from "@/lib/client";

/** Signed-in shoppers ask; staff answer in PRIMZEE Admin and the answer appears above (and is emailed). */
export function AskQuestion({ lang, slug, d }: { lang: Locale; slug: string; d: Pick<Dictionary, "pdp" | "bag"> }) {
  const { me } = useCommerce();
  const [state, setState] = useState<"idle" | "busy" | "sent">("idle");
  const [error, setError] = useState("");
  const p = d.pdp;

  if (me === null)
    return (
      <p className="note">
        <Link className="link" href={`/${lang}/account`}>
          {p.askSignIn}
        </Link>
      </p>
    );
  if (state === "sent")
    return (
      <p className="note" role="status">
        {p.askThanks}
      </p>
    );
  return (
    <form
      className="review-form"
      onSubmit={async (e) => {
        e.preventDefault();
        const text = String(new FormData(e.currentTarget).get("question") ?? "").trim();
        if (text.length < 10) return setError(p.askTooShort);
        setState("busy");
        const { error: err } = await client.POST("/api/v1/store/questions", {
          body: { product_slug: slug, question_text: text },
        });
        if (err) {
          setState("idle");
          return setError(messageOf(err, d.bag.failed));
        }
        setState("sent");
      }}
    >
      <div className="field">
        <label htmlFor="question">{p.askLabel}</label>
        <textarea
          id="question"
          name="question"
          maxLength={500}
          required
          aria-invalid={error ? true : undefined}
          aria-describedby="question-err"
        />
        <p className="field__err" id="question-err" role="alert">
          {error}
        </p>
      </div>
      <button className="btn btn--ghost" type="submit" disabled={state === "busy"} aria-busy={state === "busy"}>
        {p.askSend}
      </button>
    </form>
  );
}
