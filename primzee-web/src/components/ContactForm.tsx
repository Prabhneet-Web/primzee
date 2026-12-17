"use client";

import { useState } from "react";

import type { Dictionary } from "@/app/[lang]/dictionaries";
import { client, messageOf, type ApiError } from "@/lib/client";

import { Field } from "./Field";

/**
 * Questions and complaints (MoCI requires a complaint channel): emailed to support with the shopper as reply-to.
 * Topics are a list staff edit in PRIMZEE Admin › Settings › Lists, already in the shopper's language.
 */
export function ContactForm({
  d,
  failed,
  topics,
}: {
  d: Dictionary["info"];
  failed: string;
  topics: { value: string; label: string }[];
}) {
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [status, setStatus] = useState<"idle" | "busy" | "sent">("idle");
  const [message, setMessage] = useState("");

  if (status === "sent")
    return (
      <p className="notice notice--ok" role="status">
        {d.sent}
      </p>
    );

  return (
    <form
      className="panel"
      noValidate
      onSubmit={async (e) => {
        e.preventDefault();
        const form = e.currentTarget;
        const f = Object.fromEntries(new FormData(form)) as Record<string, string>;
        setStatus("busy");
        const { error } = await client.POST("/api/v1/store/contact", {
          body: {
            ...f,
            topic: f.topic ?? "",
            name: f.name ?? "",
            email: f.email ?? "",
            phone_number: f.phone_number ?? "",
            message: f.message ?? "",
          },
        });
        if (!error) return setStatus("sent");
        setStatus("idle");
        const fields = (error as ApiError).error?.field_messages ?? {};
        setErrors(fields);
        setMessage(messageOf(error, failed));
        form.querySelector<HTMLElement>(`[name="${Object.keys(fields)[0] ?? "name"}"]`)?.focus();
      }}
    >
      <p className="notice notice--error" role="alert">
        {message}
      </p>
      <div className="grid2">
        <Field id="name" label={d.name} required autoComplete="name" maxLength={120} error={errors.name} />
        <Field
          id="email"
          label={d.email}
          type="email"
          inputMode="email"
          autoComplete="email"
          help={d.emailOrPhone}
          error={errors.email}
        />
        <Field id="phone_number" label={d.phone} type="tel" inputMode="tel" autoComplete="tel" />
        <Field id="order_number" label={d.orderNumber} autoComplete="off" placeholder="PRZ-26-XXXXXX" />
      </div>
      <Field id="topic" label={d.topic}>
        <select id="topic" name="topic" defaultValue={topics[0]?.value}>
          {topics.map(({ value, label }) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </Field>
      <div className="field">
        <label htmlFor="message">
          {d.message}{" "}
          <span className="req" aria-hidden="true">
            *
          </span>
        </label>
        <textarea
          id="message"
          name="message"
          required
          maxLength={4000}
          aria-invalid={errors.message ? true : undefined}
          aria-describedby="message-err"
        />
        <p className="field__err" id="message-err" role="alert">
          {errors.message}
        </p>
      </div>
      <button className="btn btn--block" type="submit" disabled={status === "busy"} aria-busy={status === "busy"}>
        {d.send}
      </button>
    </form>
  );
}
