import { DownloadOutlined, LockOutlined } from "@ant-design/icons";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import {
  App,
  Button,
  Card,
  Col,
  DatePicker,
  Flex,
  Result,
  Row,
  Segmented,
  Statistic,
  Table,
  Tabs,
  Typography,
} from "antd";
import dayjs from "dayjs";
import { useSearchParams } from "react-router";
import { Bar, BarChart, CartesianGrid, Tooltip, XAxis, YAxis } from "recharts";

import { client, unwrap } from "../api";
import {
  axisX,
  axisY,
  bar,
  barCursor,
  Bars,
  ChartCard,
  DataEnd,
  GRID,
  SERIES,
  scale,
  type Series,
  Tip,
  values,
} from "../charts";
import { useCan } from "../auth";
import { day, money, PAYMENT_METHOD, power } from "../format";
import { t } from "../i18n";
import { Loading } from "../loading";
import { AccountsOverview, BalanceSheet, BatchCosts, Cash, periodPresets, ProfitAndLoss, useLock } from "./Accounts";
import { Analytics } from "./accounts/Analytics";
import { Bank } from "./accounts/Bank";
import { Books } from "./accounts/Books";
import { MonthEnd } from "./accounts/MonthEnd";
import { Spending } from "./accounts/Spending";

const GROUPS = [
  { value: "day", label: t("By day") },
  { value: "product", label: t("By product") },
  { value: "shade", label: t("By shade") },
  { value: "power", label: t("By power") },
  { value: "payment", label: t("By payment") },
] as const;
type Group = (typeof GROUPS)[number]["value"];

/** Downloads a report as CSV with the staff session (a plain link wouldn't carry the admin cookie's header). */
function useCsv() {
  const { message } = App.useApp();
  return async (
    path:
      | "/api/v1/admin/reports/sales"
      | "/api/v1/admin/reports/payments"
      | "/api/v1/admin/reports/stock"
      | "/api/v1/admin/reports/wallet",
    query: Record<string, string>,
    name: string,
  ) => {
    const { data, error } = await client.GET(path, { params: { query: { ...query, export: "csv" } }, parseAs: "blob" });
    if (error || !data) return void message.error(t("The report couldn't be downloaded. Try again."));
    const url = URL.createObjectURL(data as Blob);
    Object.assign(document.createElement("a"), { href: url, download: `${name}.csv` }).click();
    URL.revokeObjectURL(url);
  };
}

