import { ClockCircleOutlined, DownloadOutlined } from "@ant-design/icons";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  App,
  Button,
  Card,
  Checkbox,
  Col,
  DatePicker,
  Flex,
  Input,
  Pagination,
  Result,
  Row,
  Select,
  Statistic,
  Table,
  Tabs,
  Tag,
  Typography,
} from "antd";
import dayjs from "dayjs";
import type { ReactNode } from "react";
import { Link, useSearchParams } from "react-router";

import { client, unwrap, useCsv, type Schemas } from "../api";
import { useCan, useMe } from "../auth";
import { customerName, day, money, periodPresets, when, WALLET_ENTRY, WALLET_SOURCE } from "../format";
import { t } from "../i18n";
import { Loading } from "../loading";
import { SavedViews } from "../views";

type Holder = Schemas["WalletHolder"];
type Move = Schemas["WalletActivity"];
type Set = (changes: Record<string, string | undefined>, keepPage?: boolean) => void;

const SORTS = [
  { value: "balance", label: t("Largest balance first") },
  { value: "expiring", label: t("Expiring soonest first") },
  { value: "recent", label: t("Latest activity first") },
];

const KINDS = [
  { value: "", label: t("Every change") },
  { value: "staff", label: t("Made by staff") },
  { value: "added", label: t("Added") },
  { value: "spent", label: t("Spent") },
  { value: "back", label: t("Given back (cancel or return)") },
  { value: "expired", label: t("Expired") },
  { value: "paid_back", label: t("Paid back") },
];

/** Customers › Wallets: who holds credit, what expires soon, and every change. The shop's totals are finance's. */
export function Wallets() {
  const can = useCan();
  const finance = can("reports.finance");
  const canAdjust = can("wallet.adjust");
  const [params, setParams] = useSearchParams();
  const tab = params.get("tab") ?? "customers";
  // From the address as it is now: `params` can be a render behind (a quick second change would undo the first).
  const set: Set = (changes, keepPage = false) => {
    const next = new URLSearchParams(window.location.search);
    for (const [k, v] of Object.entries(changes)) {
      if (v) next.set(k, v);
      else next.delete(k);
    }
    if (!keepPage) next.delete("page");
    setParams(next, { replace: true });
  };
  const query = {
    q: params.get("q") || undefined,
    source: (params.get("source") || undefined) as never,
    expiring: (params.get("expiring") || undefined) as never,
    sort: (params.get("sort") || undefined) as never,
    page: tab === "customers" ? Number(params.get("page") ?? 1) : 1,
  };
  const holders = useQuery({
    queryKey: ["wallets", query],
    queryFn: () => unwrap(client.GET("/api/v1/admin/wallets", { params: { query } })),
    placeholderData: keepPreviousData,
  });
  return (
    <>
      <Typography.Title level={1} style={{ fontSize: 26, marginTop: 0 }}>
        {t("Wallets")}
      </Typography.Title>
      <Typography.Paragraph type="secondary" className="intro">
        {t(
          "Credit customers keep in their account and spend at checkout: who holds it, what expires soon, and every change. Open a customer to add credit, take it back or pay it back.",
        )}
      </Typography.Paragraph>
      {finance && (
        <Summary
          s={holders.data?.summary}
          onExpiring={() => set({ tab: undefined, expiring: "1", sort: "expiring" })}
        />
      )}
      <Tabs
        activeKey={tab}
        onChange={(key) => set({ tab: key === "customers" ? undefined : key })}
        destroyOnHidden
        items={[
          {
            key: "customers",
            label: t("Customers with credit"),
            children: (
              <Holders
                page={holders.data}
                error={holders.error}
                pending={holders.isPending}
                retry={() => void holders.refetch()}
                params={params}
                set={set}
                finance={finance}
              />
            ),
          },
          { key: "activity", label: t("Activity"), children: <Activity params={params} set={set} /> },
          ...(canAdjust ? [{ key: "approvals", label: t("Waiting for approval"), children: <Approvals /> }] : []),
          ...(finance
            ? [{ key: "money", label: t("Money in and out"), children: <MoneyInOut params={params} set={set} /> }]
            : []),
        ]}
      />
    </>
  );
}

