"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition, type CSSProperties } from "react";

import type { Dictionary } from "@/app/[lang]/dictionaries";
import { Icon } from "@/components/ui";
import type { Locale } from "@/lib/api";
import { money, power, t } from "@/lib/format";

import { shopUrl, type ShopState } from "./state";

type Option = { value: string; value_label: string; color_hex: string };

type Props = {
  lang: Locale;
  d: Dictionary["shop"];
  state: ShopState;
  count: number;
  styles: { one: string; many: string }; // "1 style" / "{n} styles"
  families: Option[];
  wears: Option[];
  effects: Option[];
  powers: Option[];
  names: { wear?: string; effect?: string; power?: string }; // attribute names from the catalogue (Admin)
  darkLabel?: string; // the attribute's name from the catalogue (Admin › Colours and options); none: no filter
  price: { min: number; max: number };
};

/**
 * One row: colour (the filter most shoppers use), the count, Filters and Sort. Everything else waits in the Filters
 * panel (a side panel on wide screens, a bottom sheet on phones); what's applied shows as removable chips.
 */
export function ShopBar(props: Props) {
  const { lang, d, state, count, styles, families, wears, effects, powers, names, darkLabel, price } = props;
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const bar = useRef<HTMLDivElement>(null);
  const sheet = useRef<HTMLDialogElement>(null);
  const [draft, setDraft] = useState<ShopState | null>(null); // the panel's choices until "Show results"

  // The grid below reads the same URL; mark it busy while new results load. Found relative to this bar, not by
  // id: Next keeps previous routes mounted (hidden), so the document can hold another #shopgrid.
  useEffect(() => {
    bar.current?.nextElementSibling?.querySelector(".grid")?.setAttribute("aria-busy", String(pending));
  }, [pending]);
  // A panel left open when this bar goes away (Next keeps hidden routes mounted) would leave the page inert.
  useEffect(() => {
    const dialog = sheet.current;
    return () => dialog?.close();
  }, []);

  const go = (next: Partial<ShopState>) =>
    startTransition(() => router.push(shopUrl(lang, { ...state, ...next }), { scroll: false }));

  const chip = (pressed: boolean, label: string, onClick: () => void, hex?: string) => (
    <button type="button" className="chip" aria-pressed={pressed} onClick={onClick} key={label}>
      {hex && <i className="dot" style={{ "--c": hex } as CSSProperties} />}
      {label}
    </button>
  );
  const group = (title: string | undefined, label: string, body: React.ReactNode) => (
    <div className="fgroup">
      {title && <p className="fgroup__t">{title}</p>}
      <div className="chips" role="group" aria-label={title ?? label}>
        {body}
      </div>
    </div>
  );

  // The panel edits a draft that "Show results" applies, so nothing navigates while it's open.
  const controls = (s: ShopState, apply: (next: Partial<ShopState>) => void) => {
    const max = s.max ?? price.max;
    return (
      <>
        {group(names.wear, d.byWear, [
          chip(!s.wear, d.anyWear, () => apply({ wear: undefined })),
          ...wears.map((w) => chip(s.wear === w.value, w.value_label, () => apply({ wear: w.value }))),
        ])}
        {group(names.effect, d.byEffect, [
          // toggles: tap again to clear
          ...effects.map((e) =>
            chip(s.effect === e.value, e.value_label, () =>
              apply({ effect: s.effect === e.value ? undefined : e.value }),
            ),
          ),
          ...(darkLabel ? [chip(!!s.dark, darkLabel, () => apply({ dark: !s.dark }))] : []),
        ])}
        <label className="fgroup">
          <span className="fgroup__t">{names.power ?? d.myPower}</span>
          <span className="select">
            <select
              value={s.power ?? ""}
              title={d.powerHelp}
              onChange={(e) => apply({ power: e.target.value || undefined })}
            >
              <option value="">{d.anyPower}</option>
              {powers.map((p) => (
                <option key={p.value} value={p.value}>
                  {power(p.value)}
                </option>
              ))}
            </select>
          </span>
          <small className="fgroup__help">{d.powerHelp}</small>
        </label>
        <label className="fgroup range">
          <span className="fgroup__t">
            {t(d.upTo, { price: "" })}
            <b>{money(max, lang)}</b>
          </span>
          <input
            type="range"
            min={price.min}
            max={price.max}
            step={5}
            value={max}
            aria-label={d.maxPrice}
            aria-valuetext={money(max, lang)}
            onChange={(e) => {
              const v = Number(e.target.value);
              apply({ max: v >= price.max ? undefined : v });
            }}
          />
        </label>
      </>
    );
  };
  const openSheet = () => {
    setDraft(state);
    sheet.current?.showModal();
  };
  const showResults = () => {
    sheet.current?.close();
    if (draft) go(draft);
  };
  // What's applied beyond the colour, each removable in one tap.
  const applied: [string, Partial<ShopState>][] = [
    ...(state.q ? [[`“${state.q}”`, { q: undefined }] as [string, Partial<ShopState>]] : []),
    ...wears
      .filter((w) => w.value === state.wear)
      .map((w): [string, Partial<ShopState>] => [w.value_label, { wear: undefined }]),
    ...effects
      .filter((e) => e.value === state.effect)
      .map((e): [string, Partial<ShopState>] => [e.value_label, { effect: undefined }]),
    ...(state.dark && darkLabel ? [[darkLabel, { dark: false }] as [string, Partial<ShopState>]] : []),
    ...(state.power ? [[power(state.power), { power: undefined }] as [string, Partial<ShopState>]] : []),
    ...(state.max
      ? [[t(d.upTo, { price: money(state.max, lang) }), { max: undefined }] as [string, Partial<ShopState>]]
      : []),
  ];
  const filtersApplied = applied.filter(([, clear]) => !("q" in clear)).length; // the search isn't in the panel

  return (
    <div className="shopbar" ref={bar}>
      <div className="wrap shopbar__in">
        <div className="chips chips--row" role="group" aria-label={d.byFamily}>
          {chip(!state.family, d.all, () => go({ family: undefined }))}
          {families.map((f) =>
            chip(state.family === f.value, f.value_label, () => go({ family: f.value }), f.color_hex),
          )}
        </div>
        <div className="shopbar__tools">
          <p className="shopbar__count" aria-live="polite">
            {count === 1 ? styles.one : t(styles.many, { n: count })}
          </p>
          <button type="button" className="chip shopbar__more" aria-haspopup="dialog" onClick={openSheet}>
            <Icon name="sliders" size={18} />
            {filtersApplied ? t(d.filtersCount, { n: filtersApplied }) : d.filters}
          </button>
          <label className="select select--inline">
            <span className="sr-only">{d.sortBy}</span>
            <select value={state.sort ?? "featured"} onChange={(e) => go({ sort: e.target.value })}>
              {Object.entries(d.sort).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>
        </div>
        {applied.length > 0 && (
          <div className="chips shopbar__applied">
            {applied.map(([label, clear]) => (
              <button
                key={label}
                type="button"
                className="chip"
                onClick={() => go(clear)}
                aria-label={t(d.remove, { name: label })}
              >
                {label} <Icon name="close" size={14} />
              </button>
            ))}
          </div>
        )}
      </div>
      <dialog
        className="fsheet"
        ref={sheet}
        aria-labelledby="fsheet-t"
        onClose={() => setDraft(null)}
        onClick={(e) => e.target === sheet.current && sheet.current?.close()}
      >
        <div className="fsheet__head">
          <h2 id="fsheet-t">{d.filters}</h2>
          <button type="button" className="iconbtn" aria-label={d.closeFilters} onClick={() => sheet.current?.close()}>
            <Icon name="close" size={20} />
          </button>
        </div>
        {draft && (
          <>
            <div className="fsheet__body">{controls(draft, (next) => setDraft({ ...draft, ...next }))}</div>
            <div className="fsheet__foot">
              <button
                type="button"
                className="textbtn"
                onClick={() =>
                  setDraft({
                    ...draft,
                    wear: undefined,
                    effect: undefined,
                    dark: false,
                    power: undefined,
                    max: undefined,
                  })
                }
              >
                {d.clearAll}
              </button>
              <button type="button" className="btn" onClick={showResults}>
                {d.showResults}
              </button>
            </div>
          </>
        )}
      </dialog>
    </div>
  );
}
