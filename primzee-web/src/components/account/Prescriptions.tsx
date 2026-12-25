"use client";

import { useEffect, useState } from "react";

import type { Dictionary } from "@/app/[lang]/dictionaries";
import { Field } from "@/components/Field";
import { useShop } from "@/components/providers";
import { Sheet } from "@/components/Sheet";
import { Skeleton } from "@/components/Skeleton";
import { EmptyState, Icon, LoadFailed } from "@/components/ui";
import type { Locale } from "@/lib/api";
import type { components } from "@/lib/api-schema";
import { client, messageOf, type ApiError } from "@/lib/client";
import { power, t } from "@/lib/format";

export type Prescription = components["schemas"]["Prescription"];
type Body = components["schemas"]["PrescriptionRequest"];
export type RxStrings = Pick<Dictionary, "account" | "pdp" | "bag" | "common" | "error">;

/** Quarter steps, high to low as on lens boxes and prescriptions: +to … −to. */
const steps = (from: number, to: number) =>
  Array.from({ length: Math.round((from - to) / 0.25) + 1 }, (_, i) => (from - i * 0.25).toFixed(2));
const POWERS = steps(20, -20);
const CYLINDERS = steps(10, -10);
const ADDS = steps(4, 0.25);
const PRISMS = steps(10, 0.25).reverse();
const BASES = ["in", "out", "up", "down"] as const;

/** "OD −2.25 · OS −2.50" */
export const eyes = (p: Prescription, d: RxStrings["pdp"]) =>
  [
    p.right_sphere != null && `${d.rightShort} ${power(p.right_sphere)}`,
    p.left_sphere != null && `${d.leftShort} ${power(p.left_sphere)}`,
  ]
    .filter(Boolean)
    .join(" · ");

/** Add or edit a prescription: powers for each eye (SPH, CYL, AXIS; ADD and prism folded away), PD, dates, and a
 *  photo or PDF of the paper one. `glasses`: being used for prescription glasses, so consent is needed. */