/** The books for finance staff (Overview to Journal); sales and stock reports for everyone with reports access. */
export function Reports() {
  const can = useCan();
  const finance = can("reports.finance");
  const [params, setParams] = useSearchParams();
  const old: Record<string, string> = { payments: "cash", wallet: "balance", expenses: "spending" }; // older links
  const asked = params.get("tab") ?? (finance ? "overview" : "sales");
  const tab = old[asked] ?? asked;
  const presets = periodPresets();
  const from = params.get("from") ?? presets[0].from.format("YYYY-MM-DD");
  const to = params.get("to") ?? presets[0].to.format("YYYY-MM-DD");
  const period = { from, to };
  const set = (changes: Record<string, string>) => setParams({ ...Object.fromEntries(params.entries()), ...changes });
  const go = (key: string) => set({ tab: key });
  const books = finance
    ? [
        { key: "overview", label: t("Overview"), children: <AccountsOverview period={period} go={go} /> },
        { key: "analytics", label: t("Analytics"), children: <Analytics period={period} /> },
        { key: "pnl", label: t("Profit and loss"), children: <ProfitAndLoss period={period} /> },
        {
          key: "balance",
          label: t("Balance sheet"),
          children: <BalanceSheet period={period} wallet={<WalletReport from={from} to={to} />} />,
        },
        {
          key: "cash",
          label: t("Cash"),
          children: <Cash period={period} byMethod={<Payments from={from} to={to} />} />,
        },
        { key: "bank", label: t("Bank"), children: <Bank period={period} /> },
        { key: "spending", label: t("Bills and expenses"), children: <Spending period={period} /> },
        { key: "journal", label: t("Journal"), children: <Books period={period} /> },
        { key: "monthend", label: t("Month end"), children: <MonthEnd go={go} /> },
      ]
    : [];
  const noPeriod = tab === "stock" || tab === "monthend";
  return (
    <>
      <Flex justify="space-between" align="center" wrap gap={12} style={{ marginBottom: 4 }}>
        <Flex align="center" gap={12} wrap>
          <Typography.Title level={1} style={{ fontSize: 26, margin: 0 }}>
            {finance ? t("Accounts") : t("Reports")}
          </Typography.Title>
          {finance && <LockTag go={go} />}
        </Flex>
        {!noPeriod && (
          <DatePicker.RangePicker
            aria-label={t("Period")}
            value={[dayjs(from), dayjs(to)]}
            allowClear={false}
            format="D MMM YYYY"
            disabledDate={(d) => d.isAfter(dayjs(), "day")}
            presets={presets.map((p) => ({ label: p.label, value: [p.from, p.to] }))}
            onChange={(range) =>
              range?.[0] && range[1] && set({ from: range[0].format("YYYY-MM-DD"), to: range[1].format("YYYY-MM-DD") })
            }
          />
        )}
      </Flex>
      <Typography.Paragraph type="secondary" className="intro">
        {finance
          ? t(
              "The shop's books, kept from orders, payments, refunds, stock and the expenses you add. Pick a period at the top.",
            )
          : t("Sales and stock in detail. Download any table as a spreadsheet (CSV).")}
      </Typography.Paragraph>
      <Tabs
        activeKey={tab}
        onChange={go}
        destroyOnHidden // one tab's queries and chart at a time
        items={[
          ...books,
          { key: "sales", label: t("Sales"), children: <Sales from={from} to={to} /> },
          {
            key: "stock",
            label: t("Stock"),
            children: (
              <Flex vertical gap={16}>
                {finance && <BatchCosts />}
                <StockReport />
              </Flex>
            ),
          },
        ]}
      />
    </>
  );
}

/** "Closed through 31 Oct 2026", a click away from Month end. */
function LockTag({ go }: { go: (tab: string) => void }) {
  const { locked } = useLock();
  if (!locked) return null;
  return (
    <Button size="small" icon={<LockOutlined aria-hidden />} onClick={() => go("monthend")}>
      {t("Closed through {date}", { date: day(locked) })}
    </Button>
  );
}

