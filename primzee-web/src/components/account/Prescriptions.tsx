"use client";

import { useEffect, useRef, useState } from "react";

import type { Dictionary } from "@/app/[lang]/dictionaries";
import { Field } from "@/components/Field";
import { useShop } from "@/components/providers";
import { EmptyState, LoadFailed } from "@/components/ui";
import type { components } from "@/lib/api-schema";
import { client, messageOf, type ApiError } from "@/lib/client";
import { power, t } from "@/lib/format";

export type Prescription = components["schemas"]["Prescription"];
type Strings = Pick<Dictionary, "account" | "pdp" | "bag" | "error">;

/** Every power a prescription can carry, high to low as on lens boxes: +20.00 … −20.00 in quarter steps. */
const POWERS = Array.from({ length: 161 }, (_, i) => (20 - i * 0.25).toFixed(2));

/** "OD −2.25 · OS −2.50" */
export const eyes = (p: Prescription, d: Strings["pdp"]) =>
  [
    p.right_sphere != null && `${d.rightShort} ${power(p.right_sphere)}`,
    p.left_sphere != null && `${d.leftShort} ${power(p.left_sphere)}`,
  ]
    .filter(Boolean)
    .join(" · ");

export function Prescriptions({ d }: { d: Strings }) {
  const { toast } = useShop();
  const a = d.account;
  const [list, setList] = useState<Prescription[] | null>(null);
  const [editing, setEditing] = useState<Prescription | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  const [failed, setFailed] = useState(false);
  const load = () =>
    client.GET("/api/v1/store/me/prescriptions").then(
      ({ data }) => (data ? (setFailed(false), setList(data)) : setFailed(true)),
      () => setFailed(true),
    );
  useEffect(() => {
    void load();
  }, []);

  const edit = (p: Prescription | null) => {
    setEditing(p);
    setErrors({});
    form.current?.scrollIntoView({ block: "nearest" });
    form.current?.querySelector<HTMLInputElement>("input")?.focus();
  };

  const eye = (id: "right_sphere" | "left_sphere", label: string) => (
    <Field id={id} label={label} error={errors[id]}>
      <span className="select">
        <select id={id} name={id} defaultValue={editing?.[id] ?? ""} aria-invalid={errors[id] ? true : undefined}>
          <option value="">{a.rxNone}</option>
          {POWERS.map((v) => (
            <option key={v} value={v}>
              {Number(v) ? power(v) : d.pdp.noPower}
            </option>
          ))}
        </select>
      </span>
    </Field>
  );

  return (
    <div className="split">
      <div className="lines">
        {failed && <LoadFailed d={d.error} onRetry={() => void load()} />}
        {list && !list.length && (
          <EmptyState
            eyebrow={a.prescriptions}
            title={a.rxEmpty}
            text={a.rxEmptyText}
            action={
              <button type="button" className="btn btn--ghost" onClick={() => edit(null)}>
                {a.rxAdd}
              </button>
            }
          />
        )}
        {(list ?? []).map((p) => (
          <div className="orow" key={p.id}>
            <div>
              <p className="eyebrow">{p.expires_on ? t(a.rxExpires, { date: p.expires_on }) : ""}</p>
              <h2>{p.profile_name}</h2>
            </div>
            <p className="muted">{eyes(p, d.pdp)}</p>
            <button
              type="button"
              className="textbtn"
              aria-label={t(a.rxEditOf, { name: p.profile_name })}
              onClick={() => edit(p)}
            >
              {a.rxEdit}
            </button>
            <button
              type="button"
              className="textbtn textbtn--danger"
              aria-label={t(a.rxDeleteOf, { name: p.profile_name })}
              onClick={async () => {
                if (!confirm(t(a.rxDeleteConfirm, { name: p.profile_name }))) return;
                await client.DELETE("/api/v1/store/me/prescriptions/{prescription_id}", {
                  params: { path: { prescription_id: p.id } },
                });
                if (editing?.id === p.id) setEditing(null);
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
        key={editing?.id ?? "new"}
        className="panel"
        noValidate
        onSubmit={async (e) => {
          e.preventDefault();
          const el = e.currentTarget;
          const f = new FormData(el);
          const text = (k: string) => String(f.get(k) ?? "").trim();
          const body = {
            profile_name: text("profile_name"),
            right_sphere: text("right_sphere") || null,
            left_sphere: text("left_sphere") || null,
            prescriber_name: text("prescriber_name"),
            expires_on: text("expires_on") || null,
          };
          setBusy(true);
          const { error } = editing
            ? await client.PATCH("/api/v1/store/me/prescriptions/{prescription_id}", {
                params: { path: { prescription_id: editing.id } },
                body,
              })
            : await client.POST("/api/v1/store/me/prescriptions", { body });
          setBusy(false);
          if (error) {
            const fields = (error as ApiError).error?.field_messages ?? {};
            setErrors(Object.keys(fields).length ? fields : { profile_name: messageOf(error, d.bag.failed) });
            el.querySelector<HTMLElement>(`[name="${Object.keys(fields)[0] ?? "profile_name"}"]`)?.focus();
            return;
          }
          toast(a.rxSaved);
          if (editing) setEditing(null);
          else el.reset();
          setErrors({});
          void load();
        }}
      >
        <h2>{editing ? a.rxEdit : a.rxAdd}</h2>
        <Field
          id="profile_name"
          label={a.rxName}
          help={a.rxNameHelp}
          required
          maxLength={60}
          defaultValue={editing?.profile_name}
          error={errors.profile_name}
        />
        <div className="grid2">
          {eye("right_sphere", d.pdp.rightEye)}
          {eye("left_sphere", d.pdp.leftEye)}
        </div>
        <Field
          id="prescriber_name"
          label={a.rxPrescriber}
          maxLength={120}
          defaultValue={editing?.prescriber_name}
          error={errors.prescriber_name}
        />
        <Field
          id="expires_on"
          label={a.rxExpiry}
          type="date"
          defaultValue={editing?.expires_on ?? ""}
          error={errors.expires_on}
        />
        <p className="note">{d.pdp.powerAdvice}</p>
        <p className="note">{a.rxConsent}</p>
        <button className="btn btn--block" type="submit" disabled={busy} aria-busy={busy}>
          {a.rxSave}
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
