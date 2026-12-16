"use client";

import { useEffect, useState } from "react";

import type { Dictionary } from "@/app/[lang]/dictionaries";
import { useCommerce } from "@/components/commerce";
import { Field } from "@/components/Field";
import { useShop } from "@/components/providers";
import { Sheet } from "@/components/Sheet";
import { Skeleton } from "@/components/Skeleton";
import { EmptyState, Icon, LoadFailed } from "@/components/ui";
import type { Locale } from "@/lib/api";
import type { components } from "@/lib/api-schema";
import { client, messageOf, type ApiError } from "@/lib/client";
import { t } from "@/lib/format";

type Reminder = components["schemas"]["Reminder"];
type Strings = Pick<Dictionary, "account" | "bag" | "common" | "error">;

const localDate = (offsetDays = 0) => {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

/** A repeating calendar event (.ics), so the phone reminds the shopper even without email. */
function calendarFile(r: Reminder, title: string) {
  const text = title.replace(/[\\,;]/g, (c) => `\\${c}`);
  const stamp = new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d+/, "");
  const ics = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//PRIMZEE//Lens reminders//EN",
    "BEGIN:VEVENT",
    `UID:primzee-lens-reminder-${r.id}@primzee.com`,
    `DTSTAMP:${stamp}`,
    `DTSTART;VALUE=DATE:${r.next_due_on.replaceAll("-", "")}`,
    `RRULE:FREQ=DAILY;INTERVAL=${r.interval_days}`,
    `SUMMARY:${text}`,
    "BEGIN:VALARM",
    "TRIGGER:PT9H",
    "ACTION:DISPLAY",
    `DESCRIPTION:${text}`,
    "END:VALARM",
    "END:VEVENT",
    "END:VCALENDAR",
  ].join("\r\n");
  const url = URL.createObjectURL(new Blob([ics], { type: "text/calendar" }));
  Object.assign(document.createElement("a"), { href: url, download: "primzee-lens-reminder.ics" }).click();
  URL.revokeObjectURL(url);
}

