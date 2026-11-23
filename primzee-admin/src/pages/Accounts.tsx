import { CheckCircleFilled, DeleteOutlined, DownloadOutlined, EditOutlined, PlusOutlined } from "@ant-design/icons";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Alert,
  AutoComplete,
  App,
  Button,
  Card,
  Col,
  DatePicker,
  Drawer,
  Empty,
  Flex,
  Form,
  Input,
  InputNumber,
  Popconfirm,
  Radio,
  Result,
  Row,
  Segmented,
  Select,
  Table,
  Tag,
  Typography,
} from "antd";
import dayjs, { type Dayjs } from "dayjs";
import { useState, type ReactNode } from "react";
import { Bar, CartesianGrid, ComposedChart, LabelList, Line, ReferenceLine, Tooltip, XAxis, YAxis } from "recharts";

import { Link } from "react-router";

import { client, unwrap, type Schemas } from "../api";
import {
  axisX,
  axisY,
  bar,
  barCursor,
  BASE,
  ChartCard,
  DataEnd,
  endLabel,
  GRID,
  SERIES,
  type Series,
  endDot,
  monthTicks,
  scale,
  Spark,
  Tip,
  TOTAL,
  values,
} from "../charts";
import { useCan } from "../auth";
import { BigMoney, day, money } from "../format";
import { t } from "../i18n";
import { Loading } from "../loading";
import { ImageUpload } from "./Media";

type Pnl = Schemas["Pnl"];
type Expense = Schemas["Expense"];
type Transfer = Schemas["Transfer"];
type Collection = Schemas["Collection"];
export type Period = { from: string; to: string };

/** Account names in staff words (the API and the accountant's CSV use the English names and codes). */
export const ACCOUNT: Record<string, string> = {
  "1000": t("Bank"),
  "1010": t("Cash on hand"),
  "1100": t("Payment gateway (not yet paid out)"),
  "1110": t("Cash with couriers"),
  "1200": t("Stock at cost"),
  "2000": t("Customer payments in advance"),
  "2100": t("Gift cards outstanding"),
  "2200": t("Wallet balances"),
  "2300": t("Tax payable"),
  "2500": t("Owed to suppliers"),
  "3000": t("Owner's money"),
  "4000": t("Lens sales"),
  "4010": t("Discounts"),
  "4015": t("Reward points used"),
  "4020": t("Returns"),
  "4100": t("Delivery charges"),
  "4200": t("Expired gift card and credit balances"),
  "4300": t("Other income"),
  "5000": t("Cost of goods sold"),
  "5100": t("Stock written off"),
  "6000": t("Rent"),
  "6010": t("Salaries"),
  "6020": t("Marketing and ads"),
  "6025": t("Store credit given"),
  "6030": t("Courier and delivery"),
  "6040": t("Payment fees"),
  "6050": t("Packaging"),
  "6060": t("Software and subscriptions"),
  "6070": t("Utilities and phone"),
  "6080": t("Professional fees"),
  "6090": t("Other expenses"),
};
export const account = (code: string) => `${ACCOUNT[code] ?? code} · ${code}`;

/**
 * A marketing cost's campaign: the utm_campaign in its ads' links, so Analytics › Marketing can set what it cost
 * against the orders it brought. Shown for marketing only; offers the names already in use (lower case, as kept).
 */
export function CampaignField() {
  const form = Form.useFormInstance();
  const marketing = Form.useWatch("category", form) === "marketing";
  const names = useQuery({
    queryKey: ["campaigns"],
    queryFn: () => unwrap(client.GET("/api/v1/admin/accounts/campaigns")),
    enabled: marketing,
    staleTime: 5 * 60_000,
  });
  if (!marketing) return null;
  return (
    <Form.Item
      name="campaign"
      label={t("Campaign (optional)")}
      extra={t(
        "The utm_campaign in this ad's links, e.g. eid-26. Analytics then sets this cost against the orders it brought.",
      )}
    >
      <AutoComplete
        options={(names.data ?? []).map((value) => ({ value }))}
        filterOption={(input, option) => String(option?.value ?? "").includes(input.trim().toLowerCase())}
      >
        <Input maxLength={80} />
      </AutoComplete>
    </Form.Item>
  );
}

export const CATEGORY: Record<string, string> = {
  rent: t("Rent"),
  salaries: t("Salaries"),
  marketing: t("Marketing and ads"),
  courier: t("Courier and delivery"),
  payment_fees: t("Payment fees"),
  packaging: t("Packaging"),
  software: t("Software and subscriptions"),
  utilities: t("Utilities and phone"),
  professional: t("Professional fees"),
  other: t("Other expenses"),
};

export const KIND: Record<string, string> = {
  payment: t("Payment received"),
  sale: t("Sale delivered"),
  refund: t("Refund"),
  gift_card_sold: t("Gift card sold"),
  wallet_top_up: t("Wallet top-up"),
  breakage: t("Expired balance"),
  gift_card: t("Gift card"),
  store_credit: t("Store credit"),
  wallet: t("Wallet"),
  stock_in: t("Stock received"),
  cost_of_sale: t("Cost of sale"),
  write_off: t("Stock correction"),
  expense: t("Expense"),
  transfer: t("Transfer"),
  bill: t("Bill"),
  supplier_payment: t("Supplier paid"),
  adjustment: t("Adjustment"),
};

export const TRANSFER: Record<string, string> = {
  cod_payout: t("Courier paid over cash"),
  gateway_payout: t("Card gateway payout"),
  owner_in: t("Owner put money in"),
  owner_out: t("Owner took money out"),
};

export const n = (v: string | number | null | undefined) => Number(v ?? 0);
/** A statement amount: nothing is a dash, so "−QAR 0.00" never shows. */
export const amount = (v: number | string) => (Math.abs(n(v)) < 0.0005 ? "—" : money(n(v)));

/** Where the books are closed: closed days are greyed out in every date picker (the API refuses them anyway). */
export function useLock() {
  const q = useQuery({
    queryKey: ["accounts-lock"],
    queryFn: () => unwrap(client.GET("/api/v1/admin/accounts/lock")),
    staleTime: 60_000,
  });
  const locked = q.data?.locked_through ?? null;
  return {
    locked,
    /** For DatePicker disabledDate: closed days and the future. */
    closed: (d: Dayjs) => d.isAfter(dayjs(), "day") || (!!locked && !d.isAfter(dayjs(locked), "day")),
  };
}

