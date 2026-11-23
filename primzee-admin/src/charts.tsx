/**
 * The admin's chart kit, so every chart reads the same way (design-system/primzee-admin/MASTER.md, Charts).
 *
 * Colour does one job per chart and is validated, not eyeballed (dataviz validate_palette.js on the white card):
 * SERIES order plum, orange, blue, aqua passes every categorical check, worst neighbouring pair ΔE 21.9 under
 * colour blindness. Aqua sits under 3:1 on white, so every chart ships a visible table view (the relief rule).
 * RAMP is one plum hue light to dark for magnitude. Status colours never stand in for a series.
 *
 * Marks: bars at most 24px with a 4px rounded data end, square at the baseline; 2px lines; 8px markers with a
 * white ring; solid hairline grid; one y-axis per chart (never two scales). Time runs left to right in Arabic too.
 */
import { Card, Flex, Switch, Table, Typography } from "antd";
import { useId, useState, type ReactElement, type ReactNode } from "react";
import { Rectangle, ResponsiveContainer, type RectangleProps } from "recharts";

import { lang, locale, t } from "./i18n";
import { scale as axisScale } from "./scale";

export { monthTicks, values } from "./scale";

export const SERIES = ["#9B3F86", "#eb6834", "#2a78d6", "#1baf7a"] as const;
export const OTHER = "#B9B4B8"; // "Other" and context: recedes behind the series
export const TOTAL = "#3D3A3C"; // a net or total line: ink, not a series hue
export const INK_2 = "#69666B";
export const GRID = "#F0EEEF";
export const BASE = "#D9D6D8"; // the zero line and the x-axis
export const RAMP = ["#f5d2ea", "#e8b5d8", "#d492c1", "#bb6ea5", "#9d4d89", "#7e376c"] as const;
export const RAMP_INK = ["#1f1d1e", "#1f1d1e", "#1f1d1e", "#fff", "#fff", "#fff"] as const; // APCA-picked
export const LOSS = "#B3261E";

export type Series = {
  key: string;
  name: string;
  color: string;
  kind: "bar" | "line" | "total";
  format: (v: number) => string;
};

/** scale() with the admin's language for the tick numbers. Spread it onto <YAxis>. */
export const scale = (vals: number[], opts: { integer?: boolean; unit?: string } = {}) =>
  axisScale(vals, { ...opts, locale });

export const axisX = {
  tick: { fontSize: 12, fill: INK_2 },
  tickLine: false,
  axisLine: { stroke: BASE },
  minTickGap: 12,
} as const;
export const axisY = { tick: { fontSize: 12, fill: INK_2 }, tickLine: false, axisLine: false, width: 56 } as const;
export const barCursor = { fill: "rgba(155, 63, 134, 0.06)" };
export const lineCursor = { stroke: BASE, strokeWidth: 1 };
export const bar = { maxBarSize: 24, isAnimationActive: false } as const;

/** A bar whose rounded end is its data end: up for positive values, down for negative ones. */
export function DataEnd(props: unknown) {
  const p = props as RectangleProps & { value?: number | number[] };
  const v = Array.isArray(p.value) ? p.value[1] - p.value[0] : (p.value ?? 0);
  return <Rectangle {...p} radius={v < 0 ? [0, 0, 4, 4] : [4, 4, 0, 0]} />;
}

/** A stacked segment: only the top one rounds; a 2px white gap (not a border) separates the segments. */
export function stackShape(key: string) {
  return (props: unknown) => {
    const p = props as RectangleProps & { payload?: Record<string, unknown> };
    return (
      <Rectangle {...p} stroke="#fff" strokeWidth={2} radius={p.payload?.__top === key ? [4, 4, 0, 0] : [0, 0, 0, 0]} />
    );
  };
}

/** Only the last point gets a marker and its value: the end is the label that matters. */
export function endDot(lastIndex: number, color: string) {
  return (props: unknown) => {
    const p = props as { cx?: number; cy?: number; index?: number };
    if (p.index !== lastIndex || p.cx === undefined || p.cy === undefined) return <g key={`d${p.index}`} />;
    return <circle key="end" cx={p.cx} cy={p.cy} r={4} fill={color} stroke="#fff" strokeWidth={2} />;
  };
}

/** A white halo keeps a label legible where it crosses a mark (text never wears the series colour). */
const halo = { stroke: "#fff", strokeWidth: 4, paintOrder: "stroke" as const, strokeLinejoin: "round" as const };

