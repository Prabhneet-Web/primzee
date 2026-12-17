import {
  AlertOutlined,
  ArrowDownOutlined,
  ArrowRightOutlined,
  ArrowUpOutlined,
  CarOutlined,
  CheckCircleFilled,
  CheckSquareOutlined,
  ExclamationCircleFilled,
  WarningFilled,
  ClockCircleOutlined,
  ExperimentOutlined,
  InboxOutlined,
  MailOutlined,
  ShoppingCartOutlined,
  InfoCircleOutlined,
  MessageOutlined,
  RollbackOutlined,
  SendOutlined,
  StarOutlined,
  UndoOutlined,
} from "@ant-design/icons";
import { useQuery } from "@tanstack/react-query";
import { Button, Card, Col, Empty, Flex, Row, Segmented, Switch, Table, Tooltip, Typography } from "antd";
import dayjs from "dayjs";
import { useState, type ReactNode } from "react";
import { Link, useSearchParams } from "react-router";
import {
  Area,
  CartesianGrid,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip as ChartTip,
  XAxis,
  YAxis,
} from "recharts";

import { client, unwrap, type Schemas } from "../api";
import { Bars, lineCursor, Spark, Tip } from "../charts";
import { useCan, useMe } from "../auth";
import { BigMoney, itemLabel, money, PAYMENT_METHOD, StatusTag } from "../format";
import { lang, locale, t } from "../i18n";
import { Loading } from "../loading";
import { ErrorState } from "../states";

type Board = Schemas["Dashboard"];
type Todo = Schemas["Todo"];

// dataviz: validated on white (≥3:1 for marks). This period is plum-violet; the period before is a dashed grey.
const NOW = "#9B3F86";
const BEFORE = "#8A8690";
const GRID = "#EFECEC";
const SUCCESS = "#2E6B3F";
const ERROR = "#B3261E";
const WARN = "#9A5B00";

const PERIODS = [
  { label: t("Today"), value: "1" },
  { label: t("7 days"), value: "7" },
  { label: t("30 days"), value: "30" },
  { label: t("90 days"), value: "90" },
];
const PERIOD_BEFORE: Record<string, string> = {
  "1": t("Yesterday at this time"),
  "7": t("The 7 days before"),
  "30": t("The 30 days before"),
  "90": t("The 90 days before"),
};

const doha = { timeZone: "Asia/Qatar" } as const;
const dayFmt = new Intl.DateTimeFormat(locale, { ...doha, day: "numeric", month: "short" });
const todayFmt = new Intl.DateTimeFormat(locale, { ...doha, weekday: "long", day: "numeric", month: "long" });
const compact = new Intl.NumberFormat(locale, { notation: "compact", maximumFractionDigits: 1 });
const whole = new Intl.NumberFormat(locale);
const ago = new Intl.RelativeTimeFormat(locale, { numeric: "auto" });

/** "5 minutes ago", "yesterday": quicker to read than a timestamp on a busy morning. */
function since(iso: string) {
  const minutes = Math.round((new Date(iso).getTime() - Date.now()) / 60_000);
  if (minutes > -60) return ago.format(minutes, "minute");
  if (minutes > -60 * 24) return ago.format(Math.round(minutes / 60), "hour");
  return ago.format(Math.round(minutes / 60 / 24), "day");
}

function greeting(now: Date) {
  const hour = Number(new Intl.DateTimeFormat("en-GB", { ...doha, hour: "numeric", hourCycle: "h23" }).format(now));
  return hour < 12 ? t("Good morning") : hour < 17 ? t("Good afternoon") : t("Good evening");
}