/** Presets most people mean by "a period", plus any range. */
export function periodPresets(): { value: string; label: string; from: Dayjs; to: Dayjs }[] {
  const today = dayjs();
  const q = Math.floor(today.month() / 3) * 3;
  return [
    { value: "month", label: t("This month"), from: today.startOf("month"), to: today },
    {
      value: "last_month",
      label: t("Last month"),
      from: today.subtract(1, "month").startOf("month"),
      to: today.subtract(1, "month").endOf("month"),
    },
    { value: "quarter", label: t("This quarter"), from: today.month(q).startOf("month"), to: today },
    { value: "year", label: t("This year"), from: today.startOf("year"), to: today },
    { value: "12m", label: t("Last 12 months"), from: today.subtract(1, "year").add(1, "day"), to: today },
  ];
}

/** Up or down against the previous period, in words and an arrow as well as colour (colour-not-only). */
export function Change({
  now,
  before,
  goodWhenUp = true,
  vs = t("vs previous period"),
  fresh = t("New this period"),
}: {
  now: number;
  before: number;
  goodWhenUp?: boolean;
  vs?: string;
  fresh?: string; // shown when there was nothing to compare with
}) {
  if (!before && !now) return <Typography.Text type="secondary">{t("No change")}</Typography.Text>;
  if (!before) return <Typography.Text type="secondary">{fresh}</Typography.Text>;
  const pct = ((now - before) / Math.abs(before)) * 100;
  const up = pct >= 0;
  const good = up === goodWhenUp;
  return (
    <Typography.Text style={{ color: good ? "#1F7A4D" : "#B3261E", fontSize: 13 }}>
      {up ? "▲" : "▼"} {Math.abs(pct).toFixed(1)}% {vs}
    </Typography.Text>
  );
}

export function Kpi({
  label,
  amount,
  foot,
  trend,
}: {
  label: string;
  amount: string | number;
  foot?: ReactNode;
  trend?: number[];
}) {
  return (
    <Card size="small" styles={{ body: { padding: 16 } }} style={{ height: "100%" }}>
      <Typography.Text type="secondary" style={{ fontSize: 13 }}>
        {label}
      </Typography.Text>
      <div className="fig" style={{ fontSize: "clamp(18px, 4.6vw, 24px)", fontWeight: 600, margin: "4px 0 2px" }}>
        <BigMoney amount={amount} />
      </div>
      {foot}
      {trend && <Spark values={trend} />}
    </Card>
  );
}

export function useOverview({ from, to }: Period) {
  return useQuery({
    queryKey: ["accounts-overview", from, to],
    staleTime: 60_000, // reports: tab switches reuse the last minute's answer; saves still refresh them
    queryFn: () => unwrap(client.GET("/api/v1/admin/accounts/overview", { params: { query: { from, to } } })),
    placeholderData: keepPreviousData,
  });
}

export function Failed({ error, retry }: { error: Error; retry: () => void }) {
  return <Result status="error" title={error.message} extra={<Button onClick={retry}>{t("Retry")}</Button>} />;
}

// ------------------------------------------------------------------ overview

export function AccountsOverview({ period, go }: { period: Period; go: (tab: string) => void }) {
  const q = useOverview(period);
  if (q.error) return <Failed error={q.error} retry={() => q.refetch()} />;
  if (!q.data) return <Loading shape="report" />;
  const o = q.data;
  const p = o.pnl;
  const prev = o.previous_pnl;
  const cashNow = o.cash.reduce((sum, c) => sum + n(c.closing), 0);
  const alerts = o.checks.filter((c) => c.level !== "ok");
  const trend = (key: "net_sales" | "gross_profit" | "expenses" | "net_profit") => o.months.map((m) => n(m[key]));
  const ticks = monthTicks(
    o.months.map((m) => m.month),
    (m, withYear) => dayjs(m).format(withYear ? "MMM YY" : "MMM"),
  );
  const rows: Record<string, unknown>[] = o.months.map((m, i) => ({
    label: dayjs(m.month).format("MMM YY"),
    tick: ticks[i],
    net_sales: n(m.net_sales),
    expenses: n(m.expenses),
    net_profit: n(m.net_profit),
  }));
  const year: Series[] = [
    { key: "net_sales", name: t("Net sales"), color: SERIES[0], kind: "bar", format: (v) => money(v) },
    { key: "expenses", name: t("Expenses"), color: SERIES[1], kind: "bar", format: (v) => money(v) },
    { key: "net_profit", name: t("Net profit"), color: TOTAL, kind: "total", format: (v) => money(v) },
  ];
  return (
    <Flex vertical gap={16}>
      {alerts.map((c) => (
        <Alert
          key={c.code}
          showIcon
          type={c.level === "error" ? "error" : c.level === "warn" ? "warning" : "info"}
          title={
            <>
              {c.title}
              {c.amount !== null && (
                <span className="num" style={{ whiteSpace: "nowrap" }}>
                  {" "}
                  · {money(c.amount)}
                </span>
              )}
            </>
          }
          description={c.detail || undefined}
          action={<Fix code={c.code} go={go} />}
        />
      ))}
      {!alerts.length && <Alert showIcon type="success" title={t("Books balance and nothing needs attention.")} />}
      <Row gutter={[12, 12]}>
        <Col xs={12} md={8} xxl={4}>
          <Kpi
            label={t("Net sales")}
            amount={p.net_sales}
            foot={<Change now={n(p.net_sales)} before={n(prev.net_sales)} />}
            trend={trend("net_sales")}
          />
        </Col>
        <Col xs={12} md={8} xxl={4}>
          <Kpi
            label={t("Gross profit")}
            amount={p.gross_profit}
            foot={
              <Typography.Text type="secondary" style={{ fontSize: 13 }}>
                {p.gross_margin === null ? "—" : t("{n}% margin", { n: p.gross_margin })}
              </Typography.Text>
            }
            trend={trend("gross_profit")}
          />
        </Col>
        <Col xs={12} md={8} xxl={4}>
          <Kpi
            label={t("Expenses")}
            amount={p.total_expenses}
            foot={<Change now={n(p.total_expenses)} before={n(prev.total_expenses)} goodWhenUp={false} />}
            trend={trend("expenses")}
          />
        </Col>
        <Col xs={12} md={8} xxl={4}>
          <Kpi
            label={t("Net profit")}
            amount={p.net_profit}
            foot={<Change now={n(p.net_profit)} before={n(prev.net_profit)} />}
            trend={trend("net_profit")}
          />
        </Col>
        <Col xs={12} md={8} xxl={4}>
          <Kpi
            label={t("Cash position")}
            amount={cashNow}
            foot={
              <Typography.Link style={{ fontSize: 13 }} onClick={() => go("cash")}>
                {t("Bank, cash, gateway and couriers")}
              </Typography.Link>
            }
          />
        </Col>
        <Col xs={12} md={8} xxl={4}>
          <Kpi
            label={t("What you owe")}
            amount={o.balance.total_liabilities}
            foot={
              <Typography.Link style={{ fontSize: 13 }} onClick={() => go("balance")}>
                {t("Gift cards, wallets, suppliers…")}
              </Typography.Link>
            }
          />
        </Col>
      </Row>
      <ChartCard
        title={t("Last 12 months")}
        label={t("Net sales and expenses by month, with net profit.")}
        series={year}
        rows={rows}
        xKey="label"
        xTitle={t("Month")}
        height={300}
        loading={q.isFetching && q.isPlaceholderData}
      >
        <ComposedChart data={rows} barGap={2} margin={{ top: 20, right: 8, bottom: 0, left: 0 }}>
          <CartesianGrid stroke={GRID} vertical={false} />
          <XAxis dataKey="tick" {...axisX} />
          <YAxis {...axisY} {...scale(values(rows, ["net_sales", "expenses", "net_profit"]))} />
          <ReferenceLine y={0} stroke={BASE} />
          <Tooltip content={<Tip series={year} />} cursor={barCursor} />
          <Bar dataKey="net_sales" fill={SERIES[0]} shape={DataEnd} {...bar} />
          <Bar dataKey="expenses" fill={SERIES[1]} shape={DataEnd} {...bar} />
          <Line
            dataKey="net_profit"
            stroke={TOTAL}
            strokeWidth={2}
            dot={endDot(rows.length - 1, TOTAL)}
            activeDot={{ r: 5, stroke: "#fff", strokeWidth: 2 }}
            isAnimationActive={false}
          >
            <LabelList dataKey="net_profit" content={endLabel(rows.length - 1, (v) => money(v))} />
          </Line>
        </ComposedChart>
      </ChartCard>
      <Row gutter={[12, 12]}>
        <Col xs={24} lg={12}>
          <Lines title={t("Where the money is")} lines={o.balance.assets} total={o.balance.total_assets} />
        </Col>
        <Col xs={24} lg={12}>
          <Lines title={t("What you owe")} lines={o.balance.liabilities} total={o.balance.total_liabilities} />
        </Col>
      </Row>
    </Flex>
  );
}