/** "Time for fresh lenses": emailed on the date (WhatsApp once approved), or added to the phone's calendar. */
export function Reminders({ lang, d }: { lang: Locale; d: Strings }) {
  const { reminderDays, channels } = useCommerce();
  const { toast } = useShop();
  const a = d.account;
  const [list, setList] = useState<Reminder[] | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [adding, setAdding] = useState(false);
  const [failed, setFailed] = useState(false);
  const load = () =>
    client.GET("/api/v1/store/me/reminders").then(
      ({ data }) => (data ? (setFailed(false), setList(data)) : setFailed(true)),
      () => setFailed(true),
    );
  useEffect(() => {
    void load();
  }, []);
  const every = (n: number) => (n === 1 ? a.reminderDaily : t(a.reminderEvery, { n }));
  const when = (iso: string) =>
    new Date(`${iso}T12:00:00`).toLocaleDateString(lang === "ar" ? "ar-QA-u-nu-latn" : "en-GB", {
      weekday: "short",
      day: "numeric",
      month: "long",
    });
  const patch = async (r: Reminder, body: { is_active?: boolean }) => {
    await client.PATCH("/api/v1/store/me/reminders/{reminder_id}", {
      params: { path: { reminder_id: r.id } },
      body,
    });
    void load();
  };

  if (failed) return <LoadFailed d={d.error} onRetry={() => void load()} />;
  if (list === null) return <Skeleton shape="rows" lang={lang} />;
  const add = (
    <button type="button" className="btn" onClick={() => setAdding(true)}>
      <Icon name="plus" size={16} /> {a.reminderAdd}
    </button>
  );
  return (
    <>
      {list.length ? (
        <>
          <div className="acctbar">
            <p>{a.reminderEmptyText}</p>
            {add}
          </div>
          <ul className="acards">
            {list.map((r) => (
              <li className="acard" key={r.id}>
                <div className="acard__t">
                  <h3>{r.reminder_label}</h3>
                  {!r.is_active && <span className="tag">{a.reminderPausedLabel}</span>}
                </div>
                <p className="muted">
                  {r.is_active && (
                    <>
                      <b>{t(a.reminderNext, { date: when(r.next_due_on) })}</b>
                      <br />
                    </>
                  )}
                  {every(r.interval_days)}
                </p>
                <button
                  type="button"
                  className="btn btn--ghost"
                  onClick={async () => {
                    await client.POST("/api/v1/store/me/reminders/{reminder_id}/replaced", {
                      params: { path: { reminder_id: r.id } },
                    });
                    toast(a.reminderReplacedToast);
                    void load();
                  }}
                >
                  {a.reminderReplaced}
                </button>
                <div className="acard__do">
                  <button
                    type="button"
                    className="textbtn"
                    onClick={() => calendarFile(r, t(a.reminderCalendarTitle, { label: r.reminder_label }))}
                  >
                    {a.reminderCalendar}
                  </button>
                  <button type="button" className="textbtn" onClick={() => void patch(r, { is_active: !r.is_active })}>
                    {r.is_active ? a.reorderPause : a.reorderResume}
                  </button>
                  <button
                    type="button"
                    className="textbtn textbtn--danger"
                    onClick={async () => {
                      await client.DELETE("/api/v1/store/me/reminders/{reminder_id}", {
                        params: { path: { reminder_id: r.id } },
                      });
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
        <EmptyState icon="bell" title={a.reminderEmpty} text={a.reminderEmptyText} action={add} />
      )}
      <Sheet
        title={a.reminderAdd}
        close={d.common.close}
        open={adding}
        onClose={() => {
          setErrors({});
          setAdding(false);
        }}
      >
        <form
          className="fsheet__form"
          noValidate
          onSubmit={async (e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            const body = {
              reminder_label: String(f.get("reminder_label") ?? "").trim(),
              interval_days: Number(f.get("interval_days")),
              next_due_on: String(f.get("next_due_on") ?? ""),
            };
            if (!body.reminder_label) return setErrors({ reminder_label: a.reminderNameMissing });
            setBusy(true);
            const { error } = await client.POST("/api/v1/store/me/reminders", { body });
            setBusy(false);
            if (error) {
              const fields = (error as ApiError).error?.field_messages ?? {};
              return setErrors(
                Object.keys(fields).length ? fields : { reminder_label: messageOf(error, d.bag.failed) },
              );
            }
            setErrors({});
            setAdding(false);
            toast(a.reminderSaved);
            void load();
          }}
        >
          <div className="fsheet__body">
            <Field
              id="reminder_label"
              label={a.reminderName}
              help={a.reminderNameHelp}
              required
              maxLength={80}
              error={errors.reminder_label}
            />
            <Field id="interval_days" label={a.reminderInterval} error={errors.interval_days}>
              <span className="select">
                <select
                  id="interval_days"
                  name="interval_days"
                  defaultValue={reminderDays.includes(30) ? 30 : reminderDays[0]}
                >
                  {reminderDays.map((n) => (
                    <option key={n} value={n}>
                      {every(n)}
                    </option>
                  ))}
                </select>
              </span>
            </Field>
            <Field
              id="next_due_on"
              label={a.reminderFirst}
              type="date"
              required
              min={localDate()}
              defaultValue={localDate(30)}
              error={errors.next_due_on}
            />
            <p className="note">{channels.length ? a.reminderNote : a.reminderNoteCalendar}</p>
          </div>
          <div className="fsheet__foot">
            <button type="button" className="textbtn" onClick={() => setAdding(false)}>
              {a.cancelEdit}
            </button>
            <button className="btn" type="submit" disabled={busy} aria-busy={busy}>
              {a.reminderSave}
            </button>
          </div>
        </form>
      </Sheet>
    </>
  );
}