/** The jobs staff do every day, in the order the work flows. */
const JOBS: {
  key: keyof Todo;
  title: string;
  help: string;
  href: string;
  permission: string;
  icon: ReactNode;
  group: string;
}[] = [
  {
    key: "follow_ups",
    title: t("Your follow-ups due"),
    help: t("Things you said you'd do by today, on orders, customers or purchase orders."),
    href: "/follow-ups?state=due",
    permission: "dashboard.view",
    icon: <CheckSquareOutlined aria-hidden />,
    group: t("Orders"),
  },
  {
    key: "to_pack",
    title: t("Orders to pack"),
    help: t("Paid and cash orders waiting to be packed."),
    href: "/orders?status=processing",
    permission: "orders.view",
    icon: <InboxOutlined aria-hidden />,
    group: t("Orders"),
  },
  {
    key: "to_ship",
    title: t("Packed, waiting for the courier"),
    help: t("Hand these to the courier or driver, then mark them shipped."),
    href: "/orders?status=packed",
    permission: "orders.view",
    icon: <SendOutlined aria-hidden />,
    group: t("Orders"),
  },
  {
    key: "out_for_delivery",
    title: t("Out for delivery"),
    help: t("On the way to the customer. Mark them delivered when they arrive."),
    href: "/orders?status=shipped",
    permission: "orders.view",
    icon: <CarOutlined aria-hidden />,
    group: t("Orders"),
  },
  {
    key: "pending_payment",
    title: t("Waiting for payment"),
    help: t("The customer started paying by card but hasn't finished. Unpaid orders cancel themselves."),
    href: "/orders?status=pending_payment",
    permission: "orders.view",
    icon: <ClockCircleOutlined aria-hidden />,
    group: t("Orders"),
  },
  {
    key: "returns",
    title: t("Return requests"),
    help: t("Customers asking to send boxes back. Approve or decline them."),
    href: "/returns",
    permission: "returns.view",
    icon: <RollbackOutlined aria-hidden />,
    group: t("Customers"),
  },
  {
    key: "due_today",
    title: t("Due today or late"),
    help: t("Orders promised to arrive today or earlier that aren't packed yet. Send these first."),
    href: "/orders?status=processing&due=1",
    permission: "orders.view",
    icon: <ClockCircleOutlined aria-hidden />,
    group: t("Orders"),
  },
  {
    key: "to_collect",
    title: t("Returns to collect"),
    help: t("Approved returns whose boxes haven't arrived yet. Set the collection day so the customer knows."),
    href: "/returns?status=approved",
    permission: "returns.view",
    icon: <RollbackOutlined aria-hidden />,
    group: t("Customers"),
  },
  {
    key: "refunds",
    title: t("Refunds to send"),
    help: t("Money we owe customers that hasn't been sent yet."),
    href: "/refunds",
    permission: "orders.refund",
    icon: <UndoOutlined aria-hidden />,
    group: t("Customers"),
  },
  {
    key: "reviews",
    title: t("Reviews to check"),
    help: t("New reviews show on the website only after you approve them."),
    href: "/reviews",
    permission: "reviews.moderate",
    icon: <StarOutlined aria-hidden />,
    group: t("Customers"),
  },
  {
    key: "messages",
    title: t("Messages to answer"),
    help: t("What customers sent from the contact page that nobody has opened yet."),
    href: "/messages",
    permission: "messages.handle",
    icon: <MailOutlined aria-hidden />,
    group: t("Customers"),
  },
  {
    key: "questions",
    title: t("Questions to answer"),
    help: t("Questions customers asked on product pages."),
    href: "/reviews/questions",
    permission: "reviews.moderate",
    icon: <MessageOutlined aria-hidden />,
    group: t("Customers"),
  },
  {
    key: "low_stock",
    title: t("Running low on stock"),
    help: t("Items at or below the level where you should reorder."),
    href: "/inventory?low=1",
    permission: "inventory.view",
    icon: <AlertOutlined aria-hidden />,
    group: t("Stock"),
  },
  {
    key: "expiring_lots",
    title: t("Stock expiring soon"),
    help: t("Batches that expire within 30 days of the selling limit. Sell them first or remove them."),
    href: "/inventory?tab=lots",
    permission: "inventory.view",
    icon: <ExperimentOutlined aria-hidden />,
    group: t("Stock"),
  },
  {
    key: "late_deliveries",
    title: t("Supplier deliveries late"),
    help: t("Purchase orders sent to suppliers and past their expected date. Chase the supplier, or close them."),
    href: "/purchase-orders?status=late",
    permission: "inventory.view",
    icon: <ShoppingCartOutlined aria-hidden />,
    group: t("Stock"),
  },
];

/** A short explanation behind an (i), for words a new manager may not know. Click, tap or focus shows it. */
function Help({ text }: { text: string }) {
  return (
    <Tooltip title={text} trigger={["hover", "focus", "click"]}>
      <Button
        type="text"
        size="small"
        icon={<InfoCircleOutlined aria-hidden />}
        aria-label={text}
        style={{ color: "#625D63" }} // the theme's small size: 28px with a mouse, 36px on touch screens
      />
    </Tooltip>
  );
}

function CardTitle({ title, help }: { title: string; help: string }) {
  return (
    <Flex vertical gap={0} style={{ paddingBlock: 12 }}>
      <Typography.Title level={2} style={{ fontSize: 16, margin: 0 }}>
        {title}
      </Typography.Title>
      <Typography.Text type="secondary" style={{ fontSize: 13, fontWeight: 400, whiteSpace: "normal" }}>
        {help}
      </Typography.Text>
    </Flex>
  );
}