/** The one place to put each problem right. */
function Fix({ code, go }: { code: string; go: (tab: string) => void }) {
  const tab: Record<string, [string, string]> = {
    lots_without_cost: ["stock", t("Enter costs")],
    sales_without_cost: ["stock", t("Enter costs")],
    cod_with_couriers: ["cash", t("Record payout")],
    gateway_payouts: ["cash", t("Record payout")],
    month_to_close: ["monthend", t("Open month end")],
    closed_changed: ["monthend", t("Open month end")],
    bank_unmatched: ["bank", t("Open bank")],
  };
  const page: Record<string, [string, string]> = {
    refunds_waiting: ["/refunds", t("Open refunds")],
    cancelled_but_paid: ["/orders?status=cancelled", t("Open cancelled orders")],
  };
  if (tab[code])
    return (
      <Button size="small" onClick={() => go(tab[code][0])}>
        {tab[code][1]}
      </Button>
    );
  if (page[code])
    return (
      <Link to={page[code][0]}>
        <Button size="small" tabIndex={-1}>
          {page[code][1]}
        </Button>
      </Link>
    );
  return null;
}

function Lines({ title, lines, total }: { title: string; lines: Schemas["AmountLine"][]; total: string }) {
  return (
    <Card size="small" title={title} style={{ height: "100%" }}>
      {lines.length ? (
        <Flex vertical gap={8}>
          {lines.map((l) => (
            <Flex key={l.account} justify="space-between" gap={12}>
              <span>{ACCOUNT[l.account] ?? l.account}</span>
              <span className="num">{money(l.amount)}</span>
            </Flex>
          ))}
          <Flex justify="space-between" style={{ borderTop: "1px solid #ECEAEB", paddingTop: 8, fontWeight: 600 }}>
            <span>{t("Total")}</span>
            <span className="num">{money(total)}</span>
          </Flex>
        </Flex>
      ) : (
        <Typography.Text type="secondary">{t("Nothing yet.")}</Typography.Text>
      )}
    </Card>
  );
}

// ------------------------------------------------------------------ batch costs

/** Batch costs: fill in the batches without one (received before costs were kept), or correct a wrong one. A supplier
 * invoice usually prices every power of a shade the same, so staff pick a shade (or tick batches) and apply one cost. */