export function RxForm({
  d,
  now,
  glasses = false,
  onSaved,
  onCancel,
}: {
  d: RxStrings;
  now: Prescription | null;
  glasses?: boolean;
  onSaved: (rx: Prescription) => void;
  onCancel: () => void;
}) {
  const a = d.account;
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [eachEye, setEachEye] = useState(now?.pd == null && now?.right_pd != null);
  const [fileId, setFileId] = useState(now?.file_id ?? null);
  const [uploading, setUploading] = useState(false);
  const more = [now?.right_add, now?.left_add, now?.right_prism, now?.left_prism].some((v) => v != null);

  const upload = async (file: File | undefined) => {
    if (!file) return;
    const form = new FormData();
    form.append("file", file);
    setUploading(true);
    const { data, error } = await client
      .POST("/api/v1/store/me/prescription-files", {
        body: form as unknown as components["schemas"]["PrescriptionFileUploadRequest"],
      })
      .catch(() => ({ data: undefined, error: undefined })); // the network dropped: say so, and let them try again
    setUploading(false);
    if (data) setFileId(data.id);
    setErrors((e) => ({ ...e, file_id: data ? "" : messageOf(error, d.bag.failed) }));
  };

  const pick = (name: keyof Body, label: string, values: string[], show = (v: string) => power(v)) => (
    <span className="select">
      <select
        name={name}
        aria-label={label}
        defaultValue={(now?.[name as keyof Prescription] as string | null | undefined) ?? ""}
        aria-invalid={errors[name] ? true : undefined}
      >
        <option value="" />
        {values.map((v) => (
          <option key={v} value={v}>
            {Number(v) ? show(v) : d.pdp.noPower}
          </option>
        ))}
      </select>
    </span>
  );
  const sides = [
    ["right", d.pdp.rightEye, d.pdp.rightShort],
    ["left", d.pdp.leftEye, d.pdp.leftShort],
  ] as const;
  const rowErrors = (cols: string[]) =>
    sides.flatMap(([side]) => cols.map((c) => errors[`${side}_${c}`])).filter(Boolean);

  return (
    <form
      className="fsheet__form"
      noValidate
      onSubmit={async (e) => {
        e.preventDefault();
        const el = e.currentTarget;
        const f = new FormData(el);
        const text = (k: string) => String(f.get(k) ?? "").trim();
        const value = (k: string) => text(k) || null;
        const consent = f.get("consent") === "on";
        if (glasses && !consent) {
          setErrors({ consent: a.rxConsentNeeded });
          el.querySelector<HTMLElement>('[name="consent"]')?.focus();
          return;
        }
        const body: Body = {
          profile_name: text("profile_name"),
          prescriber_name: text("prescriber_name"),
          issued_on: value("issued_on"),
          expires_on: value("expires_on"),
          pd: eachEye ? null : value("pd"),
          right_pd: eachEye ? value("right_pd") : null,
          left_pd: eachEye ? value("left_pd") : null,
          file_id: fileId,
          consent,
        };
        for (const [side] of sides) {
          for (const k of ["sphere", "cylinder", "add", "prism"] as const) body[`${side}_${k}`] = value(`${side}_${k}`);
          body[`${side}_axis`] = text(`${side}_axis`) ? Number(text(`${side}_axis`)) : null;
          body[`${side}_base`] = (text(`${side}_base`) || "") as Body["right_base"];
        }
        setBusy(true);
        const { data, error } = now
          ? await client.PATCH("/api/v1/store/me/prescriptions/{prescription_id}", {
              params: { path: { prescription_id: now.id } },
              body,
            })
          : await client.POST("/api/v1/store/me/prescriptions", { body });
        setBusy(false);
        if (!data) {
          const fields = (error as ApiError).error?.field_messages ?? {};
          setErrors(Object.keys(fields).length ? fields : { profile_name: messageOf(error, d.bag.failed) });
          el.querySelector<HTMLElement>(`[name="${Object.keys(fields)[0] ?? "profile_name"}"]`)?.focus();
          return;
        }
        onSaved(data);
      }}
    >
      <div className="fsheet__body">
        <Field
          id="profile_name"
          label={a.rxName}
          help={a.rxNameHelp}
          required
          maxLength={60}
          defaultValue={now?.profile_name}
          error={errors.profile_name}
        />
        <p className="note">{a.rxCopy}</p>
        <div className="rxf" role="group" aria-label={d.pdp.power}>
          <span />
          <span>{a.rxSph}</span>
          <span>{a.rxCyl}</span>
          <span>{a.rxAxis}</span>
          {sides.map(([side, eye, short]) => (
            <div className="rxf__row" key={side}>
              <b title={eye}>{short}</b>
              {pick(`${side}_sphere`, `${eye} ${a.rxSph}`, POWERS)}
              {pick(`${side}_cylinder`, `${eye} ${a.rxCyl}`, CYLINDERS)}
              <input
                name={`${side}_axis`}
                aria-label={`${eye} ${a.rxAxis}`}
                type="number"
                inputMode="numeric"
                min={0}
                max={180}
                dir="ltr"
                defaultValue={now?.[`${side}_axis`] ?? ""}
                aria-invalid={errors[`${side}_axis`] ? true : undefined}
              />
            </div>
          ))}
        </div>
        <p className="field__err" role="alert">
          {rowErrors(["sphere", "cylinder", "axis"]).join(" ")}
        </p>
        <details className="more" open={more}>
          <summary>{a.rxMore}</summary>
          <div className="rxf" role="group" aria-label={a.rxMore}>
            <span />
            <span>{a.rxAddPower}</span>
            <span>{a.rxPrism}</span>
            <span>{a.rxBase}</span>
            {sides.map(([side, eye, short]) => (
              <div className="rxf__row" key={side}>
                <b title={eye}>{short}</b>
                {pick(`${side}_add`, `${eye} ${a.rxAddPower}`, ADDS)}
                {pick(`${side}_prism`, `${eye} ${a.rxPrism}`, PRISMS, (v) => v)}
                <span className="select">
                  <select
                    name={`${side}_base`}
                    aria-label={`${eye} ${a.rxBase}`}
                    defaultValue={now?.[`${side}_base`] ?? ""}
                  >
                    <option value="" />
                    {BASES.map((b) => (
                      <option key={b} value={b}>
                        {a.rxBases[b]}
                      </option>
                    ))}
                  </select>
                </span>
              </div>
            ))}
          </div>
          <p className="field__err" role="alert">
            {rowErrors(["add", "prism", "base"]).join(" ")}
          </p>
        </details>
        <fieldset className="field rxpd">
          <legend>{a.rxPd}</legend>
          <div className="seg" role="group" aria-label={a.rxPd}>
            <button type="button" aria-pressed={!eachEye} onClick={() => setEachEye(false)}>
              {a.rxPdOne}
            </button>
            <button type="button" aria-pressed={eachEye} onClick={() => setEachEye(true)}>
              {a.rxPdEach}
            </button>
          </div>
          <div className="grid2 grid2--keep">
            {eachEye ? (
              sides.map(([side, eye]) => (
                <input
                  key={side}
                  name={`${side}_pd`}
                  aria-label={`${eye} PD`}
                  type="number"
                  inputMode="decimal"
                  step={0.5}
                  min={20}
                  max={42.5}
                  dir="ltr"
                  defaultValue={now?.[`${side}_pd`] ?? ""}
                />
              ))
            ) : (
              <input
                name="pd"
                aria-label="PD"
                type="number"
                inputMode="decimal"
                step={0.5}
                min={40}
                max={85}
                dir="ltr"
                defaultValue={now?.pd ?? ""}
              />
            )}
          </div>
          <p className="field__help">{a.rxPdHelp}</p>
          <p className="field__err" role="alert">
            {errors.pd || errors.right_pd || errors.left_pd}
          </p>
        </fieldset>
        <Field
          id="prescriber_name"
          label={a.rxPrescriber}
          maxLength={120}
          defaultValue={now?.prescriber_name}
          error={errors.prescriber_name}
        />
        <div className="grid2 grid2--keep">
          <Field
            id="issued_on"
            label={a.rxIssued}
            type="date"
            defaultValue={now?.issued_on ?? ""}
            error={errors.issued_on}
          />
          <Field
            id="expires_on"
            label={a.rxExpiry}
            type="date"
            defaultValue={now?.expires_on ?? ""}
            error={errors.expires_on}
          />
        </div>
        <Field id="rx-file" label={a.rxFile} help={a.rxFileHelp} error={errors.file_id}>
          {fileId ? (
            <p className="rxfile">
              <Icon name="check" size={16} /> {a.rxFileAttached}{" "}
              <button type="button" className="textbtn" onClick={() => setFileId(null)}>
                {a.rxFileRemove}
              </button>
            </p>
          ) : (
            <input
              id="rx-file"
              type="file"
              accept="image/jpeg,image/png,image/webp,application/pdf"
              disabled={uploading}
              aria-busy={uploading}
              aria-describedby="rx-file-help"
              onChange={(e) => void upload(e.target.files?.[0])}
            />
          )}
        </Field>
        {uploading && <p className="note">{a.rxFileBusy}</p>}
        <label className="check">
          <input
            type="checkbox"
            name="consent"
            defaultChecked={now?.consented}
            aria-invalid={errors.consent ? true : undefined}
            aria-describedby="rx-consent-err"
          />{" "}
          <span>{a.rxConsentGlasses}</span>
        </label>
        <p className="field__err" id="rx-consent-err" role="alert">
          {errors.consent}
        </p>
        <p className="note">{d.pdp.powerAdvice}</p>
        <p className="note">{a.rxConsent}</p>
      </div>
      <div className="fsheet__foot">
        <button type="button" className="textbtn" onClick={onCancel}>
          {a.cancelEdit}
        </button>
        <button className="btn" type="submit" disabled={busy || uploading} aria-busy={busy}>
          {a.rxSave}
        </button>
      </div>
    </form>
  );
}