/** Up or down against the period before, in words and an arrow as well as colour. */
function Change({ now, before, higherIsBetter = true }: { now: number; before: number; higherIsBetter?: boolean }) {
  let body: ReactNode;
  if (before === 0)
    body =
      now === 0 ? (
        <span>{t("No change")}</span>
      ) : (
        <span style={{ color: higherIsBetter ? SUCCESS : ERROR, fontWeight: 600 }}>
          <ArrowUpOutlined aria-hidden /> {t("Up from zero")}
        </span>
      );
  else {
    const pct = Math.round(((now - before) / before) * 100);
    if (pct === 0) body = <span>{t("No change")}</span>;
    else {
      const up = pct > 0;
      body = (
        <span style={{ color: up === higherIsBetter ? SUCCESS : ERROR, fontWeight: 600 }}>
          {up ? <ArrowUpOutlined aria-hidden /> : <ArrowDownOutlined aria-hidden />}{" "}
          <span className="num">{`${up ? "+" : "−"}${whole.format(Math.abs(pct))}%`}</span>
        </span>
      );
    }
  }
  return (
    <Typography.Text type="secondary" style={{ display: "block", fontSize: 14 }}>
      {body}
    </Typography.Text>
  );
}

/** Figure, change and trend on top; what it is compared with in a footer, so nothing runs together. */
function Tile(props: {
  label: string;
  help: string;
  value: ReactNode;
  was: string;
  before: string;
  change: ReactNode;
  facts?: { label: string; value: string }[];
  foot?: ReactNode;
  spark?: ReactNode;
}) {
  return (
    <Card className="kpi" style={{ height: "100%" }}>
      <div>
        <Flex align="center" gap={2}>
          <Typography.Text type="secondary" style={{ fontWeight: 600 }}>
            {props.label}
          </Typography.Text>
          <Help text={props.help} />
        </Flex>
        <div className="kpi-value">{props.value}</div>
        {props.change}
        {props.spark}
      </div>
      <dl className="kpi-facts">
        <div>
          <dt>{props.was}</dt>
          <dd className="num">{props.before}</dd>
        </div>
        {props.facts?.map((f) => (
          <div key={f.label}>
            <dt>{f.label}</dt>
            <dd className="num">{f.value}</dd>
          </div>
        ))}
      </dl>
      {props.foot && <div style={{ marginTop: 8, fontSize: 13 }}>{props.foot}</div>}
    </Card>
  );
}