export function endLabel(lastIndex: number, format: (v: number) => string) {
  return (props: unknown) => {
    const p = props as { x?: number; y?: number; value?: number; index?: number };
    if (p.index !== lastIndex || p.x === undefined || p.y === undefined || p.value === undefined) return null;
    return (
      <text x={p.x} y={p.y - 10} textAnchor="end" fontSize={12} fontWeight={600} fill="#1f1d1e" {...halo}>
        {format(Number(p.value))}
      </text>
    );
  };
}

/** The value on the last column's cap: the one number a column chart says out loud. */
export function capLabel(lastIndex: number, format: (v: number) => string) {
  return (props: unknown) => {
    const p = props as { x?: number; y?: number; width?: number; value?: number; index?: number };
    if (p.index !== lastIndex || p.x === undefined || p.y === undefined || !p.value) return null;
    return (
      <text
        x={p.x + (p.width ?? 0) / 2}
        y={p.y - 6}
        textAnchor="middle"
        fontSize={12}
        fontWeight={600}
        fill="#1f1d1e"
        {...halo}
      >
        {format(Number(p.value))}
      </text>
    );
  };
}

/** Tooltip: the value leads, the series name follows, keyed by a short stroke of its colour. */
export function Tip({
  active,
  payload,
  label,
  series,
}: {
  active?: boolean;
  payload?: { dataKey?: string | number; value?: number | string }[];
  label?: ReactNode;
  series: Series[];
}) {
  if (!active || !payload?.length) return null;
  const byKey = new Map(payload.map((p) => [String(p.dataKey), Number(p.value ?? 0)]));
  const full = (payload[0] as { payload?: { label?: ReactNode } }).payload?.label; // the tick may be shortened
  return (
    <div className="chart-tip" dir={lang === "ar" ? "rtl" : "ltr"}>
      <div className="chart-tip__label">{full ?? label}</div>
      {series
        .filter((s) => byKey.has(s.key))
        .map((s) => (
          <div key={s.key} className="chart-tip__row">
            <span className="chart-tip__key" style={{ background: s.color }} aria-hidden />
            <strong className="num">{s.format(byKey.get(s.key) ?? 0)}</strong>
            <span className="chart-tip__name">{s.name}</span>
          </div>
        ))}
    </div>
  );
}

/** The legend in HTML, so it reads right to left in Arabic: a block for bars, a stroke for lines. */
export function Legend({ series }: { series: Series[] }) {
  if (series.length < 2) return null; // one series: the title already says what it is
  return (
    <ul className="chart-legend">
      {series.map((s) => (
        <li key={s.key}>
          <span
            aria-hidden
            className={s.kind === "bar" ? "chart-legend__block" : "chart-legend__line"}
            style={{ background: s.color }}
          />
          {s.name}
        </li>
      ))}
    </ul>
  );
}

/**
 * A chart card: title, legend, the chart, and a Table switch that shows the same numbers as a table (the
 * accessible twin of every chart; also where a value too small to label lives). While new data loads, the last
 * chart stays, dimmed, so nothing jumps.
 */
export function ChartCard({
  title,
  label,
  series,
  rows,
  xKey,
  xTitle,
  height = 260,
  loading = false,
  extra,
  note,
  children,
}: {
  title: string;
  label: string;
  series: Series[];
  rows: Record<string, unknown>[];
  xKey: string;
  xTitle: string;
  height?: number;
  loading?: boolean;
  extra?: ReactNode;
  note?: ReactNode;
  children: ReactElement;
}) {
  const id = useId();
  const [asTable, setAsTable] = useState(false);
  return (
    <Card
      size="small"
      title={title}
      style={{ height: "100%" }}
      extra={
        <Flex align="center" gap={12}>
          {extra}
          <Flex align="center" gap={6}>
            <Switch id={id} size="small" checked={asTable} onChange={setAsTable} />
            <label htmlFor={id} style={{ fontSize: 13 }}>
              {t("Table")}
            </label>
          </Flex>
        </Flex>
      }
    >
      {asTable ? (
        <Table
          size="small"
          rowKey={xKey}
          pagination={false}
          scroll={{ x: "max-content", y: height }}
          dataSource={rows}
          columns={[
            { title: xTitle, dataIndex: xKey },
            ...series.map((s) => ({
              title: s.name,
              align: "end" as const,
              className: "num",
              render: (_: unknown, r: Record<string, unknown>) =>
                r[s.key] === null || r[s.key] === undefined ? "—" : s.format(Number(r[s.key])),
            })),
          ]}
        />
      ) : (
        <>
          <Legend series={series} />
          <figure aria-label={label} dir="ltr" style={{ margin: 0, height, opacity: loading ? 0.55 : 1 }}>
            <ResponsiveContainer width="100%" height="100%">
              {children}
            </ResponsiveContainer>
          </figure>
        </>
      )}
      {note && (
        <Typography.Paragraph type="secondary" style={{ fontSize: 13, margin: "8px 0 0" }}>
          {note}
        </Typography.Paragraph>
      )}
    </Card>
  );
}