/** The shop's totals now (finance only): what's owed, whose money it is, what expires this week, pay-backs due. */
function Summary({ s, onExpiring }: { s?: Schemas["WalletsSummary"] | null; onExpiring: () => void }) {
  const figure = (title: string, value: string | number | undefined, foot: ReactNode) => (
    <Col xs={12} xl={6}>
      <Card size="small" style={{ height: "100%" }}>
        <Statistic title={title} value={value} loading={!s} className="fig" />
        {s && <div style={{ marginTop: 4, fontSize: 13 }}>{foot}</div>}
      </Card>
    </Col>
  );
  return (
    <Row gutter={[12, 12]} style={{ marginBottom: 16 }}>
      {figure(
        t("Owed to customers now"),
        s ? money(s.held) : undefined,
        s && (
          <Typography.Text type="secondary">
            {t("Their own money {own} · Given by PRIMZEE {given}", { own: money(s.own), given: money(s.given) })}
          </Typography.Text>
        ),
      )}
      {figure(
        t("Customers with credit"),
        s?.customers,
        <Typography.Text type="secondary">{t("Credit they can spend today")}</Typography.Text>,
      )}
      {figure(
        t("Expires in the next 7 days"),
        s ? money(s.expiring) : undefined,
        s && s.expiring_customers > 0 ? (
          <Button type="link" style={{ padding: 0, height: "auto" }} onClick={onExpiring}>
            {t("Show the {n} customers", { n: s.expiring_customers })}
          </Button>
        ) : (
          <Typography.Text type="secondary">{t("Nothing expires this week")}</Typography.Text>
        ),
      )}
      {figure(
        t("Pay-backs to send"),
        s ? money(s.paybacks_waiting) : undefined,
        s && s.paybacks_waiting_count > 0 ? (
          <Link to="/refunds">{t("{n} waiting in Refunds", { n: s.paybacks_waiting_count })}</Link>
        ) : (
          <Typography.Text type="secondary">{t("None waiting")}</Typography.Text>
        ),
      )}
    </Row>
  );
}