function SalesChart({ board, days }: { board: Board; days: string }) {
  const [metric, setMetric] = useState<"revenue" | "orders">(board.finance ? "revenue" : "orders");
  const [asTable, setAsTable] = useState(false);
  const field = board.finance ? metric : "orders";
  // Hours arrive as "14:00" (Doha); days as ISO dates.
  const label = (at: string) => (days === "1" ? at : dayFmt.format(new Date(at)));
  const rows = board.series.map((p) => ({
    at: p.at,
    label: label(p.at),
    now: Number(field === "revenue" ? p.revenue : p.orders),
    before: Number(field === "revenue" ? p.previous_revenue : p.previous_orders),
  }));
  const show = (v: number) => (field === "revenue" ? money(v) : whole.format(v));
  const title = field === "revenue" ? t("Sales over time") : t("Orders over time");
  return (
    <Card
      style={{ height: "100%" }}
      title={
        <CardTitle
          title={title}
          help={
            days === "1"
              ? t("Each hour today, next to the same hour yesterday.")
              : t("Each day, next to the same day in the period before.")
          }
        />
      }
      extra={
        <Flex align="center" gap={12} wrap>
          {board.finance && (
            <Segmented
              size="small"
              aria-label={t("Show")}
              value={metric}
              onChange={(v) => setMetric(v as "revenue" | "orders")}
              options={[
                { label: t("Sales"), value: "revenue" },
                { label: t("Orders"), value: "orders" },
              ]}
            />
          )}
          <Flex align="center" gap={6}>
            <Switch id="as-table" size="small" checked={asTable} onChange={setAsTable} />
            <label htmlFor="as-table" style={{ fontSize: 13 }}>
              {t("Table")}
            </label>
          </Flex>
        </Flex>
      }
    >
      {asTable ? (
        <Table
          size="small"
          rowKey="at"
          pagination={false}
          scroll={{ y: 300 }}
          dataSource={rows}
          columns={[
            { title: days === "1" ? t("Hour") : t("Day"), dataIndex: "label" },
            { title: t("This period"), dataIndex: "now", align: "end", className: "num", render: show },
            { title: t("Period before"), dataIndex: "before", align: "end", className: "num", render: show },
          ]}
        />
      ) : (
        <figure
          style={{ margin: 0 }}
          aria-label={t("{title}: this period against the period before", { title })}
          dir="ltr"
        >
          <Flex gap={16} style={{ marginBottom: 8, fontSize: 13 }} dir={lang === "ar" ? "rtl" : "ltr"}>
            <Flex align="center" gap={6}>
              <span style={{ width: 16, height: 3, background: NOW, borderRadius: 2 }} />
              {t("This period")}
            </Flex>
            <Flex align="center" gap={6}>
              <span style={{ width: 16, borderTop: `2px dashed ${BEFORE}` }} />
              {t("Period before")}
            </Flex>
          </Flex>
          <ResponsiveContainer width="100%" height={300}>
            <ComposedChart data={rows} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
              <defs>
                <linearGradient id="now-fill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={NOW} stopOpacity={0.18} />
                  <stop offset="100%" stopColor={NOW} stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid stroke={GRID} vertical={false} />
              <XAxis
                dataKey="label"
                tick={{ fontSize: 12, fill: "#625D63" }}
                tickLine={false}
                axisLine={{ stroke: GRID }}
                minTickGap={20}
              />
              <YAxis
                tick={{ fontSize: 12, fill: "#625D63" }}
                tickLine={false}
                axisLine={false}
                width={48}
                allowDecimals={field === "revenue"}
                tickFormatter={(v: number) => compact.format(v)}
              />
              <ChartTip
                content={
                  <Tip
                    series={[
                      { key: "now", name: t("This period"), color: NOW, kind: "line", format: show },
                      { key: "before", name: t("Period before"), color: BEFORE, kind: "line", format: show },
                    ]}
                  />
                }
                cursor={lineCursor}
              />
              <Line
                type="monotone"
                dataKey="before"
                name="before"
                stroke={BEFORE}
                strokeWidth={1.5}
                strokeDasharray="5 4"
                dot={false}
                isAnimationActive={false}
              />
              <Area
                type="monotone"
                dataKey="now"
                name="now"
                stroke={NOW}
                strokeWidth={2}
                fill="url(#now-fill)"
                dot={false}
                activeDot={{ r: 5, stroke: "#fff", strokeWidth: 2 }}
                isAnimationActive={false}
              />
            </ComposedChart>
          </ResponsiveContainer>
        </figure>
      )}
    </Card>
  );
}

function JobCard({ job, count }: { job: (typeof JOBS)[number]; count: number }) {
  return (
    <Card style={{ height: "100%" }} styles={{ body: { padding: 20, height: "100%" } }}>
      <Flex vertical gap={8} style={{ height: "100%" }}>
        <Flex align="center" justify="space-between">
          <span className="job-icon" aria-hidden>
            {job.icon}
          </span>
          {count === 0 ? (
            <Typography.Text style={{ color: SUCCESS }}>
              <CheckCircleFilled aria-hidden /> {t("All done")}
            </Typography.Text>
          ) : (
            <span className="num" style={{ fontSize: 28, fontWeight: 700, lineHeight: 1 }}>
              {whole.format(count)}
            </span>
          )}
        </Flex>
        <Typography.Title level={3} style={{ fontSize: 16, margin: 0 }}>
          {job.title}
        </Typography.Title>
        <Typography.Text type="secondary" style={{ fontSize: 13, flex: 1 }}>
          {job.help}
        </Typography.Text>
        {count > 0 && (
          <Link to={job.href} aria-label={`${job.title}: ${t("open the list")}`}>
            {t("Open the list")} <ArrowRightOutlined aria-hidden className="flip" />
          </Link>
        )}
      </Flex>
    </Card>
  );
}

function Jobs({ todo, jobs }: { todo: Todo; jobs: typeof JOBS }) {
  const groups = [...new Set(jobs.map((j) => j.group))];
  return (
    <Flex vertical gap={24}>
      {groups.map((g) => (
        <section key={g} aria-label={g}>
          <Typography.Title level={2} style={{ fontSize: 16, marginTop: 0 }}>
            {g}
          </Typography.Title>
          <Row gutter={[16, 16]}>
            {jobs
              .filter((j) => j.group === g)
              .map((j) => (
                <Col key={j.key} xs={24} sm={12} xl={6}>
                  <JobCard job={j} count={todo[j.key]} />
                </Col>
              ))}
          </Row>
        </section>
      ))}
    </Flex>
  );
}