/** A 12-point trend under a figure: the line recedes, the current period is the one plum dot. */
export function Spark({ values }: { values: number[] }) {
  if (values.length < 2) return null;
  const w = 120;
  const h = 28;
  const lo = Math.min(...values);
  const hi = Math.max(...values);
  const y = (v: number) => (hi === lo ? h / 2 : h - 3 - ((v - lo) / (hi - lo)) * (h - 6));
  const x = (i: number) => 3 + (i / (values.length - 1)) * (w - 6);
  const path = values.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(" ");
  const last = values.length - 1;
  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-hidden style={{ display: "block", marginTop: 6 }}>
      <path d={path} fill="none" stroke={OTHER} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
      <circle cx={x(last)} cy={y(values[last])} r={3.5} fill={SERIES[0]} stroke="#fff" strokeWidth={2} />
    </svg>
  );
}

/**
 * Ranked bars in plain HTML: they flip for Arabic and keep each exact value at the bar's end. One hue (the items
 * are named, not ordered); a loss draws in the loss colour with its sign and the word, never colour alone.
 */
export function Bars({
  rows,
}: {
  rows: { key: string; label: ReactNode; value: number; shown: string; note?: ReactNode }[];
}) {
  const top = Math.max(1, ...rows.map((r) => Math.abs(r.value)));
  return (
    <ol className="bars">
      {[...rows]
        .sort((a, b) => b.value - a.value)
        .map((r) => (
          <li key={r.key}>
            <Flex justify="space-between" gap={12}>
              <span style={{ minWidth: 0 }}>{r.label}</span>
              <strong className="num" style={{ whiteSpace: "nowrap", color: r.value < 0 ? LOSS : undefined }}>
                {r.value < 0 && `${t("Loss")} `}
                {r.shown}
              </strong>
            </Flex>
            <div className="bars-track" aria-hidden>
              <div
                className="bars-fill"
                style={{
                  inlineSize: `${(Math.abs(r.value) / top) * 100}%`,
                  background: r.value < 0 ? LOSS : undefined,
                }}
              />
            </div>
            {r.note && (
              <Typography.Text type="secondary" style={{ fontSize: 13 }}>
                {r.note}
              </Typography.Text>
            )}
          </li>
        ))}
    </ol>
  );
}

/**
 * One whole split into a few parts (tall segmented bar): 28px, each part its own block with a 2px gap, its share
 * printed inside where it fits (white on these fills, APCA-picked), names and amounts in the legend below.
 */
export function SplitBar({
  parts,
  label,
}: {
  parts: { key: string; name: string; value: number; shown: string; color: string }[];
  label: string;
}) {
  const sum = parts.reduce((s, p) => s + Math.max(0, p.value), 0);
  if (!sum) return null;
  const visible = parts.filter((p) => p.value > 0);
  return (
    <figure aria-label={label} style={{ margin: 0 }}>
      <div className="split-bar">
        {visible.map((p) => {
          const share = Math.round((p.value / sum) * 100);
          return (
            <div
              key={p.key}
              className="split-bar__part"
              style={{ flexGrow: p.value, background: p.color }}
              title={`${p.name}: ${p.shown} (${share}%)`}
            >
              {share >= 12 && <span>{share}%</span>}
            </div>
          );
        })}
      </div>
      <ul className="chart-legend" style={{ marginTop: 10 }}>
        {parts.map((p) => (
          <li key={p.key}>
            <span aria-hidden className="chart-legend__block" style={{ background: p.color }} />
            {p.name} · <span className="num">{p.shown}</span>
          </li>
        ))}
      </ul>
    </figure>
  );
}