export function BatchCosts() {
  const can = useCan();
  const edit = can("accounts.manage") || can("inventory.update");
  const [show, setShow] = useState<"missing" | "all">("missing");
  const [product, setProduct] = useState<string | undefined>();
  const [picked, setPicked] = useState<number[]>([]);
  const [cost, setCost] = useState<number | null>(null);
  const queryClient = useQueryClient();
  const { message } = App.useApp();
  const q = useQuery({
    queryKey: ["lot-costs", show],
    queryFn: () => unwrap(client.GET("/api/v1/admin/accounts/lot-costs", { params: { query: { show } } })),
    placeholderData: keepPreviousData,
  });
  const save = useMutation({
    mutationFn: () =>
      unwrap(client.POST("/api/v1/admin/inventory/lots/cost", { body: { lot_ids: picked, unit_cost: String(cost) } })),
    onSuccess: () => {
      for (const key of ["lot-costs", "accounts-overview", "stock-sku", "month-end"])
        void queryClient.invalidateQueries({ queryKey: [key] });
      void message.success(
        t("Cost saved for {n} batches. Profit and stock value now include them.", { n: picked.length }),
      );
      setPicked([]);
      setProduct(undefined); // that shade is done; show what's left
    },
    onError: (e) => void message.error(e.message),
  });
  if (q.error) return <Failed error={q.error} retry={() => q.refetch()} />;
  const all = q.data ?? [];
  const name = (l: Schemas["LotCost"]) => `${l.product_name} · ${l.variant_name}`;
  const rows = product ? all.filter((l) => name(l) === product) : all;
  const products = [...new Set(all.map(name))];
  const boxes = (key: "quantity_on_hand" | "sold") => rows.reduce((sum, l) => sum + l[key], 0);
  const missing = all.filter((l) => l.unit_cost === null).length;
  return (
    <Card
      size="small"
      title={
        show === "missing"
          ? t("Batches without a cost · {n}", { n: all.length })
          : t("Batch costs · {n} batches", { n: all.length })
      }
      extra={
        <Flex gap={8} wrap>
          <Segmented
            aria-label={t("Show")}
            value={show}
            onChange={(v) => {
              setShow(v as "missing" | "all");
              setPicked([]);
              setProduct(undefined);
            }}
            options={[
              { value: "missing", label: t("Without a cost") },
              { value: "all", label: t("All batches") },
            ]}
          />
          <Select
            allowClear
            showSearch
            placeholder={t("All shades")}
            aria-label={t("Shade")}
            value={product}
            onChange={(v) => {
              setProduct(v);
              setPicked(v ? all.filter((l) => name(l) === v).map((l) => l.id) : []);
            }}
            options={products.map((p) => ({ value: p, label: p }))}
            style={{ minWidth: 240 }}
          />
        </Flex>
      }
    >
      {show === "missing" && !all.length && !q.isPending ? (
        <Empty
          image={<CheckCircleFilled style={{ fontSize: 40, color: "#1F7A4D" }} aria-hidden />}
          description={t("Every batch has a cost. To correct one, show all batches.")}
        />
      ) : (
        <>
          <Typography.Paragraph type="secondary" style={{ fontSize: 13 }}>
            {show === "missing"
              ? t(
                  "Pick a shade (or tick batches), enter one box's cost from the supplier's invoice and apply. Boxes already sold from those batches get the cost too.",
                )
              : t(
                  "To correct a cost, tick the batches and apply the right one: everything from those batches is re-valued. Batches costed in a closed month need that month reopened.",
                )}
          </Typography.Paragraph>
          {edit && (
            <Flex gap={8} wrap align="center" style={{ marginBottom: 12 }}>
              <InputNumber
                aria-label={t("Cost per box (QAR)")}
                placeholder={t("Cost per box (QAR)")}
                min={0}
                step={1}
                precision={3}
                className="num"
                style={{ width: 200 }}
                value={cost}
                onChange={setCost}
              />
              <Button
                type="primary"
                disabled={cost === null || !picked.length}
                loading={save.isPending}
                onClick={() => save.mutate()}
              >
                {picked.length ? t("Apply to {n} batches", { n: picked.length }) : t("Tick the batches to cost")}
              </Button>
              <Typography.Text type="secondary" className="num" style={{ fontSize: 13 }}>
                {t("{stock} boxes in stock · {sold} sold", { stock: boxes("quantity_on_hand"), sold: boxes("sold") })}
                {show === "all" && missing > 0 && ` · ${t("{n} without a cost", { n: missing })}`}
              </Typography.Text>
            </Flex>
          )}
          <Table<Schemas["LotCost"]>
            size="small"
            rowKey="id"
            loading={q.isPending}
            dataSource={rows}
            rowSelection={
              edit
                ? {
                    selectedRowKeys: picked,
                    onChange: (keys) => setPicked(keys as number[]),
                    selections: [Table.SELECTION_ALL, Table.SELECTION_NONE],
                  }
                : undefined
            }
            pagination={{ pageSize: 20, hideOnSinglePage: true, showSizeChanger: false }}
            scroll={{ x: 680 }}
            columns={[
              {
                title: t("Product"),
                render: (_, l) => (
                  <Flex vertical>
                    <span>{name(l)}</span>
                    <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                      {l.sku_code}
                    </Typography.Text>
                  </Flex>
                ),
              },
              { title: t("Batch"), dataIndex: "lot_number" },
              { title: t("Received"), render: (_, l) => day(l.received_on) },
              { title: t("In stock"), dataIndex: "quantity_on_hand", align: "end", className: "num" },
              { title: t("Sold"), dataIndex: "sold", align: "end", className: "num" },
              {
                title: t("Cost per box"),
                align: "end",
                className: "num",
                render: (_, l) =>
                  l.unit_cost === null ? <Tag color="warning">{t("No cost")}</Tag> : money(l.unit_cost),
              },
            ]}
          />
        </>
      )}
    </Card>
  );
}

// ------------------------------------------------------------------ profit and loss

type Row_ = {
  key: string;
  label: string;
  now: number;
  before: number;
  kind?: "total" | "grand" | "less";
  goodWhenUp?: boolean;
};

function pnlRows(p: Pnl, b: Pnl): Row_[] {
  const exp = new Map(b.expenses.map((x) => [x.account, n(x.amount)]));
  const codes = [...new Set([...p.expenses.map((x) => x.account), ...b.expenses.map((x) => x.account)])].sort();
  const now = new Map(p.expenses.map((x) => [x.account, n(x.amount)]));
  return [
    { key: "gross", label: t("Lens sales"), now: n(p.gross_sales), before: n(b.gross_sales) },
    { key: "delivery", label: t("Delivery charges"), now: n(p.delivery_charges), before: n(b.delivery_charges) },
    { key: "disc", label: t("Discounts"), now: -n(p.discounts), before: -n(b.discounts), kind: "less" },
    { key: "points", label: t("Reward points used"), now: -n(p.points_used), before: -n(b.points_used), kind: "less" },
    { key: "returns", label: t("Returns"), now: -n(p.returns), before: -n(b.returns), kind: "less" },
    { key: "net", label: t("Net sales"), now: n(p.net_sales), before: n(b.net_sales), kind: "total" },
    {
      key: "cogs",
      label: t("Cost of goods sold"),
      now: -n(p.cost_of_goods_sold),
      before: -n(b.cost_of_goods_sold),
      kind: "less",
    },
    {
      key: "wo",
      label: t("Stock written off"),
      now: -n(p.stock_written_off),
      before: -n(b.stock_written_off),
      kind: "less",
    },
    { key: "gp", label: t("Gross profit"), now: n(p.gross_profit), before: n(b.gross_profit), kind: "total" },
    {
      key: "breakage",
      label: t("Expired gift card and credit balances"),
      now: n(p.breakage),
      before: n(b.breakage),
    },
    { key: "other", label: t("Other income"), now: n(p.other_income), before: n(b.other_income) },
    ...codes.map((c) => ({
      key: c,
      label: ACCOUNT[c] ?? c,
      now: -(now.get(c) ?? 0),
      before: -(exp.get(c) ?? 0),
      kind: "less" as const,
    })),
    { key: "np", label: t("Net profit"), now: n(p.net_profit), before: n(b.net_profit), kind: "grand" },
  ];
}