/** The jobs with work waiting, biggest first: what a manager glances at next to the sales chart. */
function Waiting({ todo, jobs, onAll }: { todo: Todo; jobs: typeof JOBS; onAll: () => void }) {
  const waiting = jobs.filter((j) => todo[j.key] > 0).sort((a, b) => todo[b.key] - todo[a.key]);
  return (
    <Card
      style={{ height: "100%" }}
      title={<CardTitle title={t("Needs attention")} help={t("Work waiting for someone in the team.")} />}
    >
      {waiting.length === 0 ? (
        <Empty
          image={<CheckCircleFilled style={{ fontSize: 40, color: SUCCESS }} aria-hidden />}
          description={t("Nothing waiting. Well done.")}
        />
      ) : (
        <Flex vertical>
          {waiting.slice(0, 6).map((j) => (
            <Link key={j.key} to={j.href} className="waiting-row">
              <span aria-hidden className="job-icon small">
                {j.icon}
              </span>
              <span style={{ flex: 1 }}>{j.title}</span>
              <strong className="num">{whole.format(todo[j.key])}</strong>
            </Link>
          ))}
          <Button type="link" onClick={onAll} style={{ paddingInline: 0, alignSelf: "flex-start", marginTop: 8 }}>
            {t("See all jobs")}
          </Button>
        </Flex>
      )}
    </Card>
  );
}

type Alert = Schemas["Alert"];

/** The specific problems to act on now, most urgent first, each with the button that fixes it. Hidden when clear. */
function ActOnThese() {
  const alerts = useQuery({
    queryKey: ["alerts"],
    queryFn: () => unwrap(client.GET("/api/v1/admin/alerts")),
    staleTime: 60_000,
  });
  if (!alerts.data?.length) return null;
  const icon = (a: Alert) =>
    a.level === "critical" ? (
      <ExclamationCircleFilled style={{ color: ERROR, fontSize: 20 }} aria-label={t("Urgent")} />
    ) : (
      <WarningFilled style={{ color: WARN, fontSize: 20 }} aria-label={t("Soon")} />
    );
  return (
    <Card
      title={
        <CardTitle
          title={t("Act on these")}
          help={t("Problems that cost money or customers if left: each one with the step that fixes it.")}
        />
      }
    >
      <Flex vertical>
        {alerts.data.map((a) => (
          <Flex key={`${a.code}-${a.href}`} className="alert-row" gap={12} align="center" wrap>
            {icon(a)}
            <Flex vertical style={{ flex: "1 1 260px", minWidth: 0 }}>
              <strong>{a.title}</strong>
              <Typography.Text type="secondary" style={{ fontSize: 13 }}>
                {a.detail}
                {a.amount !== null && Number(a.amount) > 0 && (
                  <>
                    {" "}
                    · <span className="num">{money(a.amount)}</span>
                  </>
                )}
              </Typography.Text>
            </Flex>
            <Link to={a.href} className="alert-action">
              {a.action}
              <ArrowRightOutlined aria-hidden className="flip" />
            </Link>
          </Flex>
        ))}
      </Flex>
    </Card>
  );
}

/** Launch settings still blank, owners only: each one switches a safeguard off on opening day. Gone once filled. */
function ReadyToOpen({ rows }: { rows: Schemas["NotReady"][] }) {
  return (
    <Card
      title={
        <CardTitle
          title={t("Ready to open?")}
          help={t("Fill these before the shop opens: while blank, the safeguards that need them are off.")}
        />
      }
    >
      <Flex vertical>
        {rows.map((r) => (
          <Flex key={r.key} className="alert-row" gap={12} align="center" wrap>
            <WarningFilled style={{ color: WARN, fontSize: 20 }} aria-label={t("Soon")} />
            <strong style={{ flex: "1 1 260px", minWidth: 0 }}>{r.label}</strong>
            <Link to={r.link} className="alert-action">
              {t("Fill in")}
              <ArrowRightOutlined aria-hidden className="flip" />
            </Link>
          </Flex>
        ))}
      </Flex>
    </Card>
  );
}