function Holders({
  page,
  error,
  pending,
  retry,
  params,
  set,
  finance,
}: {
  page?: Schemas["WalletsPage"];
  error: Error | null;
  pending: boolean;
  retry: () => void;
  params: URLSearchParams;
  set: Set;
  finance: boolean;
}) {
  const csv = useCsv();
  const filtered = ["q", "source", "expiring"].some((k) => params.get(k));
  return (
    <>
      <search>
        <Flex wrap gap={8} align="center" style={{ marginBottom: 12 }}>
          <Input.Search
            aria-label={t("Search wallets")}
            placeholder={t("Name, email or phone")}
            allowClear
            key={params.get("q") ?? ""}
            defaultValue={params.get("q") ?? ""}
            onSearch={(q) => set({ q: q.trim() || undefined })}
            style={{ width: 260, maxWidth: "100%" }}
          />
          <Select
            aria-label={t("Credit from")}
            placeholder={t("Credit from anywhere")}
            allowClear
            value={params.get("source") || undefined}
            onChange={(source?: string) => set({ source })}
            options={Object.entries(WALLET_SOURCE).map(([value, label]) => ({ value, label }))}
            style={{ width: 200 }}
          />
          <Select
            aria-label={t("Order of the list")}
            value={params.get("sort") ?? "balance"}
            onChange={(sort: string) => set({ sort: sort === "balance" ? undefined : sort })}
            options={SORTS}
            style={{ width: 220 }}
          />
          <Checkbox
            checked={params.get("expiring") === "1"}
            onChange={(e) => set({ expiring: e.target.checked ? "1" : undefined })}
          >
            {t("Expiring this week")}
          </Checkbox>
          {finance && (
            <Button
              icon={<DownloadOutlined aria-hidden />}
              style={{ marginInlineStart: "auto" }}
              onClick={() =>
                void csv(
                  "/api/v1/admin/wallets",
                  Object.fromEntries(
                    ["q", "source", "expiring", "sort"].flatMap((k) => (params.get(k) ? [[k, params.get(k)!]] : [])),
                  ),
                  `primzee-wallets-${dayjs().format("YYYY-MM-DD")}`,
                )
              }
            >
              {t("Download CSV")}
            </Button>
          )}
          <SavedViews />
        </Flex>
      </search>
      {error ? (
        <Result status="error" title={error.message} extra={<Button onClick={retry}>{t("Retry")}</Button>} />
      ) : (
        <>
          <Table<Holder>
            rowKey="user_id"
            loading={pending}
            dataSource={page?.results}
            pagination={false}
            scroll={{ x: 820 }}
            locale={{
              emptyText: filtered
                ? t("No customers match. Clear the search or filters to see everyone with credit.")
                : t(
                    "No customer holds credit yet. It appears here when staff add some, a customer adds a code or gift card, or takes a refund to their wallet.",
                  ),
            }}
            columns={[
              {
                title: t("Customer"),
                render: (_, h) => (
                  <Flex vertical>
                    <Link to={`/customers/${h.user_id}#wallet`}>{customerName(h)}</Link>
                    <span style={{ fontSize: 12 }}>{[h.phone_number, h.email].filter(Boolean).join(" · ")}</span>
                  </Flex>
                ),
              },
              {
                title: t("Balance"),
                align: "right",
                className: "num",
                render: (_, h) => <Typography.Text strong>{money(h.balance)}</Typography.Text>,
              },
              { title: t("Given by PRIMZEE"), align: "right", className: "num", render: (_, h) => money(h.given) },
              { title: t("Their own money"), align: "right", className: "num", render: (_, h) => money(h.own) },
              {
                title: t("Expires soon"),
                render: (_, h) =>
                  Number(h.expiring) > 0 ? (
                    <Tag color="warning" icon={<ClockCircleOutlined aria-hidden />}>
                      {t("{amount} on {date}", { amount: money(h.expiring), date: day(h.expiring_on) })}
                    </Tag>
                  ) : (
                    "—"
                  ),
              },
              { title: t("Last change"), dataIndex: "last_activity_at", render: when },
            ]}
          />
          <Pagination
            style={{ marginTop: 12 }}
            current={Number(params.get("page") ?? 1)}
            pageSize={25}
            total={page?.count ?? 0}
            hideOnSinglePage
            showSizeChanger={false}
            onChange={(p) => set({ page: String(p) }, true)}
          />
        </>
      )}
    </>
  );
}

