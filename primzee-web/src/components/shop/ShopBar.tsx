"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";

import type { Dictionary } from "@/app/[lang]/dictionaries";
import { Sheet } from "@/components/Sheet";
import { Icon } from "@/components/ui";
import type { Locale } from "@/lib/api";
import { money, power, t } from "@/lib/format";

import { leadOf, shopUrl, type Filter, type ShopState } from "./state";

type Props = {
  lang: Locale;
  d: Dictionary["shop"];
  state: ShopState;
  count: number;
  styles: { one: string; many: string }; // "1 style" / "{n} styles"
  filters: Filter[]; // this category's, as set in Admin; none while looking through everything
  price: { min: number; max: number };
};

/**
 * One slim row that stays in reach: the count, what's applied (removable chips), Filters and Sort. The filter most
 * shoppers use (colour, frame shape, lash style) is in the page's header as pictures (ShopPage); everything else waits
 * in the Filters panel (a side panel on wide screens, a bottom sheet on phones). Which filter goes where is each
 * category's setting, from the API.
 */
export function ShopBar(props: Props) {
  const { lang, d, state, count, styles, filters, price } = props;
  const lead = leadOf(filters);
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const bar = useRef<HTMLDivElement>(null);
  const [draft, setDraft] = useState<ShopState | null>(null); // the panel's choices until "Show results"

  // The grid below reads the same URL; mark it busy while new results load. Found relative to this bar, not by
  // id: Next keeps previous routes mounted (hidden), so the document can hold another #shopgrid.
  useEffect(() => {
    bar.current?.nextElementSibling?.querySelector(".grid")?.setAttribute("aria-busy", String(pending));
  }, [pending]);
  const go = (next: Partial<ShopState>) =>
    startTransition(() =>
      router.push(shopUrl(lang, { ...state, page: undefined, ...next }, lead?.attribute_code), { scroll: false }),
    );
  const picked = (s: ShopState, code: string, value?: string): Partial<ShopState> => ({
    pick: { ...s.pick, [code]: value },
  });

  const chip = (pressed: boolean, label: string, onClick: () => void) => (
    <button type="button" className="chip" aria-pressed={pressed} onClick={onClick} key={label}>
      {label}
    </button>
  );
  const isOn = (f: Filter) => f.data_type === "boolean";
  /** A filter with one answer tells nobody anything, unless it's the one already chosen. */
  const offered = filters.filter((f) => isOn(f) || f.options.length > 1 || state.pick[f.attribute_code]);

  /** The filters of one place, each with the yes/no ones that follow it ("Suits dark eyes" sits under Effect). */
  const groups = (place: "main" | "more", s: ShopState, apply: (next: Partial<ShopState>) => void) =>
    offered
      .filter((f) => f.filter_place === place)
      .reduce<Filter[][]>((all, f) => {
        if (isOn(f) && all.length) all[all.length - 1].push(f);
        else all.push([f]);
        return all;
      }, [])
      .map((group) => {
        const [first] = group;
        const code = first.attribute_code;
        if (first.data_type === "number")
          // ponytail: lens power is the only number shoppers filter by; a second one needs its own words here
          return (
            <label className="fgroup" key={code}>
              <span className="fgroup__t">{first.attribute_name}</span>
              <span className="select">
                <select
                  value={s.pick[code] ?? ""}
                  title={d.powerHelp}
                  onChange={(e) => apply(picked(s, code, e.target.value || undefined))}
                >
                  <option value="">{d.anyPower}</option>
                  {first.options.map((p) => (
                    <option key={p.value} value={p.value}>
                      {power(p.value)}
                    </option>
                  ))}
                </select>
              </span>
              <small className="fgroup__help">{d.powerHelp}</small>
            </label>
          );
        // Toggles: tap again to clear. Wear also has "Any wear".
        const toggle = (f: Filter, value: string, label: string) => {
          const on = s.pick[f.attribute_code] === value;
          return chip(on, label, () => apply(picked(s, f.attribute_code, on ? undefined : value)));
        };
        return (
          <div className="fgroup" key={code}>
            {!isOn(first) && <p className="fgroup__t">{first.attribute_name}</p>}
            <div className="chips" role="group" aria-label={first.attribute_name}>
              {code === "replacement_schedule" && chip(!s.pick[code], d.anyWear, () => apply(picked(s, code)))}
              {group.flatMap((f) =>
                isOn(f)
                  ? [toggle(f, "true", f.attribute_name)]
                  : f.options.map((o) => toggle(f, o.value, o.value_label)),
              )}
            </div>
          </div>
        );
      });

  // The panel edits a draft that "Show results" applies, so nothing navigates while it's open.
  const controls = (s: ShopState, apply: (next: Partial<ShopState>) => void) => {
    const max = s.max ?? price.max;
    const more = groups("more", s, apply);
    return (
      <>
        {groups("main", s, apply)}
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
        {more.length > 0 && (
          <details className="more" open={filters.some((f) => f.filter_place === "more" && s.pick[f.attribute_code])}>
            <summary>{d.moreFilters}</summary>
            <div className="fmore__in">{more}</div>
          </details>
        )}
      </>
    );
  };
  // What's applied beyond the header's pictures, each removable in one tap.
  const applied: [string, Partial<ShopState>][] = [
    ...(state.q ? [[`“${state.q}”`, { q: undefined }] as [string, Partial<ShopState>]] : []),
    ...filters
      .filter((f) => f !== lead && state.pick[f.attribute_code])
      .map((f): [string, Partial<ShopState>] => {
        const value = state.pick[f.attribute_code]!;
        const label = f.options.find((o) => o.value === value)?.value_label ?? value;
        return [
          isOn(f) ? f.attribute_name : f.data_type === "number" ? power(value) : label,
          picked(state, f.attribute_code),
        ];
      }),
    ...(state.max
      ? [[t(d.upTo, { price: money(state.max, lang) }), { max: undefined }] as [string, Partial<ShopState>]]
      : []),
  ];
  const filtersApplied = applied.filter(([, clear]) => !("q" in clear)).length; // the search isn't in the panel

  return (
    <div className="shopbar" ref={bar}>
      <div className="wrap shopbar__in">
        <p className="shopbar__count" aria-live="polite">
          {count === 1 ? styles.one : t(styles.many, { n: count })}
        </p>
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
        <div className="shopbar__tools">
          <button type="button" className="chip shopbar__more" aria-haspopup="dialog" onClick={() => setDraft(state)}>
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
      </div>
      <Sheet title={d.filters} close={d.closeFilters} open={Boolean(draft)} onClose={() => setDraft(null)}>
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
                    pick: lead ? { [lead.attribute_code]: draft.pick[lead.attribute_code] } : {},
                    max: undefined,
                  })
                }
              >
                {d.clearAll}
              </button>
              <button
                type="button"
                className="btn"
                onClick={() => {
                  go(draft);
                  setDraft(null);
                }}
              >
                {d.showResults}
              </button>
            </div>
          </>
        )}
      </Sheet>
    </div>
  );
}