export function ProfitAndLoss({ period }: { period: Period }) {
  const q = useOverview(period);
  if (q.error) return <Failed error={q.error} retry={() => q.refetch()} />;
  if (!q.data) return <Loading shape="statement" />;
  const o = q.data;
  const rows = pnlRows(o.pnl, o.previous_pnl);
  const csv = () => {
    const lines = [
      [t("Line"), `${o.start} → ${o.end}`, `${o.previous_start} → ${o.previous_end}`],
      ...rows.map((r) => [r.label, r.now.toFixed(3), r.before.toFixed(3)]),
    ];
    const blob = new Blob(
      ["﻿" + lines.map((l) => l.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(",")).join("\n")],
      { type: "text/csv" },
    );
    Object.assign(document.createElement("a"), {
      href: URL.createObjectURL(blob),
      download: `primzee-profit-and-loss-${o.start}-${o.end}.csv`,
    }).click();
  };
  return (
    <Card
      size="small"
      title={t("Profit and loss · {from} to {to}", { from: day(o.start), to: day(o.end) })}
      extra={
        <Button icon={<DownloadOutlined aria-hidden />} onClick={csv}>
          {t("Download CSV")}
        </Button>
      }
    >
      <Typography.Paragraph type="secondary" style={{ fontSize: 13 }}>
        {t("Sales count when an order is delivered. Cost is what the delivered boxes cost from their batch.")}
      </Typography.Paragraph>
      <Table<Row_>
        size="middle"
        rowKey="key"
        pagination={false}
        dataSource={rows}
        scroll={{ x: 560 }}
        rowClassName={(r) => (r.kind === "total" || r.kind === "grand" ? "pnl-total" : "")}
        columns={[
          {
            title: t("Line"),
            render: (_, r) => (
              <span
                style={{
                  paddingInlineStart: r.kind === "less" ? 16 : 0,
                  fontWeight: r.kind ? (r.kind === "less" ? 400 : 600) : 400,
                }}
              >
                {r.kind === "less" ? `${t("Less")}: ` : ""}
                {r.label}
              </span>
            ),
          },
          {
            title: t("This period"),
            align: "end",
            className: "num",
            render: (_, r) => (
              <span
                style={{
                  fontWeight: r.kind && r.kind !== "less" ? 600 : 400,
                  color: r.kind === "grand" ? (r.now < 0 ? "#B3261E" : "#1F7A4D") : undefined,
                }}
              >
                {amount(r.now)}
              </span>
            ),
          },
          { title: t("Previous period"), align: "end", className: "num", render: (_, r) => amount(r.before) },
          {
            title: t("Change"),
            align: "end",
            render: (_, r) =>
              r.kind === "total" || r.kind === "grand" ? <Change now={r.now} before={r.before} /> : null,
          },
        ]}
      />
    </Card>
  );
}

// ------------------------------------------------------------------ balance sheet

export function BalanceSheet({ period, wallet }: { period: Period; wallet: ReactNode }) {
  const q = useOverview(period);
  if (q.error) return <Failed error={q.error} retry={() => q.refetch()} />;
  if (!q.data) return <Loading shape="statement" />;
  const b = q.data.balance;
  return (
    <Flex vertical gap={16}>
      <Flex justify="space-between" align="center" wrap gap={8}>
        <Typography.Text strong>{t("At the end of {date}", { date: day(b.at) })}</Typography.Text>
        {b.balanced ? (
          <Tag
            color="success"
            icon={<CheckCircleFilled aria-hidden />}
            style={{ whiteSpace: "normal", marginInlineEnd: 0 }}
          >
            {t("Balanced: what you own equals what you owe plus the owners' share")}
          </Tag>
        ) : (
          <Tag color="error">{t("Doesn't balance: tell support")}</Tag>
        )}
      </Flex>
      <Row gutter={[12, 12]}>
        <Col xs={24} lg={12}>
          <Lines title={t("What the business owns")} lines={b.assets} total={b.total_assets} />
        </Col>
        <Col xs={24} lg={12}>
          <Flex vertical gap={12}>
            <Lines title={t("What it owes")} lines={b.liabilities} total={b.total_liabilities} />
            <Card size="small" title={t("The owners' share")}>
              <Flex vertical gap={8}>
                <Flex justify="space-between">
                  <span>{t("Owner's money (put in, less taken out)")}</span>
                  <span className="num">{money(b.owner_money)}</span>
                </Flex>
                <Flex justify="space-between">
                  <span>{t("Profit to date")}</span>
                  <span className="num">{money(b.profit_to_date)}</span>
                </Flex>
                <Flex
                  justify="space-between"
                  style={{ borderTop: "1px solid #ECEAEB", paddingTop: 8, fontWeight: 600 }}
                >
                  <span>{t("Total")}</span>
                  <span className="num">{money(b.equity)}</span>
                </Flex>
              </Flex>
            </Card>
          </Flex>
        </Col>
      </Row>
      <Alert
        type="info"
        showIcon
        title={t("Reward points customers hold: {points} (worth {value} at checkout)", {
          points: q.data.points_outstanding.toLocaleString(),
          value: money(q.data.points_value),
        })}
        description={t("Points aren't in the books until they're spent; then they show as Reward points used.")}
      />
      {wallet}
    </Flex>
  );
}

// ------------------------------------------------------------------ cash