function Sales({ from, to }: { from: string; to: string }) {
  const [params, setParams] = useSearchParams();
  const group = (params.get("group") ?? "day") as Group;
  const csv = useCsv();
  const report = useQuery({
    queryKey: ["report-sales", group, from, to],
    queryFn: () => unwrap(client.GET("/api/v1/admin/reports/sales", { params: { query: { group, from, to } } })),
    placeholderData: keepPreviousData,
  });
  if (report.error)
    return (
      <Result
        status="error"
        title={report.error.message}
        extra={<Button onClick={() => report.refetch()}>{t("Retry")}</Button>}
      />
    );
  if (!report.data) return <Loading shape="report" />;
  const r = report.data;
  const money$ = r.totals.revenue !== null;
  const label = (key: string, name: string) =>
    group === "day"
      ? day(key)
      : group === "power"
        ? power(String(Number(key)))
        : group === "payment"
          ? (PAYMENT_METHOD[key] ?? name)
          : name;
  const rows = r.rows.map((row) => ({
    ...row,
    label: label(row.key, row.name),
    value: Number(money$ ? row.revenue : row.boxes),
  }));
  const sold: Series[] = [
    {
      key: "value",
      name: money$ ? t("Revenue") : t("Boxes sold"),
      color: SERIES[0],
      kind: "bar",
      format: (v) => (money$ ? money(v) : String(v)),
    },
  ];

  return (
    <Flex vertical gap={16}>
      <Flex justify="space-between" wrap gap={8}>
        <Segmented
          aria-label={t("Group sales")}
          options={[...GROUPS]}
          value={group}
          onChange={(g) => setParams({ ...Object.fromEntries(params.entries()), group: String(g) })}
        />
        <Button
          icon={<DownloadOutlined aria-hidden />}
          onClick={() =>
            void csv("/api/v1/admin/reports/sales", { group, from, to }, `primzee-sales-${group}-${from}-${to}`)
          }
        >
          {t("Download CSV")}
        </Button>
      </Flex>
      <Row gutter={[16, 16]}>
        <Col xs={12} md={8}>
          <Card>
            <Statistic title={t("Orders")} value={r.totals.orders} className="fig" />
          </Card>
        </Col>
        <Col xs={12} md={8}>
          <Card>
            <Statistic title={t("Boxes")} value={r.totals.boxes} className="fig" />
          </Card>
        </Col>
        {money$ && (
          <Col xs={24} md={8}>
            <Card>
              <Statistic
                title={t("Revenue (after discounts, before delivery)")}
                value={money(r.totals.revenue)}
                className="fig"
              />
            </Card>
          </Col>
        )}
      </Row>
      {rows.length > 0 &&
        (group === "day" || group === "power" ? (
          <ChartCard
            title={money$ ? t("Revenue") : t("Boxes sold")}
            label={`${money$ ? t("Revenue") : t("Boxes sold")}, ${GROUPS.find((g) => g.value === group)?.label.toLowerCase() ?? ""}`}
            series={sold}
            rows={rows}
            xKey="label"
            xTitle={GROUPS.find((g) => g.value === group)?.label ?? ""}
            loading={report.isFetching && report.isPlaceholderData}
          >
            <BarChart data={rows} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
              <CartesianGrid stroke={GRID} vertical={false} />
              <XAxis dataKey="label" {...axisX} />
              <YAxis {...axisY} {...scale(values(rows, ["value"]), { integer: !money$ })} />
              <Tooltip content={<Tip series={sold} />} cursor={barCursor} />
              <Bar dataKey="value" fill={SERIES[0]} shape={DataEnd} {...bar} />
            </BarChart>
          </ChartCard>
        ) : (
          <Card size="small" title={money$ ? t("Revenue") : t("Boxes sold")}>
            <Bars
              rows={rows.slice(0, 15).map((row) => ({
                key: row.key,
                label: row.label,
                value: row.value,
                shown: money$ ? money(row.value) : String(row.value),
              }))}
            />
            {rows.length > 15 && (
              <Typography.Paragraph type="secondary" style={{ fontSize: 13, margin: "12px 0 0" }}>
                {t("Top {n}; every row is in the table below", { n: 15 })}
              </Typography.Paragraph>
            )}
          </Card>
        ))}
      <Table
        rowKey="key"
        size="small"
        dataSource={rows}
        pagination={{ pageSize: 50, hideOnSinglePage: true }}
        locale={{ emptyText: t("No sales in this period.") }}
        columns={[
          {
            title: GROUPS.find((g) => g.value === group)
              ?.label.replace("By ", "")
              .replace(/^./, (c) => c.toUpperCase()),
            dataIndex: "label",
          },
          { title: t("Orders"), dataIndex: "orders", align: "right", className: "num" },
          { title: t("Boxes"), dataIndex: "boxes", align: "right", className: "num" },
          ...(money$
            ? [{ title: t("Revenue"), dataIndex: "revenue", align: "right" as const, className: "num", render: money }]
            : []),
        ]}
      />
    </Flex>
  );
}

function Payments({ from, to }: { from: string; to: string }) {
  const csv = useCsv();
  const report = useQuery({
    queryKey: ["report-payments", from, to],
    queryFn: () => unwrap(client.GET("/api/v1/admin/reports/payments", { params: { query: { from, to } } })),
  });
  if (report.error) return <Result status="error" title={report.error.message} />;
  if (!report.data) return <Loading shape="report" />;
  const r = report.data;
  return (
    <Card
      size="small"
      title={t("Payments and refunds by method")}
      extra={
        <Button
          icon={<DownloadOutlined aria-hidden />}
          onClick={() => void csv("/api/v1/admin/reports/payments", { from, to }, `primzee-payments-${from}-${to}`)}
        >
          {t("Download CSV")}
        </Button>
      }
    >
      <Table
        rowKey="payment_method"
        size="small"
        pagination={false}
        dataSource={r.rows}
        scroll={{ x: 560 }}
        columns={[
          { title: t("Method"), render: (_, row) => PAYMENT_METHOD[row.payment_method] ?? row.payment_method },
          { title: t("Payments"), dataIndex: "captured_count", align: "right", className: "num" },
          { title: t("Taken"), dataIndex: "captured", align: "right", className: "num", render: money },
          { title: t("Refunded"), dataIndex: "refunded", align: "right", className: "num", render: money },
          {
            title: t("Refunds still open"),
            dataIndex: "refunds_open",
            align: "right",
            className: "num",
            render: money,
          },
        ]}
      />
      <Typography.Paragraph type="secondary" style={{ margin: "12px 0 0", fontSize: 13 }}>
        {t("Cash on delivery still to collect (shipped, not delivered): {amount} · {n} orders", {
          amount: money(r.cod_to_collect),
          n: r.cod_to_collect_count,
        })}
      </Typography.Paragraph>
    </Card>
  );
}