/** Every wallet change across customers, newest first, or one customer's. */
function Activity({ params, set }: { params: URLSearchParams; set: Set }) {
  const customer = Number(params.get("customer")) || undefined;
  const query = {
    kind: (params.get("kind") || undefined) as never,
    customer,
    page: Number(params.get("page") ?? 1),
  };
  const moves = useQuery({
    queryKey: ["wallet-activity", query],
    queryFn: () => unwrap(client.GET("/api/v1/admin/wallets/activity", { params: { query } })),
    placeholderData: keepPreviousData,
  });
  return (
    <>
      <Flex wrap gap={8} align="center" style={{ marginBottom: 12 }}>
        <Select
          aria-label={t("Show")}
          value={params.get("kind") ?? ""}
          onChange={(kind: string) => set({ kind: kind || undefined })}
          options={KINDS}
          style={{ width: 240 }}
        />
        {customer && (
          <>
            <Typography.Text>
              {t("Only {name}", { name: moves.data?.results[0]?.customer ?? `#${customer}` })}
            </Typography.Text>
            <Button type="link" style={{ padding: 0 }} onClick={() => set({ customer: undefined })}>
              {t("Show every customer")}
            </Button>
          </>
        )}
      </Flex>
      {moves.error ? (
        <Result
          status="error"
          title={moves.error.message}
          extra={<Button onClick={() => void moves.refetch()}>{t("Retry")}</Button>}
        />
      ) : (
        <>
          <Table<Move>
            rowKey="id"
            loading={moves.isPending}
            dataSource={moves.data?.results}
            pagination={false}
            scroll={{ x: 900 }}
            locale={{ emptyText: t("No wallet changes to show.") }}
            columns={[
              { title: t("When"), dataIndex: "created_at", render: when },
              {
                title: t("Customer"),
                render: (_, m) => <Link to={`/customers/${m.user_id}#wallet`}>{m.customer}</Link>,
              },
              {
                title: t("Change"),
                render: (_, m) => (
                  <Flex vertical>
                    <Typography.Text strong className="num">
                      {Number(m.amount) > 0 ? `+${money(m.amount)}` : money(m.amount)}
                    </Typography.Text>
                    <span style={{ fontSize: 12 }}>{WALLET_ENTRY[m.entry_type] ?? m.entry_type}</span>
                  </Flex>
                ),
              },
              { title: t("Credit from"), render: (_, m) => WALLET_SOURCE[m.lot_source] ?? m.lot_source },
              {
                title: t("Order"),
                render: (_, m) =>
                  m.order_number ? <Link to={`/orders/${m.order_number}`}>{m.order_number}</Link> : "—",
              },
              { title: t("Reason or note"), dataIndex: "note", render: (v: string) => v || "—" },
              { title: t("By"), dataIndex: "by", render: (v?: string | null) => v ?? t("The shop") },
            ]}
          />
          <Pagination
            style={{ marginTop: 12 }}
            current={query.page}
            pageSize={25}
            total={moves.data?.count ?? 0}
            hideOnSinglePage
            showSizeChanger={false}
            onChange={(p) => set({ page: String(p) }, true)}
          />
        </>
      )}
    </>
  );
}

/** What came in and went out in a period, by where the credit came from (finance only). */
function MoneyInOut({ params, set }: { params: URLSearchParams; set: Set }) {
  const csv = useCsv();
  const presets = periodPresets();
  const from = params.get("from") ?? presets[0].from.format("YYYY-MM-DD");
  const to = params.get("to") ?? presets[0].to.format("YYYY-MM-DD");
  const report = useQuery({
    queryKey: ["report-wallet", from, to],
    queryFn: () => unwrap(client.GET("/api/v1/admin/reports/wallet", { params: { query: { from, to } } })),
  });
  const total = (k: "held" | "added" | "spent" | "expired" | "paid_back") =>
    money(String((report.data?.rows ?? []).reduce((n, r) => n + Number(r[k]), 0)));
  return (
    <Flex vertical gap={12}>
      <Flex justify="space-between" wrap gap={8} align="center">
        <DatePicker.RangePicker
          aria-label={t("Period")}
          value={[dayjs(from), dayjs(to)]}
          allowClear={false}
          format="D MMM YYYY"
          disabledDate={(d) => d.isAfter(dayjs(), "day")}
          presets={presets.map((p) => ({ label: p.label, value: [p.from, p.to] }))}
          onChange={(range) =>
            range?.[0] &&
            range[1] &&
            set({ from: range[0].format("YYYY-MM-DD"), to: range[1].format("YYYY-MM-DD") }, true)
          }
        />
        <Button
          icon={<DownloadOutlined aria-hidden />}
          onClick={() => void csv("/api/v1/admin/reports/wallet", { from, to }, `primzee-wallet-${from}-${to}`)}
        >
          {t("Download CSV")}
        </Button>
      </Flex>
      {report.error ? (
        <Result status="error" title={report.error.message} />
      ) : !report.data ? (
        <Loading shape="report" />
      ) : (
        <Table
          rowKey="lot_source"
          size="small"
          pagination={false}
          scroll={{ x: 640 }}
          dataSource={report.data.rows}
          columns={[
            { title: t("Credit from"), render: (_, r) => WALLET_SOURCE[r.lot_source] ?? r.lot_source },
            { title: t("Held now"), dataIndex: "held", align: "right", className: "num", render: money },
            { title: t("Added"), dataIndex: "added", align: "right", className: "num", render: money },
            { title: t("Spent"), dataIndex: "spent", align: "right", className: "num", render: money },
            { title: t("Expired"), dataIndex: "expired", align: "right", className: "num", render: money },
            { title: t("Paid back"), dataIndex: "paid_back", align: "right", className: "num", render: money },
          ]}
          summary={() => (
            <Table.Summary.Row style={{ fontWeight: 600 }}>
              <Table.Summary.Cell index={0}>{t("Total")}</Table.Summary.Cell>
              {(["held", "added", "spent", "expired", "paid_back"] as const).map((k, i) => (
                <Table.Summary.Cell key={k} index={i + 1} align="right" className="num">
                  {total(k)}
                </Table.Summary.Cell>
              ))}
            </Table.Summary.Row>
          )}
        />
      )}
      <Typography.Paragraph type="secondary" style={{ margin: 0 }}>
        {t(
          "Added: credit given, codes and gift cards added, and refunds taken as credit. Spent: used at checkout, less what came back from cancelled orders and returns. Held now is today's balance, whatever the period.",
        )}
      </Typography.Paragraph>
    </Flex>
  );
}