function Overview({
  board,
  days,
  jobs,
  onJobs,
}: {
  board: Board;
  days: string;
  jobs: typeof JOBS;
  onJobs: () => void;
}) {
  const can = useCan();
  const { current: c, previous: p } = board;
  const was = PERIOD_BEFORE[days];
  const share = (n: number, all: number) => (all ? Math.round((n / all) * 100) : 0);
  const paidOrders = board.payments.reduce((s, x) => s + x.orders, 0);
  const sentOrders = board.delivery.reduce((s, x) => s + x.orders, 0);
  const tiles = [
    board.finance && {
      key: "revenue",
      label: t("Sales"),
      help: t(
        "Money from orders placed in this period, after discounts and refunds, including delivery. Cancelled and unpaid orders are left out. Accounts counts a sale on the day it's delivered instead, so its sales leave out orders still on their way and include earlier orders delivered in these days.",
      ),
      value: <BigMoney amount={c.revenue} />,
      before: money(p.revenue),
      change: <Change now={Number(c.revenue)} before={Number(p.revenue)} />,
      facts: [
        Number(c.refunded) > 0 && { label: t("Refunds taken off"), value: money(c.refunded) },
        Number(c.on_the_way) > 0 && { label: t("Not delivered yet"), value: money(c.on_the_way) },
      ].filter((f) => !!f),
      foot: (
        <Link
          to={`/reports?tab=overview&from=${days === "1" ? dayjs().format("YYYY-MM-DD") : board.series[0].at}&to=${dayjs().format("YYYY-MM-DD")}`}
        >
          {t("Sales by delivery day, in Accounts")}
        </Link>
      ),
      spark: <Spark values={board.series.map((p) => Number(p.revenue ?? 0))} />,
    },
    {
      key: "orders",
      label: t("Orders"),
      help: t(
        "Orders placed and paid (or cash on delivery) in this period, including ones returned later. Cancelled and unpaid orders are left out.",
      ),
      value: whole.format(c.orders),
      before: whole.format(p.orders),
      change: <Change now={c.orders} before={p.orders} />,
      spark: <Spark values={board.series.map((p) => Number(p.orders ?? 0))} />,
    },
    board.finance && {
      key: "average",
      label: t("Average order"),
      help: t("What a basket was worth on average, before refunds: order totals divided by orders."),
      value: <BigMoney amount={c.average_order} />,
      before: money(p.average_order),
      change: <Change now={Number(c.average_order)} before={Number(p.average_order)} />,
    },
    {
      key: "boxes",
      label: t("Boxes sold"),
      help: t("Boxes in those orders."),
      value: whole.format(c.boxes),
      before: whole.format(p.boxes),
      change: <Change now={c.boxes} before={p.boxes} />,
    },
    {
      key: "new",
      label: t("New customers"),
      help: t("People who ordered for the first time in this period (counted by phone number)."),
      value: whole.format(c.new_customers),
      before: whole.format(p.new_customers),
      change: <Change now={c.new_customers} before={p.new_customers} />,
    },
    {
      key: "cancelled",
      label: t("Cancelled"),
      help: t("Orders cancelled or not paid in this period. Lower is better."),
      value: whole.format(c.cancelled),
      before: whole.format(p.cancelled),
      change: <Change now={c.cancelled} before={p.cancelled} higherIsBetter={false} />,
    },
  ].filter((x) => !!x);

  return (
    <Flex vertical gap={16}>
      {board.not_ready && board.not_ready.length > 0 && <ReadyToOpen rows={board.not_ready} />}
      <ActOnThese />
      <Row gutter={[16, 16]}>
        {tiles.map(({ key, ...tile }) => (
          <Col key={key} xs={24} sm={12} xl={tiles.length > 4 ? 8 : 12} xxl={tiles.length > 4 ? 8 : 6}>
            <Tile {...tile} was={was} />
          </Col>
        ))}
      </Row>

      <Row gutter={[16, 16]}>
        <Col xs={24} xl={16}>
          <SalesChart board={board} days={days} />
        </Col>
        <Col xs={24} xl={8}>
          <Waiting todo={board.todo} jobs={jobs} onAll={onJobs} />
        </Col>
      </Row>

      <Row gutter={[16, 16]}>
        <Col xs={24} md={12} xl={8}>
          <Card
            style={{ height: "100%" }}
            title={
              <CardTitle
                title={t("Best sellers")}
                help={t("Boxes sold in this period, all powers and sizes together.")}
              />
            }
          >
            {board.top_shades.length === 0 ? (
              <Empty description={t("No sales in this period yet.")} />
            ) : (
              <Bars
                rows={board.top_shades.map((s) => ({
                  key: s.variant_code,
                  label: (
                    <Flex align="center" gap={8}>
                      <span className="swatch" style={{ background: s.color_hex || "#E6E2E3" }} aria-hidden />
                      <span>
                        {s.product_name} · {s.variant_name}
                      </span>
                    </Flex>
                  ),
                  value: s.boxes,
                  shown: s.boxes === 1 ? t("1 box") : t("{n} boxes", { n: whole.format(s.boxes) }),
                  note: s.revenue === null ? undefined : money(s.revenue),
                }))}
              />
            )}
          </Card>
        </Col>
        <Col xs={24} md={12} xl={8}>
          <Card
            style={{ height: "100%" }}
            title={<CardTitle title={t("How customers paid")} help={t("Orders in this period by payment method.")} />}
          >
            {board.payments.length === 0 ? (
              <Empty description={t("No payments in this period yet.")} />
            ) : (
              <Bars
                rows={board.payments.map((x) => ({
                  key: x.key,
                  label: PAYMENT_METHOD[x.key] ?? x.name,
                  value: board.finance ? Number(x.amount) : x.orders,
                  shown: board.finance ? money(x.amount) : whole.format(x.orders),
                  note: t(x.orders === 1 ? "1 order · {pct}%" : "{n} orders · {pct}%", {
                    n: whole.format(x.orders),
                    pct: share(x.orders, paidOrders),
                  }),
                }))}
              />
            )}
          </Card>
        </Col>
        <Col xs={24} md={12} xl={8}>
          <Card
            style={{ height: "100%" }}
            title={<CardTitle title={t("Delivery choices")} help={t("Orders in this period by delivery option.")} />}
          >
            {board.delivery.length === 0 ? (
              <Empty description={t("No orders in this period yet.")} />
            ) : (
              <Bars
                rows={board.delivery.map((x) => ({
                  key: x.key,
                  label: x.name,
                  value: x.orders,
                  shown: whole.format(x.orders),
                  note: [`${share(x.orders, sentOrders)}%`, x.amount === null ? null : money(x.amount)]
                    .filter(Boolean)
                    .join(" · "),
                }))}
              />
            )}
          </Card>
        </Col>
      </Row>

      <Row gutter={[16, 16]}>
        <Col xs={24} xl={12}>
          <Card
            style={{ height: "100%" }}
            title={<CardTitle title={t("Latest orders")} help={t("The newest orders, whatever their status.")} />}
            extra={can("orders.view") && <Link to="/orders">{t("All orders")}</Link>}
          >
            {board.recent_orders.length === 0 ? (
              <Empty description={t("No orders yet.")} />
            ) : (
              <ul className="plain-list">
                {board.recent_orders.map((o) => (
                  <li key={o.order_number}>
                    <Flex justify="space-between" align="center" gap={12}>
                      <span style={{ minWidth: 0 }}>
                        {can("orders.view") ? (
                          <Link to={`/orders/${o.order_number}`} style={{ fontWeight: 600 }}>
                            {o.order_number}
                          </Link>
                        ) : (
                          <strong>{o.order_number}</strong>
                        )}
                        <Typography.Text type="secondary" style={{ display: "block", fontSize: 13 }}>
                          {o.customer} · {since(o.placed_at)}
                        </Typography.Text>
                      </span>
                      <Flex vertical align="flex-end" gap={4} style={{ flex: "none" }}>
                        <strong className="num">{money(o.total)}</strong>
                        <StatusTag status={o.order_status} />
                      </Flex>
                    </Flex>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </Col>
        <Col xs={24} xl={12}>
          <Card
            style={{ height: "100%" }}
            title={<CardTitle title={t("Running low on stock")} help={t("Order more of these soon.")} />}
            extra={can("inventory.view") && <Link to="/inventory?low=1">{t("See all")}</Link>}
          >
            {board.stock_alerts.length === 0 ? (
              <Empty
                image={<CheckCircleFilled style={{ fontSize: 40, color: SUCCESS }} aria-hidden />}
                description={t("Everything is well stocked.")}
              />
            ) : (
              <ul className="plain-list">
                {board.stock_alerts.map((s) => (
                  <li key={s.sku_code}>
                    <Flex justify="space-between" gap={12}>
                      <span>
                        {s.product_name} · {s.variant_name}
                        <Typography.Text type="secondary" style={{ display: "block", fontSize: 13 }}>
                          {itemLabel(s.item_label)}
                        </Typography.Text>
                      </span>
                      <span style={{ textAlign: "end", whiteSpace: "nowrap" }}>
                        <strong className="num" style={{ color: s.available <= 0 ? ERROR : undefined }}>
                          {s.available <= 0 ? t("Sold out") : t("{n} left", { n: whole.format(s.available) })}
                        </strong>
                        <Typography.Text type="secondary" style={{ display: "block", fontSize: 13 }}>
                          {t("Reorder at {n}", { n: whole.format(s.reorder_level) })}
                        </Typography.Text>
                      </span>
                    </Flex>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </Col>
      </Row>

      {board.money_held && <MoneyHeld held={board.money_held} />}
    </Flex>
  );
}

function MoneyHeld({ held }: { held: Schemas["MoneyHeld"] }) {
  const items = [
    {
      key: "refunds",
      label: t("Refunds to send"),
      help: t("{n} refunds approved but not sent yet.", { n: held.refunds_to_send_count }),
      value: held.refunds_to_send,
      href: "/refunds",
    },
    {
      key: "cod",
      label: t("Cash to collect"),
      help: t("Cash customers will pay on delivery, for orders not delivered yet."),
      value: held.cash_to_collect,
      href: "/reports?tab=cash",
    },
    {
      key: "wallets",
      label: t("Customer wallets"),
      help: t("Credit in customers' wallets that hasn't expired. They can spend it any time."),
      value: held.wallets,
      href: "/wallets",
    },
    {
      key: "gift",
      label: t("Gift cards not yet spent"),
      help: t("The balance left on gift cards that haven't expired."),
      value: held.gift_cards,
    },
    {
      key: "points",
      label: t("Reward points not yet used"),
      help: t("What customers' unused points are worth as discounts."),
      value: held.points,
    },
  ];
  return (
    <Card
      title={
        <CardTitle
          title={t("Money owed and promised")}
          help={t("Right now, not just this period. Money you will pay out or give as discounts later.")}
        />
      }
    >
      <Row gutter={[24, 20]}>
        {items.map((i) => (
          <Col key={i.key} xs={24} sm={12} lg={8} xl={{ flex: "20%" }}>
            <Flex vertical gap={2}>
              <Typography.Text type="secondary" style={{ fontWeight: 600 }}>
                {i.label}
              </Typography.Text>
              <span className="num" style={{ fontSize: 22, fontWeight: 700 }}>
                {money(i.value)}
              </span>
              <Typography.Text type="secondary" style={{ fontSize: 13 }}>
                {i.help}
              </Typography.Text>
            </Flex>
          </Col>
        ))}
      </Row>
    </Card>
  );
}

export function Dashboard() {
  const [params, setParams] = useSearchParams();
  const me = useMe();
  const [now] = useState(() => new Date()); // the greeting and date line, fixed for this visit
  const can = useCan();
  const days = params.get("days") ?? "30";
  // Managers (who see money) start on sales; the rest of the team starts on today's jobs. Either can switch.
  const view = params.get("view") ?? (can("reports.finance") ? "sales" : "jobs");
  const board = useQuery({
    queryKey: ["dashboard", days],
    queryFn: () => unwrap(client.GET("/api/v1/admin/dashboard", { params: { query: { days: Number(days) as 30 } } })),
  });
  const set = (key: string, value: string) =>
    setParams(
      (p) => {
        p.set(key, value);
        return p;
      },
      { replace: true },
    );
  const jobs = JOBS.filter((j) => can(j.permission));
  // Stock alerts are a standing list, not today's work: they'd swamp the count.
  const waiting = board.data
    ? jobs.filter((j) => j.group !== t("Stock")).reduce((n, j) => n + board.data.todo[j.key], 0)
    : 0;

  return (
    <>
      <Flex justify="space-between" align="flex-end" wrap gap={16} style={{ marginBottom: 20 }}>
        <div>
          <Typography.Text type="secondary">{todayFmt.format(now)}</Typography.Text>
          <Typography.Title level={1} style={{ margin: "2px 0 0" }}>
            {t("Dashboard")}
          </Typography.Title>
          <Typography.Text type="secondary">
            {greeting(now)}
            {me.data?.first_name ? `, ${me.data.first_name}` : ""}. {t("Here is how the shop is doing.")}
          </Typography.Text>
        </div>
        <Flex gap={12} wrap>
          {/* Dates first. On Jobs to do they're hidden but keep their place, so the view switch never moves. */}
          <Segmented
            aria-label={t("Period")}
            options={PERIODS}
            value={days}
            onChange={(v) => set("days", String(v))}
            style={view === "sales" ? undefined : { visibility: "hidden" }}
          />
          <Segmented
            aria-label={t("View")}
            value={view}
            onChange={(v) => set("view", String(v))}
            options={[
              { label: t("Overview"), value: "sales" },
              { label: waiting ? t("Jobs to do ({n})", { n: waiting }) : t("Jobs to do"), value: "jobs" },
            ]}
          />
        </Flex>
      </Flex>

      {board.error ? (
        <ErrorState error={board.error} retry={() => board.refetch()} />
      ) : !board.data ? (
        <Loading shape="dashboard" />
      ) : view === "jobs" ? (
        <Jobs todo={board.data.todo} jobs={jobs} />
      ) : (
        <Overview board={board.data} days={days} jobs={jobs} onJobs={() => set("view", "jobs")} />
      )}
    </>
  );
}
