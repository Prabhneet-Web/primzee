"use client";

import { useRouter } from "next/navigation";
import { useEffect, useLayoutEffect, useOptimistic, useRef, useState, useTransition } from "react";

import type { Dictionary } from "@/app/[lang]/dictionaries";
import { OPEN, still } from "@/components/open";
import { OptionPic } from "@/components/shapes";
import { Sheet } from "@/components/Sheet";
import { Icon } from "@/components/ui";
import type { Locale } from "@/lib/api";
import { client } from "@/lib/client";
import { money, power, t } from "@/lib/format";

import { leadOf, markBusy, shopUrl, type Filter, type ShopState } from "./state";
import { Turn } from "./Turn";

type Props = {
  lang: Locale;
  d: Dictionary["shop"];
  state: ShopState;
  count: number;
  styles: string; // the count in words: "45 styles"
  filters: Filter[]; // this category's, as set in Admin; none while looking through everything
  price: { min: number; max: number };
  slug?: string; // the category looked through; none is everything
  turn?: [string, string]; // the words for a card's first and second photo
};

let before: number | undefined; // the count last on screen, on any page of the shop

/**
 * One slim row that stays in reach: the count, what the photos show (Turn), Filters and Sort. What's applied is a row
 * of chips under it. The filter most shoppers use (colour, frame shape, lash style) is in the band as pictures (Band);
 * once that has scrolled away, the chosen picture takes the count's place and goes back to them. Everything else waits
 * in the Filters panel (a side panel on wide screens, a bottom sheet on phones). Which filter goes where is each
 * category's setting, from the API.
 */
export function ShopBar(props: Props) {
  const { lang, d, state, count, styles, filters, price, slug, turn } = props;
  const lead = leadOf(filters);
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [gone, drop] = useOptimistic<string | undefined>(undefined); // the chip just taken off
  const bar = useRef<HTMLDivElement>(null);
  const [draft, setDraft] = useState<ShopState | null>(null); // the panel's choices until "Show results"

  const [found, setFound] = useState<number>(); // how many the panel's choices give
  const [folded, setFolded] = useState(false); // the band is out of sight
  const counter = useRef<HTMLSpanElement>(null);

  useEffect(() => (pending ? markBusy() : undefined), [pending]);
  // The number turns over when it changes, from whichever page of the shop.
  useLayoutEffect(() => {
    if (before !== undefined && before !== count && !still())
      counter.current?.animate({ transform: ["translateY(60%)", "none"] }, { duration: 340, easing: OPEN });
    before = count;
  }, [count]);
  useEffect(() => {
    const band = document.querySelector(".shophead .looks");
    if (!band) return;
    const io = new IntersectionObserver(([e]) => setFolded(!e.isIntersecting && e.boundingClientRect.top < 0));
    io.observe(band);
    return () => io.disconnect();
  }, []);
  useEffect(() => {
    if (!draft) return;
    let stale = false;
    const ask = setTimeout(async () => {
      const { data } = await client.GET("/api/v1/store/products", {
        params: {
          query: {
            category: slug,
            attributes: Object.fromEntries(Object.entries(draft.pick).filter(([, v]) => v)) as Record<string, string>,
            q: draft.q,
            price_max: draft.max,
            on_sale: draft.view === "offers" || undefined,
            page_size: 1,
          },
        },
      });
      if (!stale) setFound(data?.count);
    }, 200);
    return () => {
      stale = true;
      clearTimeout(ask);
    };
  }, [draft, slug]);

  const go = (next: Partial<ShopState>, chip?: string) => {
    // From halfway down, the new list is read from its start: the bar stays where it is, its first products under it.
    const list = bar.current!.parentElement!;
    if (list.getBoundingClientRect().top < 0) list.scrollIntoView({ behavior: "instant" });
    startTransition(() => {
      drop(chip);
      router.push(shopUrl(lang, { ...state, page: undefined, ...next }, lead?.attribute_code), { scroll: false });
    });
  };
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
  // What's applied beyond the band's pictures and search field, each removable in one tap.
  const every: [string, Partial<ShopState>][] = [
    ...(state.q && state.view !== "search" ? [[`“${state.q}”`, { q: undefined }] as [string, Partial<ShopState>]] : []),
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
  const applied = every.filter(([label]) => label !== gone);
  const filtersApplied = applied.filter(([, clear]) => !("q" in clear)).length; // the search isn't in the panel

  const chosen = lead?.options.find((o) => o.value === state.pick[lead.attribute_code]);

  return (
    <>
      <div className="shopbar" ref={bar} data-folded={(folded && Boolean(lead)) || undefined}>
        <div className="wrap shopbar__in">
          <div className="shopbar__at">
            <p className="shopbar__count" aria-live="polite">
              <span ref={counter}>{styles}</span>
            </p>
            {lead && (
              <button
                type="button"
                className="shopbar__pic"
                inert={!folded}
                aria-label={t(d.filterBy, { name: lead.attribute_name })}
                onClick={() => {
                  scrollTo({ top: 0, behavior: still() ? "instant" : "smooth" });
                  document.querySelector<HTMLElement>(".looks [aria-current]")?.focus({ preventScroll: true });
                }}
              >
                <span className="looks__pic">
                  {chosen ? <OptionPic of={lead.attribute_code} option={chosen} /> : <Icon name="grid" size={18} />}
                </span>
              </button>
            )}
          </div>
          {turn && <Turn of={slug!} words={turn} label={d.showLabel} />}
          <div className="shopbar__tools">
            <button type="button" className="shopbar__tool" aria-haspopup="dialog" onClick={() => setDraft(state)}>
              <Icon name="sliders" size={20} />
              <span>{filtersApplied ? t(d.filtersCount, { n: filtersApplied }) : d.filters}</span>
              {filtersApplied > 0 && <b aria-hidden="true">{filtersApplied}</b>}
            </button>
            <label className="shopbar__tool">
              <SortIcon />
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
      </div>
      {applied.length > 0 && (
        <div className="wrap">
          <div className="chips shopapplied">
            {applied.map(([label, clear]) => (
              <button
                key={label}
                type="button"
                className="chip"
                onClick={(e) => {
                  // This one goes: a keyboard carries on from the next, or from the filters.
                  const { nextElementSibling: next, previousElementSibling: last } = e.currentTarget;
                  const bar = e.currentTarget.closest(".wrap")?.previousElementSibling;
                  const on = next ?? last ?? bar?.querySelector(".shopbar__tool");
                  (on as HTMLElement | null | undefined)?.focus({ preventScroll: true });
                  go(clear, label);
                }}
                aria-label={t(d.remove, { name: label })}
              >
                {label} <Icon name="close" size={14} />
              </button>
            ))}
          </div>
        </div>
      )}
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
                {d.showResults} {found !== undefined && <span className="tnum">({found})</span>}
              </button>
            </div>
          </>
        )}
      </Sheet>
    </>
  );
}

/** Two arrows, up and down (the shop's icon set has none). */
const SortIcon = () => (
  <svg
    className="i"
    width={20}
    height={20}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={1.4}
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <path d="M8 19V5M4.5 8.5 8 5l3.5 3.5M16 5v14m-3.5-3.5L16 19l3.5-3.5" />
  </svg>
);