/** Saved prescriptions as cards; a panel to add or edit one. */
export function Prescriptions({ lang, d }: { lang: Locale; d: RxStrings }) {
  const { toast } = useShop();
  const a = d.account;
  const [list, setList] = useState<Prescription[] | null>(null);
  const [editing, setEditing] = useState<Prescription | "new" | null>(null);
  const [failed, setFailed] = useState(false);
  const load = () =>
    client.GET("/api/v1/store/me/prescriptions").then(
      ({ data }) => (data ? (setFailed(false), setList(data)) : setFailed(true)),
      () => setFailed(true),
    );
  useEffect(() => {
    void load();
  }, []);

  const now = editing === "new" || !editing ? null : editing;

  if (failed) return <LoadFailed d={d.error} onRetry={() => void load()} />;
  if (list === null) return <Skeleton shape="rows" lang={lang} />;
  const add = (
    <button type="button" className="btn" onClick={() => setEditing("new")}>
      <Icon name="plus" size={16} /> {a.rxAdd}
    </button>
  );
  return (
    <>
      {list.length ? (
        <>
          <div className="acctbar">
            <p>{a.rxEmptyText}</p>
            {add}
          </div>
          <ul className="acards">
            {list.map((p) => (
              <li className="acard" key={p.id}>
                <div className="acard__t">
                  <h3>{p.profile_name}</h3>
                  {p.verification_status === "verified" && (
                    <span className="tag">
                      <Icon name="check" size={12} /> {a.rxChecked}
                    </span>
                  )}
                </div>
                <dl className="plate">
                  {(
                    [
                      [d.pdp.rightEye, p.right_sphere],
                      [d.pdp.leftEye, p.left_sphere],
                    ] as const
                  )
                    .filter(([, value]) => value != null)
                    .map(([label, value]) => (
                      <div key={label}>
                        <dt>{label}</dt>
                        <dd>{power(value!)}</dd>
                      </div>
                    ))}
                </dl>
                {p.file_id != null && <p className="muted">{a.rxFileAttached}</p>}
                {p.expires_on && (
                  <p className="muted">
                    {t(a.rxExpires, {
                      date: new Date(`${p.expires_on}T12:00:00`).toLocaleDateString(
                        lang === "ar" ? "ar-QA-u-nu-latn" : "en-GB",
                        { day: "numeric", month: "short", year: "numeric" },
                      ),
                    })}
                  </p>
                )}
                <div className="acard__do">
                  <button
                    type="button"
                    className="textbtn"
                    aria-label={t(a.rxEditOf, { name: p.profile_name })}
                    onClick={() => setEditing(p)}
                  >
                    {a.rxEdit}
                  </button>
                  <button
                    type="button"
                    className="textbtn textbtn--danger"
                    aria-label={t(a.rxDeleteOf, { name: p.profile_name })}
                    onClick={async () => {
                      if (!confirm(t(a.rxDeleteConfirm, { name: p.profile_name }))) return;
                      const { error } = await client.DELETE("/api/v1/store/me/prescriptions/{prescription_id}", {
                        params: { path: { prescription_id: p.id } },
                      });
                      if (error) return toast(messageOf(error, d.bag.failed), "error");
                      void load();
                    }}
                  >
                    {a.removeAddress}
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </>
      ) : (
        <EmptyState icon="eye" title={a.rxEmpty} text={a.rxEmptyText} action={add} />
      )}
      <Sheet
        title={now ? a.rxEdit : a.rxAdd}
        close={d.common.close}
        open={Boolean(editing)}
        onClose={() => setEditing(null)}
      >
        {editing && (
          <RxForm
            key={now?.id ?? "new"}
            d={d}
            now={now}
            onCancel={() => setEditing(null)}
            onSaved={() => {
              toast(a.rxSaved);
              setEditing(null);
              void load();
            }}
          />
        )}
      </Sheet>
    </>
  );
}