export function Cash({ period, byMethod }: { period: Period; byMethod: ReactNode }) {
  const can = useCan();
  const q = useOverview(period);
  const [picked, setPicked] = useState<number[]>([]);
  const [drawer, setDrawer] = useState<string | null>(null);
  const outstanding = useQuery({
    queryKey: ["cod-outstanding"],
    queryFn: () => unwrap(client.GET("/api/v1/admin/accounts/cod-outstanding")),
  });
  const transfers = useQuery({
    queryKey: ["transfers", period.from, period.to],
    queryFn: () => unwrap(client.GET("/api/v1/admin/accounts/transfers", { params: { query: period } })),
  });
  const queryClient = useQueryClient();
  const { message } = App.useApp();
  const remove = useMutation({
    mutationFn: (id: number) =>
      unwrap(
        client.DELETE("/api/v1/admin/accounts/transfers/{transfer_id}", { params: { path: { transfer_id: id } } }),
      ),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["transfers"] });
      void queryClient.invalidateQueries({ queryKey: ["cod-outstanding"] });
      void queryClient.invalidateQueries({ queryKey: ["accounts-overview"] });
      void message.success(t("Transfer removed."));
    },
    onError: (e) => void message.error(e.message),
  });
  if (q.error) return <Failed error={q.error} retry={() => q.refetch()} />;
  if (!q.data) return <Loading shape="report" />;
  const manage = can("accounts.manage");
  const selected = (outstanding.data ?? []).filter((c) => picked.includes(c.payment_id));
  const selectedTotal = selected.reduce((s, c) => s + n(c.amount), 0);
  return (
    <Flex vertical gap={16}>
      <Card
        size="small"
        title={t("Money in and out this period")}
        extra={
          manage && (
            <Flex gap={8} wrap>
              <Button onClick={() => setDrawer("gateway_payout")}>{t("Record gateway payout")}</Button>
              <Button onClick={() => setDrawer("owner_in")}>{t("Owner money in or out")}</Button>
            </Flex>
          )
        }
      >
        <Table
          size="small"
          rowKey="account"
          pagination={false}
          scroll={{ x: 560 }}
          dataSource={q.data.cash}
          columns={[
            { title: t("Where"), render: (_, c) => ACCOUNT[c.account] ?? c.account },
            { title: t("At the start"), align: "end", className: "num", render: (_, c) => money(c.opening) },
            { title: t("In"), align: "end", className: "num", render: (_, c) => money(c.money_in) },
            { title: t("Out"), align: "end", className: "num", render: (_, c) => money(c.money_out) },
            {
              title: t("At the end"),
              align: "end",
              className: "num",
              render: (_, c) => <strong>{money(c.closing)}</strong>,
            },
          ]}
        />
      </Card>
      <Card
        size="small"
        title={t("Cash couriers still hold")}
        extra={
          manage &&
          !!outstanding.data?.length && (
            <Button type="primary" disabled={!selected.length} onClick={() => setDrawer("cod_payout")}>
              {selected.length
                ? t("Record payout of {n}", { n: money(selectedTotal) })
                : t("Select deliveries to record a payout")}
            </Button>
          )
        }
      >
        {outstanding.error ? (
          <Failed error={outstanding.error} retry={() => outstanding.refetch()} />
        ) : (
          <Table<Collection>
            size="small"
            rowKey="payment_id"
            loading={outstanding.isPending}
            pagination={{ pageSize: 20, hideOnSinglePage: true }}
            dataSource={outstanding.data}
            rowSelection={
              manage ? { selectedRowKeys: picked, onChange: (keys) => setPicked(keys as number[]) } : undefined
            }
            locale={{
              emptyText: <Empty description={t("Couriers hold no cash: every collection has been paid over.")} />,
            }}
            scroll={{ x: 560 }}
            columns={[
              { title: t("Order"), dataIndex: "order_number" },
              { title: t("Collected"), render: (_, c) => day(c.collected_on) },
              { title: t("Courier"), render: (_, c) => c.carrier_code || "—" },
              { title: t("Amount"), align: "end", className: "num", render: (_, c) => money(c.amount) },
            ]}
          />
        )}
      </Card>
      <Card size="small" title={t("Transfers recorded this period")}>
        <Table<Transfer>
          size="small"
          rowKey="id"
          loading={transfers.isPending}
          pagination={false}
          dataSource={transfers.data}
          locale={{ emptyText: <Empty description={t("No transfers in this period.")} /> }}
          scroll={{ x: 640 }}
          columns={[
            { title: t("Date"), render: (_, x) => day(x.occurred_on) },
            { title: t("What"), render: (_, x) => TRANSFER[x.kind] ?? x.kind },
            { title: t("Reference"), render: (_, x) => x.reference || "—" },
            { title: t("Fee kept"), align: "end", className: "num", render: (_, x) => (n(x.fee) ? money(x.fee) : "—") },
            { title: t("Amount"), align: "end", className: "num", render: (_, x) => money(x.amount) },
            ...(manage
              ? [
                  {
                    title: <span className="sr-only">{t("Actions")}</span>,
                    width: 56,
                    render: (_: unknown, x: Transfer) => (
                      <Popconfirm
                        title={t("Remove this transfer?")}
                        description={t("The books will no longer show it. Courier collections become unpaid again.")}
                        okText={t("Remove")}
                        okButtonProps={{ danger: true }}
                        onConfirm={() => remove.mutate(x.id)}
                      >
                        <Button
                          type="text"
                          danger
                          icon={<DeleteOutlined aria-hidden />}
                          aria-label={t("Remove transfer")}
                        />
                      </Popconfirm>
                    ),
                  },
                ]
              : []),
          ]}
        />
      </Card>
      {byMethod}
      {drawer && (
        <TransferDrawer
          kind={drawer}
          collections={drawer === "cod_payout" ? selected : []}
          onClose={(saved) => {
            setDrawer(null);
            if (saved) setPicked([]);
          }}
        />
      )}
    </Flex>
  );
}