/** Credit colleagues added that's large enough to need a second person: approve it (it's added now) or turn it down. */
function Approvals() {
  const queryClient = useQueryClient();
  const { message } = App.useApp();
  const me = useMe();
  const list = useQuery({
    queryKey: ["wallet-approvals"],
    queryFn: () => unwrap(client.GET("/api/v1/admin/wallet-approvals")),
  });
  const decide = useMutation({
    mutationFn: ({ id, approve }: { id: number; approve: boolean }) =>
      unwrap(
        client.POST("/api/v1/admin/wallet-approvals/{request_id}", {
          params: { path: { request_id: id } },
          body: { approve },
        }),
      ),
    onSuccess: (r) => {
      for (const key of [["wallet-approvals"], ["wallets"], ["alerts"], ["customer-wallet", r.user_id]])
        void queryClient.invalidateQueries({ queryKey: key });
      void message.success(t("Done."));
    },
    onError: (e) => void message.error(e.message),
  });
  if (list.error) return <Result status="error" title={list.error.message} />;
  return (
    <Table<Schemas["CreditRequest"]>
      rowKey="id"
      loading={list.isPending}
      dataSource={list.data}
      pagination={false}
      scroll={{ x: 720 }}
      locale={{ emptyText: t("Nothing waits for approval.") }}
      columns={[
        {
          title: t("Customer"),
          render: (_, r) => <Link to={`/customers/${r.user_id}#wallet`}>{r.customer}</Link>,
        },
        { title: t("Credit"), dataIndex: "amount", align: "end", className: "num", render: money },
        { title: t("Why"), dataIndex: "note" },
        {
          title: t("Asked by"),
          render: (_, r) => (
            <Flex vertical>
              <span>{r.requested_by ?? "—"}</span>
              <span style={{ fontSize: 12 }}>{when(r.created_at)}</span>
            </Flex>
          ),
        },
        {
          title: "",
          render: (_, r) =>
            r.requested_by === me.data?.email ? (
              <Typography.Text type="secondary">{t("Yours: a colleague approves it")}</Typography.Text>
            ) : (
              <Flex gap={8} wrap justify="end">
                <Button
                  type="primary"
                  loading={decide.isPending && decide.variables?.id === r.id && decide.variables.approve}
                  onClick={() => decide.mutate({ id: r.id, approve: true })}
                >
                  {t("Approve")}
                </Button>
                <Button
                  danger
                  loading={decide.isPending && decide.variables?.id === r.id && !decide.variables.approve}
                  onClick={() => decide.mutate({ id: r.id, approve: false })}
                >
                  {t("Turn down")}
                </Button>
              </Flex>
            ),
        },
      ]}
    />
  );
}
