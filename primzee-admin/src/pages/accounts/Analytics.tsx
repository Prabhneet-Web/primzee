import { CheckCircleFilled, DownloadOutlined, ExclamationCircleFilled, WarningFilled } from "@ant-design/icons";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Alert, Button, Card, Col, Empty, Flex, Progress, Row, Segmented, Table, Tag, Typography } from "antd";
import dayjs from "dayjs";
import { useState, type ReactNode } from "react";
import { Link, useSearchParams } from "react-router";
import {
  Area,
  Bar,
  BarChart,
  CartesianGrid,
  ComposedChart,
  LabelList,
  Line,
  ReferenceLine,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import { client, unwrap, type Schemas } from "../../api";
import { useCan } from "../../auth";
import {
  axisX,
  axisY,
  bar,
  barCursor,
  BASE,
  Bars,
  capLabel,
  ChartCard,
  DataEnd,
  endDot,
  endLabel,
  GRID,
  lineCursor,
  OTHER,
  RAMP,
  RAMP_INK,
  SERIES,
  type Series,
  Spark,
  SplitBar,
  scale,
  stackShape,
  Tip,
  monthTicks,
  TOTAL,
  values,
} from "../../charts";
import { day, itemLabel, money, PAYMENT_METHOD, RETURN_REASON, StatusTag, when } from "../../format";
import { t } from "../../i18n";
import { Loading } from "../../loading";
import { ACCOUNT, Change, Failed, n, type Period } from "../Accounts";
import { useDownload } from "./Books";

const SUCCESS = "#2E6B3F";
const ERROR = "#B3261E";
const pct = (v: string | number | null | undefined) => (v === null || v === undefined ? "—" : `${n(v).toFixed(1)}%`);
const monthLabel = (m: string) => dayjs(m).format("MMM YY");
const monthTick = (m: string, withYear: boolean) => dayjs(m).format(withYear ? "MMM YY" : "MMM");
/** A deduction: "−QAR 12.00", or "—" when there's none. */
const less = (v: string | number) => (Math.abs(n(v)) < 0.0005 ? "—" : money(-n(v)));
const count = (v: number) => new Intl.NumberFormat().format(Math.round(v));

/** A headline figure: label, the value (proportional digits), how it moved, and its 12-month trend. */
function Stat({ label, value, foot, trend }: { label: string; value: ReactNode; foot?: ReactNode; trend?: number[] }) {
  return (
    <Card size="small" styles={{ body: { padding: 16 } }} style={{ height: "100%" }}>
      <Typography.Text type="secondary" style={{ fontSize: 13 }}>
        {label}
      </Typography.Text>
      <div className="fig" style={{ fontSize: "clamp(18px, 4.6vw, 24px)", fontWeight: 600, margin: "4px 0 2px" }}>
        {value}
      </div>
      {foot}
      {trend && <Spark values={trend} />}
    </Card>
  );
}

/** Accounts > Analytics. */
const VIEWS = ["performance", "profit", "customers", "marketing", "operations", "health"] as const;
type View = (typeof VIEWS)[number];

/** The view is in the address (?view=marketing): it survives a refresh and can be shared as a link. */
export function Analytics({ period }: { period: Period }) {
  const [params, setParams] = useSearchParams();
  const asked = params.get("view") as View | null;
  const view: View = asked && VIEWS.includes(asked) ? asked : "performance";
  return (
    <Flex vertical gap={16}>
      <Segmented
        aria-label={t("View")}
        value={view}
        onChange={(v) =>
          setParams(
            (p) => {
              p.set("view", String(v));
              return p;
            },
            { replace: true },
          )
        }
        options={[
          { value: "performance", label: t("Performance") },
          { value: "profit", label: t("Profit") },
          { value: "customers", label: t("Customers") },
          { value: "marketing", label: t("Marketing") },
          { value: "operations", label: t("Operations") },
          { value: "health", label: t("Cash and stock") },
        ]}
        style={{ alignSelf: "flex-start", maxWidth: "100%", overflowX: "auto" }}
      />
      {view === "performance" ? (
        <Performance period={period} />
      ) : view === "profit" ? (
        <Profit period={period} />
      ) : view === "customers" ? (
        <Customers period={period} />
      ) : view === "marketing" ? (
        <Marketing period={period} />
      ) : view === "operations" ? (
        <Operations period={period} />
      ) : (
        <Health />
      )}
    </Flex>
  );
}

// ------------------------------------------------------------------ performance

function Performance({ period }: { period: Period }) {
  const [compare, setCompare] = useState<"previous" | "year">("previous");
  const q = useQuery({
    queryKey: ["analytics-performance", period.from, period.to, compare],
    staleTime: 60_000, // reports: tab switches reuse the last minute's answer; saves still refresh them
    queryFn: () =>
      unwrap(client.GET("/api/v1/admin/accounts/analytics/performance", { params: { query: { ...period, compare } } })),
    placeholderData: keepPreviousData,
  });
  const vs = compare === "year" ? t("vs a year earlier") : t("vs previous period");
  if (q.error) return <Failed error={q.error} retry={() => q.refetch()} />;
  if (!q.data) return <Loading shape="report" />;
  const loading = q.isFetching && q.isPlaceholderData;
  const { now, before, per_order: each, break_even: be, months } = q.data;
  const points = (a: string | null, b: string | null) => {
    if (a === null || b === null) return <Typography.Text type="secondary">—</Typography.Text>;
    const d = n(a) - n(b);
    return (
      <Typography.Text style={{ color: d >= 0 ? SUCCESS : ERROR, fontSize: 13 }}>
        {d >= 0 ? "▲" : "▼"} {t("{n} points", { n: Math.abs(d).toFixed(1) })} {vs}
      </Typography.Text>
    );
  };
  // Expenses: the four biggest categories keep a colour; the rest fold into Other (never a generated fifth hue).
  const totals = new Map<string, number>();
  for (const m of months) for (const [k, v] of Object.entries(m.expenses)) totals.set(k, (totals.get(k) ?? 0) + n(v));
  const ranked = [...totals.entries()].sort((a, b) => b[1] - a[1]).map(([k]) => k);
  const shown = ranked.slice(0, ranked.length > 4 ? 3 : 4);
  const folded = ranked.slice(shown.length);
  const ticks = monthTicks(
    months.map((m) => m.month),
    monthTick,
  );
  const rows = months.map((m, i) => {
    const row: Record<string, unknown> = {
      label: monthLabel(m.month),
      tick: ticks[i],
      np: n(m.net_profit),
      net: n(m.net_sales),
      gp: n(m.gross_profit),
      margin: m.gross_margin === null ? null : n(m.gross_margin),
      orders: m.orders,
      aov: m.average_order === null ? null : n(m.average_order),
      ly: n(m.net_sales_year_before),
      other: folded.reduce((sum, k) => sum + n(m.expenses[k]), 0),
    };
    for (const k of shown) row[k] = n(m.expenses[k]);
    const stack = [...shown, ...(folded.length ? ["other"] : [])];
    row.__top = [...stack].reverse().find((k) => Number(row[k]) > 0);
    return row;
  });
  const last = rows.length - 1;
  const qar = (v: number) => money(v);
  const sales: Series[] = [
    { key: "net", name: t("Net sales"), color: SERIES[0], kind: "bar", format: qar },
    { key: "gp", name: t("Gross profit"), color: SERIES[1], kind: "bar", format: qar },
  ];
  const yoy: Series[] = [
    { key: "net", name: t("This year"), color: SERIES[0], kind: "line", format: qar },
    { key: "ly", name: t("A year earlier"), color: OTHER, kind: "line", format: qar },
  ];
  const margin: Series[] = [{ key: "margin", name: t("Gross margin"), color: SERIES[0], kind: "line", format: pct }];
  const orders: Series[] = [
    { key: "orders", name: t("Orders delivered"), color: SERIES[0], kind: "bar", format: count },
  ];
  const aov: Series[] = [{ key: "aov", name: t("Average order"), color: SERIES[0], kind: "line", format: qar }];
  const spend: Series[] = [
    ...shown.map((k, i) => ({ key: k, name: ACCOUNT[k] ?? k, color: SERIES[i], kind: "bar" as const, format: qar })),
    ...(folded.length
      ? [{ key: "other", name: t("Other expenses"), color: OTHER, kind: "bar" as const, format: qar }]
      : []),
  ];
  const margins = rows.map((r) => r.margin).filter((v): v is number => v !== null);
  const needed = be.needed_per_month === null ? null : n(be.needed_per_month);
  const trend = (key: string) => rows.map((r) => Number(r[key] ?? 0));
  const kpi = (label: string, value: ReactNode, a: number, b: number, key?: string) => (
    <Col xs={12} md={8} xl={6}>
      <Stat
        label={label}
        value={value}
        foot={
          <Change now={a} before={b} vs={vs} fresh={compare === "year" ? t("Nothing a year earlier") : undefined} />
        }
        trend={key ? trend(key) : undefined}
      />
    </Col>
  );
  return (
    <Flex vertical gap={16}>
      <Flex justify="space-between" align="center" gap={12} wrap>
        <Typography.Text type="secondary">
          {t("Compared with {from} to {to}", { from: day(q.data.before_start), to: day(q.data.before_end) })}
        </Typography.Text>
        <Segmented
          aria-label={t("Compare with")}
          value={compare}
          onChange={(v) => setCompare(v as typeof compare)}
          options={[
            { value: "previous", label: t("The days before") },
            { value: "year", label: t("A year earlier") },
          ]}
        />
      </Flex>
      <Row gutter={[12, 12]}>
        {kpi(t("Net sales"), money(now.net_sales), n(now.net_sales), n(before.net_sales), "net")}
        <Col xs={12} md={8} xl={6}>
          <Stat
            label={t("Gross margin")}
            value={pct(now.gross_margin)}
            foot={points(now.gross_margin, before.gross_margin)}
            trend={trend("margin")}
          />
        </Col>
        {kpi(t("Net profit"), money(now.net_profit), n(now.net_profit), n(before.net_profit), "np")}
        {kpi(t("Orders delivered"), now.orders_delivered, now.orders_delivered, before.orders_delivered, "orders")}
        {kpi(
          t("Average order"),
          now.average_order === null ? "—" : money(now.average_order),
          n(now.average_order),
          n(before.average_order),
          "aov",
        )}
        <Col xs={12} md={8} xl={6}>
          <Stat
            label={t("Returns")}
            value={pct(now.return_rate)}
            foot={
              <Typography.Text type="secondary" style={{ fontSize: 13 }}>
                {t("of sales")}
              </Typography.Text>
            }
          />
        </Col>
        <Col xs={12} md={8} xl={6}>
          <Stat
            label={t("Cancelled")}
            value={pct(now.cancel_rate)}
            foot={
              <Typography.Text type="secondary" style={{ fontSize: 13 }}>
                {t("{n} of {all} orders", { n: now.orders_cancelled, all: now.orders_placed })}
              </Typography.Text>
            }
          />
        </Col>
        <Col xs={12} md={8} xl={6}>
          <Stat
            label={t("Cost of a new customer")}
            value={now.cost_per_new_customer === null ? "—" : money(now.cost_per_new_customer)}
            foot={
              <Typography.Text type="secondary" style={{ fontSize: 13 }}>
                {t("{n} new · {amount} on marketing", { n: now.new_customers, amount: money(now.marketing) })}
              </Typography.Text>
            }
          />
        </Col>
      </Row>

      <Row gutter={[12, 12]}>
        <Col xs={24} lg={12}>
          <Card size="small" title={t("What each order earns")} style={{ height: "100%" }}>
            {each ? (
              <Flex vertical gap={10}>
                <ol className="bars">
                  {(
                    [
                      ["paid", t("What the customer paid (after discounts and returns)"), each.revenue, 1],
                      ["lenses", t("Cost of the products"), each.cost_of_goods, -1],
                      ["delivery", t("Courier and delivery"), each.delivery, -1],
                      ["fees", t("Payment fees"), each.payment_fees, -1],
                      ["packaging", t("Packaging"), each.packaging, -1],
                    ] as const
                  ).map(([key, label, value, sign]) => (
                    <li key={key}>
                      <Flex justify="space-between" gap={12}>
                        <span>
                          {sign < 0 ? `${t("Less")}: ` : ""}
                          {label}
                        </span>
                        <strong className="num" style={{ whiteSpace: "nowrap" }}>
                          {sign > 0 ? money(value) : less(value)}
                        </strong>
                      </Flex>
                      <div className="bars-track" aria-hidden>
                        <div
                          className="bars-fill"
                          style={{
                            inlineSize: `${Math.min(100, (n(value) / Math.max(n(each.revenue), 0.001)) * 100)}%`,
                            background: sign > 0 ? SERIES[0] : SERIES[1],
                            minInlineSize: n(value) ? 4 : 0,
                          }}
                        />
                      </div>
                    </li>
                  ))}
                </ol>
                {n(each.cost_of_goods) === 0 && (
                  <Typography.Text type="warning" style={{ fontSize: 13 }}>
                    <WarningFilled aria-hidden />{" "}
                    {t("No product costs yet: enter batch costs in the Stock tab to see real profit.")}
                  </Typography.Text>
                )}
                <Flex
                  justify="space-between"
                  style={{ borderTop: "1px solid #EFECEC", paddingTop: 8, fontWeight: 600 }}
                >
                  <span>{t("Left to pay fixed costs")}</span>
                  <span className="num" style={{ color: n(each.contribution) >= 0 ? SUCCESS : ERROR }}>
                    {money(each.contribution)}
                  </span>
                </Flex>
              </Flex>
            ) : (
              <Empty description={t("No orders delivered in this period.")} />
            )}
          </Card>
        </Col>
        <Col xs={24} lg={12}>
          <Card size="small" title={t("Break-even")} style={{ height: "100%" }}>
            {n(be.fixed_per_month) === 0 ? (
              <Empty
                description={t(
                  "No fixed costs recorded in this period. Add rent, salaries and other running costs in Bills and expenses to see how many orders a month cover them.",
                )}
              />
            ) : needed === null ? (
              <Alert
                type="warning"
                showIcon
                title={t("Each order doesn't yet cover its own costs, so no number of orders breaks even.")}
                description={t("Look at the cost of the products, delivery and discounts per order.")}
              />
            ) : (
              <Flex vertical gap={12}>
                <Typography.Text>
                  {t("Fixed costs (rent, salaries, marketing, software…) come to {amount} a month.", {
                    amount: money(be.fixed_per_month),
                  })}
                </Typography.Text>
                <Typography.Title level={3} style={{ margin: 0, whiteSpace: "normal" }} className="fig">
                  {t("{n} orders a month to break even", { n: Math.ceil(needed) })}
                </Typography.Title>
                <Progress
                  percent={needed > 0 ? Math.min(100, Math.round((n(be.orders_per_month) / needed) * 100)) : 100}
                  status={n(be.orders_per_month) >= needed ? "success" : "normal"}
                  strokeColor={n(be.orders_per_month) >= needed ? undefined : SERIES[0]}
                  railColor="#F4EEF2"
                  aria-label={t("Orders a month against break-even")}
                />
                <Typography.Text type="secondary">
                  {n(be.orders_per_month) >= needed
                    ? t("You deliver {now} a month: above break-even.", { now: n(be.orders_per_month).toFixed(1) })
                    : t("You deliver {now} a month: {gap} more a month to break even.", {
                        now: n(be.orders_per_month).toFixed(1),
                        gap: Math.ceil(needed - n(be.orders_per_month)),
                      })}
                </Typography.Text>
              </Flex>
            )}
          </Card>
        </Col>
      </Row>

      <Row gutter={[12, 12]}>
        <Col xs={24} xl={12}>
          <ChartCard
            title={t("Net sales and gross profit, 12 months")}
            label={t("Net sales and gross profit by month, in QAR.")}
            series={sales}
            rows={rows}
            xKey="label"
            xTitle={t("Month")}
            loading={loading}
          >
            <BarChart data={rows} barGap={2} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
              <CartesianGrid stroke={GRID} vertical={false} />
              <XAxis dataKey="tick" {...axisX} />
              <YAxis {...axisY} {...scale(values(rows, ["net", "gp"]))} />
              <ReferenceLine y={0} stroke={BASE} />
              <Tooltip content={<Tip series={sales} />} cursor={barCursor} />
              {sales.map((s) => (
                <Bar key={s.key} dataKey={s.key} fill={s.color} shape={DataEnd} {...bar} />
              ))}
            </BarChart>
          </ChartCard>
        </Col>
        <Col xs={24} xl={12}>
          <ChartCard
            title={t("Net sales against a year earlier")}
            label={t("Net sales by month this year, and the same month a year earlier, in QAR.")}
            series={yoy}
            rows={rows}
            xKey="label"
            xTitle={t("Month")}
            loading={loading}
          >
            <ComposedChart data={rows} margin={{ top: 20, right: 8, bottom: 0, left: 0 }}>
              <CartesianGrid stroke={GRID} vertical={false} />
              <XAxis dataKey="tick" {...axisX} />
              <YAxis {...axisY} {...scale(values(rows, ["net", "ly"]))} />
              <Tooltip content={<Tip series={yoy} />} cursor={lineCursor} />
              <Line
                dataKey="ly"
                stroke={OTHER}
                strokeWidth={2}
                strokeDasharray="4 3"
                dot={false}
                activeDot={{ r: 5, stroke: "#fff", strokeWidth: 2 }}
                isAnimationActive={false}
              />
              <Line
                dataKey="net"
                stroke={SERIES[0]}
                strokeWidth={2}
                dot={endDot(last, SERIES[0])}
                activeDot={{ r: 5, stroke: "#fff", strokeWidth: 2 }}
                isAnimationActive={false}
              >
                <LabelList dataKey="net" content={endLabel(last, qar)} />
              </Line>
            </ComposedChart>
          </ChartCard>
        </Col>
        <Col xs={24} xl={12}>
          <ChartCard
            title={t("Gross margin, 12 months")}
            label={t("Gross margin by month, as a % of net sales.")}
            series={margin}
            rows={rows}
            xKey="label"
            xTitle={t("Month")}
            loading={loading}
          >
            <ComposedChart data={rows} margin={{ top: 20, right: 8, bottom: 0, left: 0 }}>
              <CartesianGrid stroke={GRID} vertical={false} />
              <XAxis dataKey="tick" {...axisX} />
              <YAxis {...axisY} domain={[Math.min(0, ...margins), 100]} tickFormatter={(v: number) => `${v}%`} />
              <Tooltip content={<Tip series={margin} />} cursor={lineCursor} />
              <Area
                dataKey="margin"
                stroke={SERIES[0]}
                strokeWidth={2}
                fill={SERIES[0]}
                fillOpacity={0.1}
                dot={endDot(last, SERIES[0])}
                activeDot={{ r: 5, stroke: "#fff", strokeWidth: 2 }}
                isAnimationActive={false}
              >
                <LabelList dataKey="margin" content={endLabel(last, pct)} />
              </Area>
            </ComposedChart>
          </ChartCard>
        </Col>
        <Col xs={24} xl={12}>
          <ChartCard
            title={t("Orders delivered, 12 months")}
            label={t("Orders delivered by month.")}
            series={orders}
            rows={rows}
            xKey="label"
            xTitle={t("Month")}
            loading={loading}
          >
            <BarChart data={rows} margin={{ top: 20, right: 8, bottom: 0, left: 0 }}>
              <CartesianGrid stroke={GRID} vertical={false} />
              <XAxis dataKey="tick" {...axisX} />
              <YAxis {...axisY} {...scale(values(rows, ["orders"]), { integer: true })} />
              <Tooltip content={<Tip series={orders} />} cursor={barCursor} />
              <Bar dataKey="orders" fill={SERIES[0]} shape={DataEnd} {...bar}>
                <LabelList dataKey="orders" content={capLabel(last, count)} />
              </Bar>
            </BarChart>
          </ChartCard>
        </Col>
        <Col xs={24} xl={12}>
          <ChartCard
            title={t("Average order, 12 months")}
            label={t("What a delivered order came to on average, by month.")}
            series={aov}
            rows={rows}
            xKey="label"
            xTitle={t("Month")}
            loading={loading}
          >
            <ComposedChart data={rows} margin={{ top: 20, right: 8, bottom: 0, left: 0 }}>
              <CartesianGrid stroke={GRID} vertical={false} />
              <XAxis dataKey="tick" {...axisX} />
              <YAxis {...axisY} {...scale(values(rows, ["aov"]))} />
              <Tooltip content={<Tip series={aov} />} cursor={lineCursor} />
              <Line
                dataKey="aov"
                stroke={SERIES[0]}
                strokeWidth={2}
                dot={endDot(last, SERIES[0])}
                activeDot={{ r: 5, stroke: "#fff", strokeWidth: 2 }}
                isAnimationActive={false}
              >
                <LabelList dataKey="aov" content={endLabel(last, qar)} />
              </Line>
            </ComposedChart>
          </ChartCard>
        </Col>
        <Col xs={24} xl={12}>
          {spend.length ? (
            <ChartCard
              title={t("Where the money goes, 12 months")}
              label={t("Expenses by month, stacked by category.")}
              series={spend}
              rows={rows}
              xKey="label"
              xTitle={t("Month")}
              loading={loading}
            >
              <BarChart data={rows} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
                <CartesianGrid stroke={GRID} vertical={false} />
                <XAxis dataKey="tick" {...axisX} />
                <YAxis
                  {...axisY}
                  {...scale(rows.map((r) => spend.reduce((sum, x) => sum + Number(r[x.key] ?? 0), 0)))}
                />
                <Tooltip content={<Tip series={spend} />} cursor={barCursor} />
                {spend.map((s) => (
                  <Bar key={s.key} dataKey={s.key} stackId="spend" fill={s.color} shape={stackShape(s.key)} {...bar} />
                ))}
              </BarChart>
            </ChartCard>
          ) : (
            <Card size="small" title={t("Where the money goes, 12 months")}>
              <Empty description={t("No expenses recorded in the last 12 months.")} />
            </Card>
          )}
        </Col>
      </Row>
    </Flex>
  );
}

// ------------------------------------------------------------------ profit

const BY = ["category", "product", "shade", "power", "payment", "delivery", "code", "customer"] as const;
type By = (typeof BY)[number];

function Profit({ period }: { period: Period }) {
  const [by, setBy] = useState<By>("product");
  const download = useDownload();
  const q = useQuery({
    queryKey: ["analytics-profit", by, period.from, period.to],
    staleTime: 60_000, // reports: tab switches reuse the last minute's answer; saves still refresh them
    queryFn: () =>
      unwrap(client.GET("/api/v1/admin/accounts/analytics/profit", { params: { query: { ...period, by } } })),
    placeholderData: keepPreviousData,
  });
  const LABEL: Record<By, string> = {
    category: t("Category"),
    product: t("Product"),
    shade: t("Shade or colour"),
    power: t("Power"),
    payment: t("Payment"),
    delivery: t("Delivery"),
    code: t("Discount code"),
    customer: t("First or returning"),
  };
  if (q.error) return <Failed error={q.error} retry={() => q.refetch()} />;
  const table = q.data;
  const name = (r: Schemas["ProfitRow"]) => (by === "payment" ? (PAYMENT_METHOD[r.key] ?? r.name) : r.name);
  const rows = (table?.rows ?? []).filter(
    (r) => !r.key.startsWith("_") || Math.abs(n(r.net_sales)) + Math.abs(n(r.cogs)) > 0,
  );
  const totalGp = n(table?.totals.gross_profit);
  const ties =
    table && Math.abs(n(table.totals.gross_profit) - n(table.written_off) - n(table.pnl_gross_profit)) < 0.0005;
  const top = rows.filter((r) => !r.key.startsWith("_")).slice(0, 10);
  return (
    <Flex vertical gap={16}>
      <Flex justify="space-between" align="center" wrap gap={8}>
        <Segmented
          aria-label={t("Group by")}
          value={by}
          onChange={(v) => setBy(v as By)}
          options={BY.map((b) => ({ value: b, label: LABEL[b] }))}
          style={{ maxWidth: "100%", overflowX: "auto" }}
        />
        <Button
          icon={<DownloadOutlined aria-hidden />}
          onClick={() =>
            void download(
              "/api/v1/admin/accounts/analytics/profit",
              { ...period, by },
              `primzee-profit-by-${by}-${period.from}-${period.to}`,
            )
          }
        >
          {t("Download CSV")}
        </Button>
      </Flex>
      {top.length > 0 && (
        <Card
          size="small"
          title={t("Gross profit by {what}", { what: LABEL[by].toLowerCase() })}
          extra={
            rows.length > top.length && (
              <Typography.Text type="secondary" style={{ fontSize: 13 }}>
                {t("Top {n}; every row is in the table below", { n: top.length })}
              </Typography.Text>
            )
          }
          style={{ opacity: q.isFetching && q.isPlaceholderData ? 0.55 : 1 }}
        >
          <Bars
            rows={top.map((r) => ({
              key: r.key,
              label: name(r),
              value: n(r.gross_profit),
              shown: money(Math.abs(n(r.gross_profit))),
              note: t("{margin} margin · {boxes} boxes", { margin: pct(r.margin), boxes: r.units }),
            }))}
          />
        </Card>
      )}
      <Table<Schemas["ProfitRow"]>
        size="small"
        rowKey="key"
        loading={q.isFetching && !q.data}
        dataSource={rows}
        pagination={{ pageSize: 50, hideOnSinglePage: true }}
        scroll={{ x: "max-content" }}
        locale={{ emptyText: <Empty description={t("Nothing was delivered in this period.")} /> }}
        columns={[
          {
            title: LABEL[by],
            width: 220,
            render: (_, r) => (
              <Flex vertical>
                <span style={{ fontStyle: r.key.startsWith("_") ? "italic" : undefined }}>{name(r)}</span>
                {r.uncosted_units > 0 && (
                  <Tag
                    color="warning"
                    icon={<WarningFilled aria-hidden />}
                    style={{ marginTop: 2, width: "fit-content" }}
                  >
                    {t("{n} sold with no cost", { n: r.uncosted_units })}
                  </Tag>
                )}
              </Flex>
            ),
          },
          { title: t("Orders"), dataIndex: "orders", align: "end", className: "num" },
          { title: t("Boxes"), dataIndex: "units", align: "end", className: "num" },
          { title: t("Sales"), align: "end", className: "num", render: (_, r) => money(r.sales) },
          { title: t("Discounts"), align: "end", className: "num", render: (_, r) => less(r.discounts) },
          { title: t("Returns"), align: "end", className: "num", render: (_, r) => less(r.returns) },
          { title: t("Delivery charges"), align: "end", className: "num", render: (_, r) => money(r.delivery) },
          {
            title: t("Net sales"),
            align: "end",
            className: "num",
            render: (_, r) => <strong>{money(r.net_sales)}</strong>,
          },
          { title: t("Cost"), align: "end", className: "num", render: (_, r) => less(r.cogs) },
          {
            title: t("Gross profit"),
            align: "end",
            className: "num",
            defaultSortOrder: "descend",
            sorter: (a, b) => n(a.gross_profit) - n(b.gross_profit),
            render: (_, r) => <strong>{money(r.gross_profit)}</strong>,
          },
          {
            title: t("Margin"),
            align: "end",
            className: "num",
            sorter: (a, b) => n(a.margin) - n(b.margin),
            render: (_, r) => pct(r.margin),
          },
          {
            title: t("Share of profit"),
            align: "end",
            className: "num",
            render: (_, r) => (totalGp > 0 ? pct((n(r.gross_profit) / totalGp) * 100) : "—"),
          },
        ]}
        summary={() =>
          table ? (
            <Table.Summary>
              <Table.Summary.Row style={{ fontWeight: 600, whiteSpace: "nowrap" }}>
                <Table.Summary.Cell index={0}>{t("Total")}</Table.Summary.Cell>
                <Table.Summary.Cell index={1} align="end">
                  {table.totals.orders}
                </Table.Summary.Cell>
                <Table.Summary.Cell index={2} align="end">
                  {table.totals.units}
                </Table.Summary.Cell>
                <Table.Summary.Cell index={3} align="end">
                  {money(table.totals.sales)}
                </Table.Summary.Cell>
                <Table.Summary.Cell index={4} align="end">
                  {less(table.totals.discounts)}
                </Table.Summary.Cell>
                <Table.Summary.Cell index={5} align="end">
                  {less(table.totals.returns)}
                </Table.Summary.Cell>
                <Table.Summary.Cell index={6} align="end">
                  {money(table.totals.delivery)}
                </Table.Summary.Cell>
                <Table.Summary.Cell index={7} align="end">
                  {money(table.totals.net_sales)}
                </Table.Summary.Cell>
                <Table.Summary.Cell index={8} align="end">
                  {less(table.totals.cogs)}
                </Table.Summary.Cell>
                <Table.Summary.Cell index={9} align="end">
                  {money(table.totals.gross_profit)}
                </Table.Summary.Cell>
                <Table.Summary.Cell index={10} align="end">
                  {pct(table.totals.margin)}
                </Table.Summary.Cell>
                <Table.Summary.Cell index={11} />
              </Table.Summary.Row>
            </Table.Summary>
          ) : null
        }
      />
      {table && (
        <Typography.Text type={ties ? "secondary" : "danger"} style={{ fontSize: 13 }}>
          {ties ? (
            <CheckCircleFilled style={{ color: SUCCESS }} aria-hidden />
          ) : (
            <ExclamationCircleFilled aria-hidden />
          )}{" "}
          {t("Adds up to the profit and loss: gross profit {gp}, less stock written off {wo}, is {pnl}.", {
            gp: money(table.totals.gross_profit),
            wo: money(table.written_off),
            pnl: money(table.pnl_gross_profit),
          })}
        </Typography.Text>
      )}
    </Flex>
  );
}

// ------------------------------------------------------------------ customers

/** Share who came back, binned onto the one-hue plum ramp (0, under 10, 10, 20, 30, 40%+). */
const BINS = ["0%", "<10%", "10%", "20%", "30%", "40%+"];
const bin = (v: number) => (v <= 0 ? 0 : v < 10 ? 1 : v >= 40 ? 5 : Math.floor(v / 10) + 1);

function Customers({ period }: { period: Period }) {
  const q = useQuery({
    queryKey: ["analytics-customers", period.from, period.to],
    staleTime: 60_000, // reports: tab switches reuse the last minute's answer; saves still refresh them
    queryFn: () => unwrap(client.GET("/api/v1/admin/accounts/analytics/customers", { params: { query: period } })),
    placeholderData: keepPreviousData,
  });
  if (q.error) return <Failed error={q.error} retry={() => q.refetch()} />;
  if (!q.data) return <Loading shape="report" />;
  const c = q.data;
  const split = n(c.new_sales) + n(c.returning_sales);
  const share = split ? Math.round((n(c.returning_sales) / split) * 100) : 0;
  return (
    <Flex vertical gap={16}>
      <Row gutter={[12, 12]}>
        <Col xs={12} md={8} xl={6}>
          <Stat
            label={t("Customers this period")}
            value={c.customers}
            foot={
              <Typography.Text type="secondary" style={{ fontSize: 13 }}>
                {t("{new} new · {back} returning", { new: c.new, back: c.returning })}
              </Typography.Text>
            }
          />
        </Col>
        <Col xs={12} md={8} xl={6}>
          <Stat
            label={t("Come back for more")}
            value={pct(c.repeat_rate)}
            foot={
              <Typography.Text type="secondary" style={{ fontSize: 13 }}>
                {t("of everyone who ever bought")}
              </Typography.Text>
            }
          />
        </Col>
        <Col xs={12} md={8} xl={6}>
          <Stat
            label={t("Spent per customer so far")}
            value={c.lifetime_value === null ? "—" : money(c.lifetime_value)}
            foot={
              <Typography.Text type="secondary" style={{ fontSize: 13 }}>
                {c.orders_per_customer === null ? "" : t("{n} orders each on average", { n: c.orders_per_customer })}
              </Typography.Text>
            }
          />
        </Col>
        <Col xs={12} md={8} xl={6}>
          <Stat
            label={t("Time to the second order")}
            value={c.days_to_second_order === null ? "—" : t("{n} days", { n: c.days_to_second_order })}
            foot={
              <Typography.Text type="secondary" style={{ fontSize: 13 }}>
                {t("half come back sooner")}
              </Typography.Text>
            }
          />
        </Col>
      </Row>
      <Card size="small" title={t("Sales from new and returning customers")}>
        {split ? (
          <SplitBar
            label={t("{back}% of sales from returning customers", { back: share })}
            parts={[
              {
                key: "new",
                name: t("New customers"),
                value: n(c.new_sales),
                shown: money(c.new_sales),
                color: SERIES[0],
              },
              {
                key: "returning",
                name: t("Returning customers"),
                value: n(c.returning_sales),
                shown: money(c.returning_sales),
                color: SERIES[1],
              },
            ]}
          />
        ) : (
          <Empty description={t("Nothing was delivered in this period.")} />
        )}
      </Card>
      <Row gutter={[12, 12]}>
        <Col xs={24} xl={12}>
          <Card size="small" title={t("Who comes back, by first-order month")} style={{ height: "100%" }}>
            <Typography.Paragraph type="secondary" style={{ fontSize: 13 }}>
              {t(
                "Of the customers whose first order was delivered that month, the % who ordered again 1, 2, 3… months later.",
              )}
            </Typography.Paragraph>
            <Table<Schemas["Cohort"]>
              size="small"
              rowKey="month"
              pagination={false}
              dataSource={c.cohorts}
              scroll={{ x: 520 }}
              columns={[
                { title: t("First order"), render: (_, r) => dayjs(r.month).format("MMM YYYY") },
                { title: t("Customers"), dataIndex: "customers", align: "end", className: "num" },
                ...[0, 1, 2, 3, 4].map((i) => ({
                  title: t("+{n} mo", { n: i + 1 }),
                  align: "center" as const,
                  className: "num",
                  render: (_: unknown, r: Schemas["Cohort"]) => {
                    const v = r.back[i];
                    if (v === null || v === undefined)
                      return (
                        <Typography.Text type="secondary" aria-label={t("Not reached yet")}>
                          ·
                        </Typography.Text>
                      );
                    const step = bin(n(v));
                    return (
                      <span className="heat-cell" style={{ background: RAMP[step], color: RAMP_INK[step] }}>
                        {pct(v)}
                      </span>
                    );
                  },
                })),
              ]}
            />
            <Flex align="center" gap={8} wrap style={{ marginTop: 10, fontSize: 12, color: "#625D63" }}>
              <span>{t("Came back")}</span>
              <ol className="heat-scale" aria-label={t("Colour scale: darker means more came back")}>
                {BINS.map((label, i) => (
                  <li key={label}>
                    <span aria-hidden style={{ background: RAMP[i] }} />
                    {label}
                  </li>
                ))}
              </ol>
            </Flex>
          </Card>
        </Col>
        <Col xs={24} xl={12}>
          <Card size="small" title={t("Best customers so far")} style={{ height: "100%" }}>
            <Table<Schemas["TopCustomer"]>
              size="small"
              rowKey={(r) => `${r.name}-${r.phone}`}
              pagination={false}
              dataSource={c.top}
              scroll={{ x: 520 }}
              locale={{ emptyText: <Empty description={t("No customers yet.")} /> }}
              columns={[
                {
                  title: t("Customer"),
                  render: (_, r) => (
                    <Flex vertical>
                      {r.user_id ? <Link to={`/customers/${r.user_id}`}>{r.name}</Link> : <span>{r.name}</span>}
                      <Typography.Text type="secondary" style={{ fontSize: 12 }} dir="ltr">
                        {r.phone}
                      </Typography.Text>
                    </Flex>
                  ),
                },
                { title: t("Orders"), dataIndex: "orders", align: "end", className: "num" },
                { title: t("Spent"), align: "end", className: "num", render: (_, r) => money(r.spent) },
                { title: t("Last order"), render: (_, r) => day(r.last_order) },
              ]}
            />
          </Card>
        </Col>
      </Row>
    </Flex>
  );
}

// ------------------------------------------------------------------ cash and stock

function Health() {
  const q = useQuery({
    queryKey: ["analytics-health"],
    staleTime: 60_000, // reports: tab switches reuse the last minute's answer; saves still refresh them
    queryFn: () => unwrap(client.GET("/api/v1/admin/accounts/analytics/health")),
  });
  if (q.error) return <Failed error={q.error} retry={() => q.refetch()} />;
  if (!q.data) return <Loading shape="report" />;
  const h = q.data;
  const BAND: Record<string, string> = {
    "0-7": t("Up to a week"),
    "8-14": t("1–2 weeks"),
    "15-30": t("2–4 weeks"),
    "31+": t("Over a month"),
    not_due: t("Not due yet"),
    "1-30": t("1–30 days late"),
    "31-60": t("31–60 days late"),
    "61+": t("Over 60 days late"),
  };
  const aged = (rows: Schemas["Bucket"][], late: (b: string) => boolean) => (
    <Flex vertical gap={6}>
      {rows.map((b) => (
        <Flex key={b.band} justify="space-between" gap={12}>
          <span style={{ color: late(b.band) && n(b.amount) > 0 ? "#B3261E" : undefined }}>
            {late(b.band) && n(b.amount) > 0 && <WarningFilled aria-hidden style={{ marginInlineEnd: 6 }} />}
            {BAND[b.band] ?? b.band}
            {b.count > 0 && <Typography.Text type="secondary"> · {b.count}</Typography.Text>}
          </span>
          <span className="num">{money(b.amount)}</span>
        </Flex>
      ))}
    </Flex>
  );
  const cashTicks = monthTicks(
    h.cash_months.map((m) => m.month),
    monthTick,
  );
  const cash: Record<string, unknown>[] = h.cash_months.map((m, i) => ({
    label: monthLabel(m.month),
    tick: cashTicks[i],
    in: n(m.money_in),
    out: -n(m.money_out),
    net: n(m.net),
  }));
  const flow: Series[] = [
    { key: "in", name: t("Money in"), color: SERIES[0], kind: "bar", format: (v) => money(v) },
    { key: "out", name: t("Money out"), color: SERIES[1], kind: "bar", format: (v) => money(v) },
    { key: "net", name: t("Net"), color: TOTAL, kind: "total", format: (v) => money(v) },
  ];
  const runway =
    h.runway_months !== null
      ? t("{n} months at this rate", { n: h.runway_months })
      : h.monthly_net !== null && n(h.monthly_net) >= 0
        ? t("Cash is growing")
        : t("Shows after a full month of history");
  return (
    <Flex vertical gap={16}>
      <Row gutter={[12, 12]}>
        <Col xs={12} md={8} xl={6}>
          <Stat
            label={t("Cash now")}
            value={money(h.cash)}
            foot={
              <Typography.Text type="secondary" style={{ fontSize: 13 }}>
                {t("Bank, cash, gateway and couriers")}
              </Typography.Text>
            }
          />
        </Col>
        <Col xs={12} md={8} xl={6}>
          <Stat
            label={t("Cash flow a month")}
            value={h.monthly_net === null ? "—" : money(h.monthly_net)}
            foot={
              <Typography.Text type="secondary" style={{ fontSize: 13 }}>
                {runway}
              </Typography.Text>
            }
          />
        </Col>
        <Col xs={12} md={8} xl={6}>
          <Stat
            label={t("Stock at cost")}
            value={money(h.stock_value)}
            foot={
              <Typography.Text type="secondary" style={{ fontSize: 13 }}>
                {h.uncosted_boxes > 0
                  ? t("{n} boxes, {u} with no cost", { n: h.stock_boxes, u: h.uncosted_boxes })
                  : t("{n} boxes", { n: h.stock_boxes })}
              </Typography.Text>
            }
          />
        </Col>
        <Col xs={12} md={8} xl={6}>
          <Stat
            label={t("Stock lasts")}
            value={h.days_of_stock === null ? "—" : t("{n} days", { n: h.days_of_stock })}
            foot={
              <Typography.Text type="secondary" style={{ fontSize: 13 }}>
                {t("at the last 90 days' sales")}
              </Typography.Text>
            }
          />
        </Col>
      </Row>
      <ChartCard
        title={t("Cash in and out, 6 months")}
        label={t("Money into and out of bank, cash, gateway and couriers by month, with the net.")}
        series={flow}
        rows={cash}
        xKey="label"
        xTitle={t("Month")}
        height={280}
      >
        <ComposedChart data={cash} stackOffset="sign" margin={{ top: 20, right: 8, bottom: 0, left: 0 }}>
          <CartesianGrid stroke={GRID} vertical={false} />
          <XAxis dataKey="tick" {...axisX} />
          <YAxis {...axisY} {...scale(values(cash, ["in", "out", "net"]))} />
          <ReferenceLine y={0} stroke={BASE} />
          <Tooltip content={<Tip series={flow} />} cursor={barCursor} />
          <Bar dataKey="in" stackId="flow" fill={SERIES[0]} shape={DataEnd} {...bar} />
          <Bar dataKey="out" stackId="flow" fill={SERIES[1]} shape={DataEnd} {...bar} />
          <Line
            dataKey="net"
            stroke={TOTAL}
            strokeWidth={2}
            dot={endDot(cash.length - 1, TOTAL)}
            activeDot={{ r: 5, stroke: "#fff", strokeWidth: 2 }}
            isAnimationActive={false}
          >
            <LabelList dataKey="net" content={endLabel(cash.length - 1, (v) => money(v))} />
          </Line>
        </ComposedChart>
      </ChartCard>
      <Row gutter={[12, 12]}>
        <Col xs={24} lg={8}>
          <Card size="small" title={t("Owed to the shop")} style={{ height: "100%" }}>
            <Typography.Text strong>{t("Cash couriers hold, by how long")}</Typography.Text>
            <div style={{ margin: "8px 0 16px" }}>{aged(h.courier_cash, (b) => b === "31+" || b === "15-30")}</div>
            <Flex justify="space-between">
              <span>{t("Card money at the gateway")}</span>
              <span className="num">{money(h.gateway)}</span>
            </Flex>
            <Typography.Text type="secondary" style={{ fontSize: 13 }}>
              {h.last_gateway_payout
                ? t("Last payout recorded {date}", { date: day(h.last_gateway_payout) })
                : t("No gateway payout recorded yet")}
            </Typography.Text>
          </Card>
        </Col>
        <Col xs={24} lg={8}>
          <Card size="small" title={t("Owed by the shop")} style={{ height: "100%" }}>
            <Typography.Text strong>{t("Unpaid bills, by how late")}</Typography.Text>
            <div style={{ margin: "8px 0 16px" }}>{aged(h.bills, (b) => b !== "not_due")}</div>
            <Flex vertical gap={6}>
              <Flex justify="space-between">
                <span>{t("Owed to suppliers in all")}</span>
                <span className="num">{money(h.owed_to_suppliers)}</span>
              </Flex>
              <Flex justify="space-between">
                <span>{ACCOUNT["2000"]}</span>
                <span className="num">{money(h.owed_to_customers["2000"] ?? 0)}</span>
              </Flex>
              <Flex justify="space-between">
                <span>{ACCOUNT["2100"]}</span>
                <span className="num">{money(h.owed_to_customers["2100"] ?? 0)}</span>
              </Flex>
              <Flex justify="space-between">
                <span>{ACCOUNT["2200"]}</span>
                <span className="num">{money(h.owed_to_customers["2200"] ?? 0)}</span>
              </Flex>
            </Flex>
          </Card>
        </Col>
        <Col xs={24} lg={8}>
          <Card size="small" title={t("Stock that isn't moving")} style={{ height: "100%" }}>
            <Flex vertical gap={6}>
              <Flex justify="space-between">
                <span>{t("Nothing sold in 90 days")}</span>
                <span className="num">
                  {t("{n} boxes · {amount}", { n: h.slow_boxes, amount: money(h.slow_value) })}
                </span>
              </Flex>
              <Flex justify="space-between">
                <span style={{ color: h.expiring_boxes ? "#B3261E" : undefined }}>
                  {h.expiring_boxes > 0 && <WarningFilled aria-hidden style={{ marginInlineEnd: 6 }} />}
                  {t("Expires within 90 days")}
                </span>
                <span className="num">
                  {t("{n} boxes · {amount}", { n: h.expiring_boxes, amount: money(h.expiring_value) })}
                </span>
              </Flex>
            </Flex>
            {h.slow.length > 0 && (
              <Table<Schemas["SlowMover"]>
                size="small"
                rowKey="sku_code"
                pagination={false}
                dataSource={h.slow}
                style={{ marginTop: 12 }}
                scroll={{ x: 360 }}
                columns={[
                  {
                    title: t("Item"),
                    render: (_, s) => (
                      <Flex vertical>
                        <span>{s.name}</span>
                        <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                          {s.sku_code} ·{" "}
                          {s.last_sold ? t("last sold {date}", { date: day(s.last_sold) }) : t("never sold")}
                        </Typography.Text>
                      </Flex>
                    ),
                  },
                  { title: t("Boxes"), dataIndex: "boxes", align: "end", className: "num" },
                  {
                    title: t("At cost"),
                    align: "end",
                    className: "num",
                    render: (_, s) => (s.value === null ? "—" : money(s.value)),
                  },
                ]}
              />
            )}
          </Card>
        </Col>
      </Row>
      <Reorder />
    </Flex>
  );
}

// ------------------------------------------------------------------ marketing

const STEP: Record<string, string> = {
  visit: t("Visits"),
  product_view: t("Product views"),
  bag_add: t("Added to bag"),
  checkout: t("Checkouts opened"),
  order: t("Orders taken"),
  tryon_open: t("Try-ons opened"),
  tryon_add: t("Products added from the try-on"),
  tryon_order: t("Orders with a try-on product"),
  otp_sent: t("WhatsApp codes sent"),
  otp_verified: t("Codes confirmed"),
  payment_opened: t("Card pages opened"),
  payment_failed: t("Card payments refused"),
};
const CHANNEL: Record<string, string> = { web: t("Website"), app: t("App"), "": t("Not known"), "*": t("Other") };
/** A source / medium as staff read it. */
const sourceName = (key: string) =>
  key === ""
    ? t("Not known")
    : key === "*"
      ? t("Other")
      : key.startsWith("(direct)")
        ? t("Typed in or a saved link")
        : key;
const share = (a: number, b: number) => (b ? `${((a / b) * 100).toFixed(1)}%` : "—");

/** The funnel for everyone, or the website or the app alone: an app "visit" is each time it opens, so each is best
 * read against itself. */
function ChannelFunnel({ m }: { m: Schemas["Marketing"] }) {
  const [channel, setChannel] = useState<"all" | "web" | "app">("all");
  return (
    <Flex vertical gap={12}>
      <Segmented
        size="small"
        value={channel}
        onChange={(v) => setChannel(v as typeof channel)}
        options={[
          { value: "all", label: t("All") },
          { value: "web", label: CHANNEL.web },
          { value: "app", label: CHANNEL.app },
        ]}
      />
      <Funnel steps={channel === "all" ? m.funnel : (m.funnel_by_channel[channel] ?? [])} />
    </Flex>
  );
}

/** Steps from a visit to an order, each bar against the first step, each step's share of the one before. */
function Funnel({ steps }: { steps: Schemas["Step"][] }) {
  const top = Math.max(1, steps[0]?.count ?? 0);
  return (
    <ol className="bars">
      {steps.map((s, i) => (
        <li key={s.key}>
          <Flex justify="space-between" gap={12}>
            <span>
              {STEP[s.key] ?? s.key}
              {i > 0 && (
                <Typography.Text type="secondary" style={{ fontSize: 13 }}>
                  {" "}
                  ·{" "}
                  {s.key === "product_view"
                    ? t("{n} a visit", { n: (s.count / Math.max(1, steps[i - 1].count)).toFixed(1) })
                    : t("{pct} of the step before", { pct: share(s.count, steps[i - 1].count) })}
                </Typography.Text>
              )}
            </span>
            <strong className="num">{count(s.count)}</strong>
          </Flex>
          <div className="bars-track" aria-hidden>
            <div
              className="bars-fill"
              style={{
                inlineSize: `${Math.min(100, (s.count / top) * 100)}%`,
                background: SERIES[0],
                minInlineSize: s.count ? 4 : 0,
              }}
            />
          </div>
        </li>
      ))}
    </ol>
  );
}

type Report =
  | "/api/v1/admin/accounts/analytics/marketing"
  | "/api/v1/admin/accounts/analytics/operations"
  | "/api/v1/admin/accounts/analytics/reorder";

/** A card's "CSV" button: that table, for the days shown. */
function Csv({
  path,
  query,
  table,
  what,
}: {
  path: Report;
  query: Record<string, string>;
  table: string;
  what: string;
}) {
  const download = useDownload();
  return (
    <Button
      size="small"
      icon={<DownloadOutlined aria-hidden />}
      aria-label={t("Download {what} as CSV", { what })}
      onClick={() =>
        void download(
          path,
          { ...query, export: table },
          ["primzee", table, query.from, query.to].filter(Boolean).join("-"),
        )
      }
    >
      CSV
    </Button>
  );
}

const note = (text: ReactNode) => (
  <Typography.Paragraph type="secondary" style={{ fontSize: 13, margin: "12px 0 0" }}>
    {text}
  </Typography.Paragraph>
);
const small = (text: ReactNode) => (
  <Typography.Text type="secondary" style={{ fontSize: 13 }}>
    {text}
  </Typography.Text>
);

function SourceTable({ rows, name }: { rows: Schemas["Source"][]; name: (k: string) => string }) {
  return (
    <Table<Schemas["Source"]>
      size="small"
      rowKey="key"
      pagination={false}
      dataSource={rows}
      scroll={{ x: 420 }}
      columns={[
        { title: t("From"), render: (_, r) => name(r.key) },
        { title: t("Orders"), dataIndex: "orders", align: "end", className: "num" },
        { title: t("Sales"), align: "end", className: "num", render: (_, r) => money(r.sales) },
        { title: t("New customers"), dataIndex: "new_customers", align: "end", className: "num" },
      ]}
    />
  );
}

/** Sales for each QAR spent; under 1 the campaign cost more than it sold, said in words, not colour alone. */
function PerQar({ value }: { value: string | null }) {
  if (value === null) return <>—</>;
  const low = n(value) < 1;
  return (
    <span style={{ color: low ? ERROR : undefined }}>
      {low && <WarningFilled aria-hidden style={{ marginInlineEnd: 4 }} />}
      {money(value)}
      {low && <span className="sr-only"> {t("(less than it cost)")}</span>}
    </span>
  );
}

function Marketing({ period }: { period: Period }) {
  const q = useQuery({
    queryKey: ["analytics-marketing", period.from, period.to],
    staleTime: 60_000, // reports: tab switches reuse the last minute's answer; saves still refresh them
    queryFn: () => unwrap(client.GET("/api/v1/admin/accounts/analytics/marketing", { params: { query: period } })),
    placeholderData: keepPreviousData,
  });
  if (q.error) return <Failed error={q.error} retry={() => q.refetch()} />;
  if (!q.data) return <Loading shape="report" />;
  const m = q.data;
  const step = (k: string) => m.funnel.find((s) => s.key === k)?.count ?? 0;
  const late = !m.counting_since || m.counting_since > period.from;
  const path = "/api/v1/admin/accounts/analytics/marketing";
  return (
    <Flex vertical gap={16} style={{ opacity: q.isFetching && q.isPlaceholderData ? 0.6 : 1 }}>
      <Typography.Text type="secondary">
        {t("Orders here are counted when they're taken, as on the Dashboard: what shoppers asked for.")}
      </Typography.Text>
      {late && (
        <Alert
          type="info"
          showIcon
          title={
            m.counting_since
              ? t("The shop has counted visits since {date}, so earlier days show no visits.", {
                  date: day(m.counting_since),
                })
              : t("No visits counted yet. They start as soon as shoppers use the updated website.")
          }
        />
      )}
      <Row gutter={[12, 12]}>
        <Col xs={12} md={8} xl={4}>
          <Stat label={t("Visits")} value={count(step("visit"))} />
        </Col>
        <Col xs={12} md={8} xl={4}>
          <Stat label={t("Orders taken")} value={count(step("order"))} />
        </Col>
        <Col xs={12} md={8} xl={4}>
          <Stat
            label={t("Visits that ordered")}
            value={share(step("order"), step("visit"))}
            foot={small(t("orders for every 100 visits"))}
          />
        </Col>
        <Col xs={12} md={8} xl={4}>
          <Stat label={t("Marketing")} value={money(m.spend)} foot={small(t("in the books for these days"))} />
        </Col>
        <Col xs={12} md={8} xl={4}>
          <Stat
            label={t("Sales for each QAR of marketing")}
            value={<PerQar value={m.sales_per_qar} />}
            foot={small(t("all orders taken"))}
          />
        </Col>
        <Col xs={12} md={8} xl={4}>
          <Stat label={t("Sales chosen in the try-on")} value={pct(m.tryon.share)} foot={small(money(m.tryon.sales))} />
        </Col>
      </Row>
      <Card
        size="small"
        title={t("Campaigns: what they cost and brought in")}
        extra={<Csv path={path} query={period} table="campaigns" what={t("campaigns")} />}
      >
        {m.campaigns.length ? (
          <Table<Schemas["Campaign"]>
            size="small"
            rowKey="key"
            pagination={false}
            dataSource={m.campaigns}
            scroll={{ x: 720 }}
            columns={[
              { title: t("Campaign"), dataIndex: "key" },
              { title: t("Orders"), dataIndex: "orders", align: "end", className: "num" },
              { title: t("Sales"), align: "end", className: "num", render: (_, r) => money(r.sales) },
              { title: t("New customers"), dataIndex: "new_customers", align: "end", className: "num" },
              { title: t("Spent"), align: "end", className: "num", render: (_, r) => money(r.spend) },
              {
                title: t("Sales for each QAR"),
                align: "end",
                className: "num",
                render: (_, r) => <PerQar value={r.per_qar} />,
              },
              {
                title: t("Cost of a new customer"),
                align: "end",
                className: "num",
                render: (_, r) => (r.cost_per_new === null ? "—" : money(r.cost_per_new)),
              },
            ]}
          />
        ) : (
          <Empty
            description={t(
              "No campaign orders yet. Add utm_source, utm_medium and utm_campaign to the links in your ads and posts (for example ?utm_source=instagram&utm_medium=social&utm_campaign=eid) and orders from them show here.",
            )}
          />
        )}
        {note(
          <>
            {t(
              "Spent is the marketing expenses and bills tagged with the campaign in Bills and expenses. Sales are orders taken from its links, less refunds.",
            )}{" "}
            {n(m.untagged_spend) > 0 &&
              t("{amount} of marketing isn't tagged to a campaign.", { amount: money(m.untagged_spend) })}
          </>,
        )}
      </Card>
      <Row gutter={[12, 12]}>
        <Col xs={24} lg={12}>
          <Card
            size="small"
            title={t("From a visit to an order")}
            style={{ height: "100%" }}
            extra={<Csv path={path} query={period} table="funnel" what={t("the funnel")} />}
          >
            <ChannelFunnel m={m} />
          </Card>
        </Col>
        <Col xs={24} lg={12}>
          <Card size="small" title={t("Virtual try-on")} style={{ height: "100%" }}>
            <Funnel
              steps={[
                { key: "tryon_open", count: m.tryon.opens },
                { key: "tryon_add", count: m.tryon.adds },
                { key: "tryon_order", count: m.tryon.orders },
              ]}
            />
            {note(
              t(
                "A try-on counts when it opens on a device that can run it. An add is a product sent from the try-on to the bag; an order counts once if any of its products came from the try-on.",
              ),
            )}
          </Card>
        </Col>
        <Col xs={24} lg={12}>
          <Card size="small" title={t("At checkout")} style={{ height: "100%" }}>
            <Funnel steps={m.checkout_steps} />
            {note(
              t(
                "Codes include signing in. A big drop from codes sent to codes confirmed means shoppers are lost at the WhatsApp step.",
              ),
            )}
          </Card>
        </Col>
        <Col xs={24} lg={12}>
          <Card size="small" title={t("Demand the shop missed")} style={{ height: "100%" }}>
            <Flex vertical gap={8}>
              <Flex justify="space-between">
                <span>{t("Searches that found nothing")}</span>
                <strong className="num">{count(m.missed.search_empty ?? 0)}</strong>
              </Flex>
              <Flex justify="space-between">
                <span>{t("Sold-out powers chosen")}</span>
                <strong className="num">{count(m.missed.power_sold_out ?? 0)}</strong>
              </Flex>
            </Flex>
            {note(t("Shoppers who wanted something the shop didn't have: words to add, or powers to reorder."))}
          </Card>
        </Col>
      </Row>
      <Row gutter={[12, 12]}>
        <Col xs={24} lg={8}>
          <Card
            size="small"
            title={t("Website or app")}
            style={{ height: "100%" }}
            extra={<Csv path={path} query={period} table="channels" what={t("website or app")} />}
          >
            {m.channels.length ? (
              <Bars
                rows={m.channels.map((c) => ({
                  key: c.key || "none",
                  label: CHANNEL[c.key] ?? c.key,
                  value: n(c.sales),
                  shown: money(c.sales),
                  note: t("{n} orders · {new} new customers", { n: c.orders, new: c.new_customers }),
                }))}
              />
            ) : (
              <Empty description={t("No orders taken in this period.")} />
            )}
          </Card>
        </Col>
        <Col xs={24} lg={16}>
          <Card
            size="small"
            title={t("Where shoppers came from")}
            style={{ height: "100%" }}
            extra={<Csv path={path} query={period} table="sources" what={t("where shoppers came from")} />}
          >
            {m.sources.length ? (
              <>
                <SourceTable rows={m.sources} name={sourceName} />
                {note(
                  t(
                    "Not known: the shopper didn't allow analytics cookies, ordered in the app, or ordered before this was tracked. With analytics allowed, the first link or site that brought them counts for 30 days.",
                  ),
                )}
              </>
            ) : (
              <Empty description={t("No orders taken in this period.")} />
            )}
          </Card>
        </Col>
      </Row>
      <Card
        size="small"
        title={t("Looked at, added, ordered")}
        extra={<Csv path={path} query={period} table="products" what={t("products")} />}
      >
        {m.products.length ? (
          <Table<Schemas["ProductInterest"]>
            size="small"
            rowKey="product_id"
            pagination={false}
            dataSource={m.products}
            scroll={{ x: 480 }}
            columns={[
              { title: t("Product"), dataIndex: "product_name" },
              { title: t("Views"), dataIndex: "views", align: "end", className: "num" },
              { title: t("Added"), dataIndex: "bag_adds", align: "end", className: "num" },
              {
                title: t("Added per view"),
                align: "end",
                className: "num",
                render: (_, r) => share(r.bag_adds, r.views),
              },
              { title: t("Boxes ordered"), dataIndex: "boxes", align: "end", className: "num" },
            ]}
          />
        ) : (
          <Empty description={t("No product views counted in this period.")} />
        )}
      </Card>
    </Flex>
  );
}

// ------------------------------------------------------------------ operations

/** Hours as staff think of them: hours under two days, days after. */
const hours = (v: string | null | undefined) =>
  v === null || v === undefined
    ? "—"
    : n(v) < 48
      ? t("{n} h", { n: n(v).toFixed(1) })
      : t("{n} days", { n: (n(v) / 24).toFixed(1) });

/** On time as a %, flagged in words and an icon (not colour alone) below 90%. */
function OnTime({ value }: { value: string | null }) {
  if (value === null) return <>—</>;
  const low = n(value) < 90;
  return (
    <span style={{ color: low ? ERROR : undefined }}>
      {low && <WarningFilled aria-hidden style={{ marginInlineEnd: 4 }} />}
      {pct(value)}
      {low && <span className="sr-only"> {t("(below 90%)")}</span>}
    </span>
  );
}

function Operations({ period }: { period: Period }) {
  const [area, setArea] = useState<"cities" | "zones">("cities");
  const q = useQuery({
    queryKey: ["analytics-operations", period.from, period.to],
    staleTime: 60_000, // reports: tab switches reuse the last minute's answer; saves still refresh them
    queryFn: () => unwrap(client.GET("/api/v1/admin/accounts/analytics/operations", { params: { query: period } })),
    placeholderData: keepPreviousData,
  });
  if (q.error) return <Failed error={q.error} retry={() => q.refetch()} />;
  if (!q.data) return <Loading shape="report" />;
  const o = q.data;
  const b = o.bags;
  const places = o[area];
  const path = "/api/v1/admin/accounts/analytics/operations";
  const delivered = o.speed.reduce((sum, s) => sum + s.orders, 0);
  const placeName = (k: string) =>
    k === "*" ? t("Other") : k === "" ? t("Pickup point") : area === "zones" ? t("Zone {n}", { n: k }) : k;
  return (
    <Flex vertical gap={16} style={{ opacity: q.isFetching && q.isPlaceholderData ? 0.6 : 1 }}>
      <Row gutter={[12, 12]}>
        <Col xs={12} md={8}>
          <Stat
            label={t("Delivered on time")}
            value={<OnTime value={o.on_time} />}
            foot={small(t("{n} of {all} late", { n: o.late, all: delivered }))}
          />
        </Col>
        <Col xs={12} md={8}>
          <Stat
            label={t("Late right now")}
            value={
              <span style={{ color: o.late_now.length ? ERROR : undefined }}>
                {o.late_now.length > 0 && <WarningFilled aria-hidden style={{ marginInlineEnd: 6 }} />}
                {count(o.late_now.length)}
              </span>
            }
            foot={small(t("orders past the time promised"))}
          />
        </Col>
        <Col xs={24} md={8}>
          <Stat
            label={t("Boxes returned")}
            value={pct(o.return_rate)}
            foot={small(t("{n} of {all} delivered, so far", { n: o.returned_boxes, all: o.delivered_boxes }))}
          />
        </Col>
      </Row>
      {o.late_now.length > 0 && (
        <Card
          size="small"
          title={t("Late right now")}
          extra={<Csv path={path} query={period} table="late" what={t("late orders")} />}
        >
          <Table<Schemas["LateOrder"]>
            size="small"
            rowKey="order_number"
            pagination={{ pageSize: 10, hideOnSinglePage: true }}
            dataSource={o.late_now}
            scroll={{ x: 520 }}
            columns={[
              {
                title: t("Order"),
                render: (_, r) => <Link to={`/orders/${r.order_number}`}>{r.order_number}</Link>,
              },
              { title: t("Status"), render: (_, r) => <StatusTag status={r.order_status} /> },
              { title: t("Delivery"), dataIndex: "method" },
              { title: t("Promised by"), render: (_, r) => when(r.promised_by) },
            ]}
          />
        </Card>
      )}
      <Card
        size="small"
        title={t("How fast orders arrive")}
        extra={<Csv path={path} query={period} table="speed" what={t("delivery speed")} />}
      >
        {o.speed.length ? (
          <Table<Schemas["Speed"]>
            size="small"
            rowKey="method"
            pagination={false}
            dataSource={o.speed}
            scroll={{ x: 720 }}
            columns={[
              { title: t("Delivery"), dataIndex: "name" },
              { title: t("Delivered"), dataIndex: "orders", align: "end", className: "num" },
              { title: t("On time"), align: "end", className: "num", render: (_, r) => <OnTime value={r.on_time} /> },
              { title: t("Late"), dataIndex: "late", align: "end", className: "num" },
              { title: t("Usually"), align: "end", className: "num", render: (_, r) => hours(r.median_hours) },
              {
                title: t("9 in 10 within"),
                align: "end",
                className: "num",
                render: (_, r) => hours(r.slowest_hours),
              },
              { title: t("Packing"), align: "end", className: "num", render: (_, r) => hours(r.packing_hours) },
              { title: t("On the road"), align: "end", className: "num", render: (_, r) => hours(r.road_hours) },
            ]}
          />
        ) : (
          <Empty description={t("No orders delivered in this period.")} />
        )}
        {note(
          t(
            "For orders delivered in these days, from the order being taken to it arriving (for a pickup point: ready to collect). On time means by the end of the delivery window the customer picked, otherwise by the end of the last day the delivery option promises. Packing runs to the courier taking it; on the road, from then to the door.",
          ),
        )}
      </Card>
      <Row gutter={[12, 12]}>
        <Col xs={24} lg={12}>
          <Card
            size="small"
            title={t("What comes back, and why")}
            style={{ height: "100%" }}
            extra={<Csv path={path} query={period} table="returns" what={t("returns by product")} />}
          >
            {o.reasons.length ? (
              <Flex vertical gap={16}>
                <Bars
                  rows={o.reasons.map((r) => ({
                    key: r.reason,
                    label: RETURN_REASON[r.reason] ?? r.reason,
                    value: r.boxes,
                    shown: t("{n} boxes", { n: r.boxes }),
                    note: t("{n} returns", { n: r.returns }),
                  }))}
                />
                <Table<Schemas["Returned"]>
                  size="small"
                  rowKey="product_name"
                  pagination={false}
                  dataSource={o.returned}
                  scroll={{ x: 440 }}
                  columns={[
                    { title: t("Product"), dataIndex: "product_name" },
                    { title: t("Delivered"), dataIndex: "delivered", align: "end", className: "num" },
                    { title: t("Back"), dataIndex: "returned", align: "end", className: "num" },
                    { title: t("Rate"), align: "end", className: "num", render: (_, r) => pct(r.rate) },
                    { title: t("Mostly"), render: (_, r) => RETURN_REASON[r.reason] ?? r.reason },
                  ]}
                />
              </Flex>
            ) : (
              <Empty
                description={
                  o.delivered_boxes
                    ? t("Nothing delivered in these days has come back.")
                    : t("No orders delivered in this period.")
                }
              />
            )}
            {note(
              t(
                "Of the boxes delivered in these days: how many have come back so far, and why. Returns can come in up to {n} days after delivery, so recent days can still rise.",
                { n: o.return_window_days },
              ),
            )}
          </Card>
        </Col>
        <Col xs={24} lg={12}>
          <Card
            size="small"
            title={t("Where customers are")}
            style={{ height: "100%" }}
            extra={
              <Flex gap={8} align="center">
                <Segmented
                  size="small"
                  aria-label={t("Group by")}
                  value={area}
                  onChange={(v) => setArea(v as typeof area)}
                  options={[
                    { value: "cities", label: t("City") },
                    { value: "zones", label: t("Zone") },
                  ]}
                />
                <Csv path={path} query={period} table={area} what={area === "zones" ? t("zones") : t("cities")} />
              </Flex>
            }
          >
            {places.length ? (
              <Bars
                rows={places.map((p) => ({
                  key: p.key || "pickup",
                  label: placeName(p.key),
                  value: n(p.sales),
                  shown: money(p.sales),
                  note: t("{n} orders", { n: p.orders }),
                }))}
              />
            ) : (
              <Empty description={t("No orders delivered in this period.")} />
            )}
          </Card>
        </Col>
      </Row>
      <Card
        size="small"
        title={t("Bags left behind")}
        extra={<Csv path={path} query={period} table="bags" what={t("bags left behind")} />}
      >
        <Row gutter={[12, 12]} style={{ marginBottom: 12 }}>
          <Col xs={12} md={6}>
            <Stat label={t("Bags left")} value={count(b.left)} />
          </Col>
          <Col xs={12} md={6}>
            <Stat label={t("Worth")} value={money(b.left_value)} />
          </Col>
          <Col xs={12} md={6}>
            <Stat label={t("Signed in")} value={count(b.left_signed_in)} foot={small(t("you can see who they are"))} />
          </Col>
          <Col xs={12} md={6}>
            <Stat label={t("Bags that became orders")} value={share(b.ordered, b.ordered + b.left)} />
          </Col>
        </Row>
        {b.recent.length > 0 && (
          <Table<Schemas["LeftBag"]>
            size="small"
            rowKey={(r) => `${r.last_active}-${r.user_id ?? "guest"}`}
            pagination={false}
            dataSource={b.recent}
            scroll={{ x: 480 }}
            columns={[
              { title: t("Last active"), render: (_, r) => when(r.last_active) },
              {
                title: t("Customer"),
                render: (_, r) =>
                  r.user_id ? <Link to={`/customers/${r.user_id}`}>{r.customer || t("Customer")}</Link> : t("Guest"),
              },
              { title: t("Boxes"), dataIndex: "boxes", align: "end", className: "num" },
              { title: t("Worth"), align: "end", className: "num", render: (_, r) => money(r.value) },
            ]}
          />
        )}
        {note(
          t(
            "Bags with boxes in them, untouched for a day and never ordered, last used in these days. Worth is at today's prices.",
          ),
        )}
      </Card>
    </Flex>
  );
}

// ------------------------------------------------------------------ reorder

function Reorder() {
  const can = useCan();
  const [cover, setCover] = useState(60);
  const q = useQuery({
    queryKey: ["analytics-reorder", cover],
    staleTime: 60_000, // reports: tab switches reuse the last minute's answer; saves still refresh them
    queryFn: () => unwrap(client.GET("/api/v1/admin/accounts/analytics/reorder", { params: { query: { cover } } })),
    placeholderData: keepPreviousData,
  });
  return (
    <Card
      size="small"
      title={t("What to reorder")}
      extra={
        <Flex gap={8} align="center">
          <Segmented
            size="small"
            aria-label={t("Stock to last")}
            value={cover}
            onChange={(v) => setCover(Number(v))}
            options={[30, 60, 90].map((d) => ({ value: d, label: t("{n} days", { n: d }) }))}
          />
          <Csv
            path="/api/v1/admin/accounts/analytics/reorder"
            query={{ cover: String(cover) }}
            table="csv"
            what={t("what to reorder")}
          />
          {can("inventory.view") && <Link to="/purchase-orders?tab=plan">{t("Make purchase orders")}</Link>}
        </Flex>
      }
    >
      {q.error ? (
        <Failed error={q.error} retry={() => q.refetch()} />
      ) : !q.data ? (
        <Loading shape="rows" />
      ) : q.data.rows.length ? (
        <Table<Schemas["Suggestion"]>
          size="small"
          rowKey="sku_code"
          pagination={{ pageSize: 10, hideOnSinglePage: true }}
          dataSource={q.data.rows}
          scroll={{ x: 560 }}
          style={{ opacity: q.isFetching && q.isPlaceholderData ? 0.6 : 1 }}
          columns={[
            {
              title: t("Item"),
              render: (_, r) => (
                <Flex vertical>
                  <span>
                    {r.product_name} · {r.variant_name}
                  </span>
                  <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                    {r.sku_code} · {itemLabel(r.item_label)}
                  </Typography.Text>
                </Flex>
              ),
            },
            { title: t("Sold in 90 days"), dataIndex: "sold", align: "end", className: "num" },
            { title: t("Sells in time"), dataIndex: "available", align: "end", className: "num" },
            { title: t("On order"), dataIndex: "on_order", align: "end", className: "num" },
            {
              title: t("Lasts"),
              align: "end",
              render: (_, r) =>
                r.days_left === null ? (
                  "—"
                ) : (
                  <Tag
                    color={r.days_left < 14 ? "error" : r.days_left < 30 ? "warning" : undefined}
                    icon={r.days_left < 30 ? <WarningFilled aria-hidden /> : undefined}
                  >
                    {t("{n} days", { n: r.days_left })}
                  </Tag>
                ),
            },
            {
              title: t("Order"),
              align: "end",
              className: "num",
              render: (_, r) => <strong>{t("{n} boxes", { n: r.order })}</strong>,
            },
          ]}
        />
      ) : (
        <Empty
          description={t("Nothing to reorder: everything sold in the last 90 days has stock for {n} days.", {
            n: cover,
          })}
        />
      )}
      {note(
        t(
          "At the last 90 days' pace, against boxes you can still sell (not near expiry, not held for orders). Add your supplier's delivery time to the days.",
        ),
      )}
    </Card>
  );
}