function TransferDrawer({
  kind,
  collections,
  onClose,
}: {
  kind: string;
  collections: Collection[];
  onClose: (saved: boolean) => void;
}) {
  const { closed } = useLock();
  const [form] = Form.useForm();
  const queryClient = useQueryClient();
  const { message } = App.useApp();
  const collected = collections.reduce((s, c) => s + n(c.amount), 0);
  const amount = Form.useWatch("amount", form) as number | undefined;
  const chosenKind = (Form.useWatch("kind", form) as string | undefined) ?? kind;
  const save = useMutation({
    mutationFn: (v: Record<string, unknown>) =>
      unwrap(
        client.POST("/api/v1/admin/accounts/transfers", {
          body: {
            kind: chosenKind as Schemas["TransferInputRequest"]["kind"],
            occurred_on: (v.occurred_on as Dayjs).format("YYYY-MM-DD"),
            amount: String(v.amount),
            fee: v.fee === undefined || v.fee === null ? "0" : String(v.fee),
            carrier_code: (v.carrier_code as string) ?? "",
            reference: (v.reference as string) ?? "",
            note: (v.note as string) ?? "",
            payment_ids: collections.map((c) => c.payment_id),
          },
        }),
      ),
    onSuccess: () => {
      for (const key of ["transfers", "cod-outstanding", "accounts-overview"])
        void queryClient.invalidateQueries({ queryKey: [key] });
      void message.success(t("Transfer recorded."));
      onClose(true);
    },
    onError: (e) => form.setFields(Object.entries(e.fields).map(([name, text]) => ({ name, errors: [text] }))),
  });
  const title =
    kind === "cod_payout"
      ? TRANSFER.cod_payout
      : kind === "gateway_payout"
        ? TRANSFER.gateway_payout
        : t("Owner money");
  return (
    <Drawer
      open
      title={title}
      onClose={() => onClose(false)}
      footer={
        <Flex justify="end">
          <Button type="primary" loading={save.isPending} onClick={() => form.submit()}>
            {t("Record")}
          </Button>
        </Flex>
      }
    >
      {save.error && !Object.keys(save.error.fields).length && (
        <Alert type="error" showIcon title={save.error.message} style={{ marginBottom: 12 }} role="alert" />
      )}
      {kind === "cod_payout" && (
        <Alert
          type="info"
          showIcon
          style={{ marginBottom: 16 }}
          title={t("{n} deliveries collected {total}", { n: collections.length, total: money(collected) })}
          description={
            amount !== undefined && amount !== null && collected - amount > 0
              ? t("The courier kept {fee}: it's booked as a courier cost.", { fee: money(collected - amount) })
              : t("Enter what actually reached your bank.")
          }
        />
      )}
      <Form
        form={form}
        layout="vertical"
        initialValues={{ kind, occurred_on: dayjs(), amount: kind === "cod_payout" ? collected : undefined }}
        onFinish={(v) => save.mutate(v)}
      >
        {(kind === "owner_in" || kind === "owner_out") && (
          <Form.Item name="kind" label={t("Direction")}>
            <Radio.Group
              optionType="button"
              options={[
                { value: "owner_in", label: TRANSFER.owner_in },
                { value: "owner_out", label: TRANSFER.owner_out },
              ]}
            />
          </Form.Item>
        )}
        <Form.Item name="occurred_on" label={t("Date it reached (or left) the bank")} rules={[{ required: true }]}>
          <DatePicker format="D MMM YYYY" disabledDate={closed} style={{ width: "100%" }} />
        </Form.Item>
        <Form.Item
          name="amount"
          label={t("Amount (QAR)")}
          rules={[{ required: true, message: t("Enter the amount.") }]}
          extra={kind === "gateway_payout" ? t("What the gateway paid into the bank, after its fee.") : undefined}
        >
          <InputNumber min={0.001} step={1} precision={3} style={{ width: "100%" }} className="num" />
        </Form.Item>
        {kind === "gateway_payout" && (
          <Form.Item name="fee" label={t("Gateway fee kept (QAR)")}>
            <InputNumber min={0} step={1} precision={3} style={{ width: "100%" }} className="num" />
          </Form.Item>
        )}
        {kind === "cod_payout" && (
          <Form.Item name="carrier_code" label={t("Courier")}>
            <Input maxLength={30} placeholder="Aramex" />
          </Form.Item>
        )}
        <Form.Item name="reference" label={t("Reference")} extra={t("e.g. the bank transfer or remittance number")}>
          <Input maxLength={120} />
        </Form.Item>
        <Form.Item name="note" label={t("Note")}>
          <Input maxLength={255} />
        </Form.Item>
      </Form>
    </Drawer>
  );
}

// ------------------------------------------------------------------ expenses

export function Expenses({ period }: { period: Period }) {
  const can = useCan();
  const [category, setCategory] = useState<string | undefined>();
  const [editing, setEditing] = useState<Expense | "new" | null>(null);
  const q = useQuery({
    queryKey: ["expenses", period.from, period.to],
    queryFn: () => unwrap(client.GET("/api/v1/admin/accounts/expenses", { params: { query: period } })),
    placeholderData: keepPreviousData,
  });
  const queryClient = useQueryClient();
  const { message } = App.useApp();
  const remove = useMutation({
    mutationFn: (id: number) =>
      unwrap(client.DELETE("/api/v1/admin/accounts/expenses/{expense_id}", { params: { path: { expense_id: id } } })),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["expenses"] });
      void queryClient.invalidateQueries({ queryKey: ["accounts-overview"] });
      void message.success(t("Expense deleted."));
    },
    onError: (e) => void message.error(e.message),
  });
  if (q.error) return <Failed error={q.error} retry={() => q.refetch()} />;
  const rows = (q.data ?? []).filter((x) => !category || x.category === category);
  const byCategory = new Map<string, number>();
  for (const x of q.data ?? []) byCategory.set(x.category, (byCategory.get(x.category) ?? 0) + n(x.amount));
  const total = [...byCategory.values()].reduce((sum, v) => sum + v, 0);
  const manage = can("accounts.manage");
  return (
    <Flex vertical gap={16}>
      <Flex justify="space-between" align="center" wrap gap={12}>
        <div>
          <Typography.Text type="secondary">{t("Expenses paid this period")}</Typography.Text>
          <div className="fig" style={{ fontSize: 24, fontWeight: 600 }}>
            <BigMoney amount={total} />
          </div>
        </div>
        {manage && (
          <Button type="primary" icon={<PlusOutlined aria-hidden />} onClick={() => setEditing("new")}>
            {t("Add expense")}
          </Button>
        )}
      </Flex>
      {byCategory.size > 0 && (
        <fieldset style={{ border: 0, padding: 0, margin: 0, display: "flex", flexWrap: "wrap", gap: 8 }}>
          <legend className="sr-only">{t("Filter by category")}</legend>
          <Tag.CheckableTag checked={!category} onChange={() => setCategory(undefined)}>
            {t("All")}
          </Tag.CheckableTag>
          {[...byCategory.entries()]
            .sort((a, b) => b[1] - a[1])
            .map(([c, v]) => (
              <Tag.CheckableTag
                key={c}
                checked={category === c}
                onChange={() => setCategory(category === c ? undefined : c)}
              >
                {CATEGORY[c] ?? c} · <span className="num">{money(v)}</span>
              </Tag.CheckableTag>
            ))}
        </fieldset>
      )}
      <Table<Expense>
        size="middle"
        rowKey="id"
        loading={q.isPending}
        dataSource={rows}
        pagination={{ pageSize: 25, hideOnSinglePage: true }}
        scroll={{ x: 720 }}
        locale={{
          emptyText: (
            <Empty
              description={t(
                "No expenses in this period. Add rent, salaries, ads and other running costs so profit is complete.",
              )}
            />
          ),
        }}
        columns={[
          { title: t("Date"), width: 120, render: (_, x) => day(x.spent_on) },
          { title: t("Category"), render: (_, x) => <Tag>{CATEGORY[x.category] ?? x.category}</Tag> },
          {
            title: t("What for"),
            render: (_, x) => (
              <>
                {x.description}
                {x.vendor && <Typography.Text type="secondary"> · {x.vendor}</Typography.Text>}
                {x.campaign && <Tag style={{ marginInlineStart: 8 }}>{x.campaign}</Tag>}
                {x.receipt_url && (
                  <>
                    {" "}
                    <Typography.Link href={x.receipt_url} target="_blank" rel="noopener">
                      {t("Receipt")}
                    </Typography.Link>
                  </>
                )}
              </>
            ),
          },
          { title: t("Paid from"), render: (_, x) => (x.paid_from === "cash" ? t("Cash on hand") : t("Bank")) },
          { title: t("Amount"), align: "end", className: "num", render: (_, x) => money(x.amount) },
          ...(manage
            ? [
                {
                  title: <span className="sr-only">{t("Actions")}</span>,
                  width: 96,
                  render: (_: unknown, x: Expense) => (
                    <Flex gap={4}>
                      <Button
                        type="text"
                        icon={<EditOutlined aria-hidden />}
                        aria-label={t("Edit expense")}
                        onClick={() => setEditing(x)}
                      />
                      <Popconfirm
                        title={t("Delete this expense?")}
                        okText={t("Delete")}
                        okButtonProps={{ danger: true }}
                        onConfirm={() => remove.mutate(x.id)}
                      >
                        <Button
                          type="text"
                          danger
                          icon={<DeleteOutlined aria-hidden />}
                          aria-label={t("Delete expense")}
                        />
                      </Popconfirm>
                    </Flex>
                  ),
                },
              ]
            : []),
        ]}
      />
      {editing && <ExpenseDrawer expense={editing === "new" ? null : editing} onClose={() => setEditing(null)} />}
    </Flex>
  );
}