const LOT_SOURCE: Record<string, string> = {
  promo: t("Promotion credit"),
  goodwill: t("Goodwill (staff)"),
  gift_card: t("Gift cards"),
  refund: t("Refunds"),
  top_up: t("Card top-ups"),
};

/** What customers' wallets hold now (owed to them), and what came in and went out in the period. */
function WalletReport({ from, to }: { from: string; to: string }) {
  const csv = useCsv();
  const report = useQuery({
    queryKey: ["report-wallet", from, to],
    queryFn: () => unwrap(client.GET("/api/v1/admin/reports/wallet", { params: { query: { from, to } } })),
  });
  if (report.error) return <Result status="error" title={report.error.message} />;
  if (!report.data) return <Loading shape="report" />;
  const held = report.data.rows.reduce((n, r) => n + Number(r.held), 0);
  return (
    <Flex vertical gap={16}>
      <Flex justify="space-between" wrap gap={8} align="center">
        <Card size="small">
          <Statistic title={t("Held in wallets now (owed to customers)")} value={money(String(held))} className="fig" />
        </Card>
        <Button
          icon={<DownloadOutlined aria-hidden />}
          onClick={() => void csv("/api/v1/admin/reports/wallet", { from, to }, `primzee-wallet-${from}-${to}`)}
        >
          {t("Download CSV")}
        </Button>
      </Flex>
      <Table
        rowKey="lot_source"
        size="small"
        pagination={false}
        dataSource={report.data.rows}
        columns={[
          { title: t("From"), render: (_, r) => LOT_SOURCE[r.lot_source] ?? r.lot_source },
          { title: t("Held now"), dataIndex: "held", align: "right", className: "num", render: money },
          { title: t("Added"), dataIndex: "added", align: "right", className: "num", render: money },
          { title: t("Spent"), dataIndex: "spent", align: "right", className: "num", render: money },
          { title: t("Expired"), dataIndex: "expired", align: "right", className: "num", render: money },
          { title: t("Paid back"), dataIndex: "paid_back", align: "right", className: "num", render: money },
        ]}
      />
    </Flex>
  );
}

function StockReport() {
  const csv = useCsv();
  const report = useQuery({
    queryKey: ["report-stock"],
    queryFn: () => unwrap(client.GET("/api/v1/admin/reports/stock")),
  });
  if (report.error) return <Result status="error" title={report.error.message} />;
  if (!report.data) return <Loading shape="report" />;
  const value$ = report.data.some((r) => r.retail_value !== null);
  return (
    <Card
      size="small"
      title={t("Stock by product")}
      extra={
        <Button
          icon={<DownloadOutlined aria-hidden />}
          onClick={() => void csv("/api/v1/admin/reports/stock", {}, "primzee-stock")}
        >
          {t("Download CSV")}
        </Button>
      }
    >
      <Table
        rowKey="product_name"
        size="small"
        pagination={false}
        scroll={{ x: 560 }}
        dataSource={report.data}
        columns={[
          { title: t("Product (live)"), dataIndex: "product_name" },
          { title: t("Powers and box sizes"), dataIndex: "skus", align: "right", className: "num" },
          { title: t("Sold out"), dataIndex: "sold_out", align: "right", className: "num" },
          { title: t("Boxes on hand"), dataIndex: "on_hand", align: "right", className: "num" },
          ...(value$
            ? [
                {
                  title: t("Value at retail price"),
                  dataIndex: "retail_value",
                  align: "right" as const,
                  className: "num",
                  render: money,
                },
              ]
            : []),
        ]}
      />
    </Card>
  );
}
