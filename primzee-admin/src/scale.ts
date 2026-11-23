/** Axis maths for src/charts.tsx, kept free of the browser so `npm test` can check it with plain Node. */

/**
 * The y-axis: about four clean steps (1, 2, 2.5 or 5 × a power of ten) from a round floor to a round ceiling, so
 * ticks read 0 / 5,000 / 10,000 / 15,000, never 4.5K or 13.5K. Ticks are in full under 10,000 and compact once the
 * axis reaches it, one style per axis. `integer`: counts never get a half step.
 */
export function scale(values: number[], { integer = false, unit = "", locale = "en" } = {}) {
  const hi = Math.max(0, ...values);
  const lo = Math.min(0, ...values);
  const raw = (hi - lo || 4) / 4; // nothing to show: a plain 0 to 1 axis
  const mag = 10 ** Math.floor(Math.log10(raw));
  const steps = (integer ? [1, 2, 5, 10] : [1, 2, 2.5, 5, 10]).map((m) => Math.max(m * mag, integer ? 1 : 0));
  const step = steps.find((x) => x >= raw) ?? steps[steps.length - 1];
  const from = Math.floor(lo / step) * step;
  const to = Math.max(Math.ceil(hi / step) * step, step);
  const ticks: number[] = [];
  for (let v = from; v <= to + step / 2; v += step) ticks.push(Math.round(v * 1000) / 1000);
  const fmt = new Intl.NumberFormat(
    locale,
    Math.max(Math.abs(from), to) >= 10000 ? { notation: "compact", maximumFractionDigits: 1 } : {},
  );
  return { domain: [from, to] as [number, number], ticks, tickFormatter: (v: number) => `${fmt.format(v)}${unit}` };
}

/** Every value of `keys` in `rows`, for scale(). */
export const values = (rows: Record<string, unknown>[], keys: string[]) =>
  rows.flatMap((r) => keys.map((k) => Number(r[k] ?? 0)));

/** Month ticks (months as YYYY-MM-DD): the year only at January and at the first month, so 12 fit. */
export function monthTicks(months: string[], format: (m: string, withYear: boolean) => string) {
  return months.map((m, i) => format(m, i === 0 || m.slice(5, 7) === "01"));
}