function ExpenseDrawer({ expense, onClose }: { expense: Expense | null; onClose: () => void }) {
  const { closed } = useLock();
  const [form] = Form.useForm();
  const queryClient = useQueryClient();
  const { message } = App.useApp();
  const receipt = Form.useWatch("receipt_url", form) as string | undefined;
  const save = useMutation({
    mutationFn: (v: Record<string, unknown>) => {
      const body = {
        spent_on: (v.spent_on as Dayjs).format("YYYY-MM-DD"),
        category: v.category as Schemas["ExpenseRequest"]["category"],
        description: v.description as string,
        vendor: (v.vendor as string) ?? "",
        amount: String(v.amount),
        paid_from: v.paid_from as Schemas["ExpenseRequest"]["paid_from"],
        receipt_url: (v.receipt_url as string) ?? "",
        campaign: (v.campaign as string) ?? "",
      };
      return expense
        ? unwrap(
            client.PUT("/api/v1/admin/accounts/expenses/{expense_id}", {
              params: { path: { expense_id: expense.id } },
              body,
            }),
          )
        : unwrap(client.POST("/api/v1/admin/accounts/expenses", { body }));
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["expenses"] });
      void queryClient.invalidateQueries({ queryKey: ["accounts-overview"] });
      void message.success(t("Expense saved."));
      onClose();
    },
    onError: (e) => form.setFields(Object.entries(e.fields).map(([name, text]) => ({ name, errors: [text] }))),
  });
  return (
    <Drawer
      open
      title={expense ? t("Edit expense") : t("Add expense")}
      onClose={onClose}
      footer={
        <Flex justify="end">
          <Button type="primary" loading={save.isPending} onClick={() => form.submit()}>
            {t("Save")}
          </Button>
        </Flex>
      }
    >
      {save.error && !Object.keys(save.error.fields).length && (
        <Alert type="error" showIcon title={save.error.message} style={{ marginBottom: 12 }} role="alert" />
      )}
      <Form
        form={form}
        layout="vertical"
        initialValues={
          expense
            ? { ...expense, spent_on: dayjs(expense.spent_on), amount: n(expense.amount) }
            : { spent_on: dayjs(), paid_from: "bank", category: "other" }
        }
        onFinish={(v) => save.mutate(v)}
      >
        <Form.Item name="spent_on" label={t("Date")} rules={[{ required: true }]}>
          <DatePicker format="D MMM YYYY" disabledDate={closed} style={{ width: "100%" }} />
        </Form.Item>
        <Form.Item name="category" label={t("Category")} rules={[{ required: true }]}>
          <Select options={Object.entries(CATEGORY).map(([value, label]) => ({ value, label }))} />
        </Form.Item>
        <CampaignField />
        <Form.Item
          name="description"
          label={t("What for")}
          rules={[{ required: true, message: t("Say what it was for.") }]}
        >
          <Input maxLength={200} placeholder={t("e.g. November rent")} />
        </Form.Item>
        <Form.Item name="vendor" label={t("Paid to (optional)")}>
          <Input maxLength={120} />
        </Form.Item>
        <Form.Item
          name="amount"
          label={t("Amount (QAR)")}
          rules={[{ required: true, message: t("Enter the amount.") }]}
        >
          <InputNumber min={0.001} step={1} precision={3} style={{ width: "100%" }} className="num" />
        </Form.Item>
        <Form.Item name="paid_from" label={t("Paid from")}>
          <Radio.Group
            optionType="button"
            options={[
              { value: "bank", label: t("Bank") },
              { value: "cash", label: t("Cash on hand") },
            ]}
          />
        </Form.Item>
        <Form.Item name="receipt_url" label={t("Receipt (optional)")} extra={t("A photo of the invoice or receipt.")}>
          <Input dir="ltr" placeholder="https://" />
        </Form.Item>
        <Flex gap={8} align="center" style={{ marginTop: -12, marginBottom: 12 }}>
          <ImageUpload label={t("Upload a photo")} onUploaded={(url) => form.setFieldValue("receipt_url", url)} />
          {receipt && (
            <Typography.Link href={receipt} target="_blank" rel="noopener">
              {t("View")}
            </Typography.Link>
          )}
        </Flex>
      </Form>
    </Drawer>
  );
}
