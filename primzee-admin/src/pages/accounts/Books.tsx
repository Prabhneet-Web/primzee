import { DeleteOutlined, DownloadOutlined, MinusCircleOutlined, PlusOutlined } from "@ant-design/icons";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Alert,
  App,
  Button,
  Card,
  DatePicker,
  Drawer,
  Empty,
  Flex,
  Form,
  Input,
  InputNumber,
  Popconfirm,
  Segmented,
  Select,
  Table,
  Tag,
  Typography,
} from "antd";
import dayjs, { type Dayjs } from "dayjs";
import { useState } from "react";

import { client, unwrap, type Schemas } from "../../api";
import { useCan } from "../../auth";
import { day, money } from "../../format";
import { t } from "../../i18n";
import { ACCOUNT, account, amount, Failed, KIND, n, useLock, type Period } from "../Accounts";

type Entry = Schemas["JournalEntry"];

/** Downloads a CSV with the staff session (a plain link wouldn't carry the admin's auth header). */
export function useDownload() {
  const { message } = App.useApp();
  return async (
    path:
      | "/api/v1/admin/accounts/journal"
      | "/api/v1/admin/accounts/trial-balance"
      | "/api/v1/admin/accounts/ledger"
      | "/api/v1/admin/accounts/analytics/profit"
      | "/api/v1/admin/accounts/analytics/marketing"
      | "/api/v1/admin/accounts/analytics/operations"
      | "/api/v1/admin/accounts/analytics/reorder",
    query: Record<string, string>, // may name the table: { export: "campaigns" }
    name: string,
  ) => {
    const { data, error } = await client.GET(path, {
      params: { query: { export: "csv", ...query } as never },
      parseAs: "blob",
    });
    if (error || !data) return void message.error(t("The report couldn't be downloaded. Try again."));
    const url = URL.createObjectURL(data as Blob);
    Object.assign(document.createElement("a"), { href: url, download: `${name}.csv` }).click();
    URL.revokeObjectURL(url);
  };
}

/** A debit-minus-credit balance in words accountants and owners both read: "QAR 1,200.00 Dr". */
const drcr = (v: number | string) =>
  Math.abs(n(v)) < 0.0005 ? "—" : `${money(Math.abs(n(v)))} ${n(v) > 0 ? t("Dr") : t("Cr")}`;

const ACCOUNT_OPTIONS = Object.keys(ACCOUNT).map((c) => ({ value: c, label: account(c) }));

/** Journal tab: every entry, one account's ledger with its running balance, the trial balance, and adjustments. */
export function Books({ period }: { period: Period }) {
  const can = useCan();
  const [view, setView] = useState<"journal" | "trial">("journal");
  const [code, setCode] = useState<string | undefined>();
  const [adding, setAdding] = useState(false);
  return (
    <Flex vertical gap={12}>
      <Flex justify="space-between" align="center" wrap gap={12}>
        <Flex gap={8} wrap align="center">
          <Segmented
            aria-label={t("View")}
            value={view}
            onChange={(v) => setView(v as "journal" | "trial")}
            options={[
              { value: "journal", label: t("Journal") },
              { value: "trial", label: t("Trial balance") },
            ]}
          />
          {view === "journal" && (
            <Select
              allowClear
              showSearch
              optionFilterProp="label"
              placeholder={t("All accounts")}
              aria-label={t("Account")}
              value={code}
              onChange={setCode}
              style={{ minWidth: 280 }}
              options={ACCOUNT_OPTIONS}
            />
          )}
        </Flex>
        {can("accounts.manage") && (
          <Button icon={<PlusOutlined aria-hidden />} onClick={() => setAdding(true)}>
            {t("Add adjustment")}
          </Button>
        )}
      </Flex>
      {view === "trial" ? (
        <TrialBalance period={period} />
      ) : code ? (
        <AccountLedger period={period} code={code} />
      ) : (
        <Journal period={period} />
      )}
      {adding && <AdjustmentDrawer onClose={() => setAdding(false)} />}
    </Flex>
  );
}

function Journal({ period }: { period: Period }) {
  const can = useCan();
  const download = useDownload();
  const queryClient = useQueryClient();
  const { message } = App.useApp();
  const q = useQuery({
    queryKey: ["journal", period.from, period.to],
    queryFn: () => unwrap(client.GET("/api/v1/admin/accounts/journal", { params: { query: period } })),
    placeholderData: keepPreviousData,
  });
  const remove = useMutation({
    mutationFn: (id: number) =>
      unwrap(
        client.DELETE("/api/v1/admin/accounts/adjustments/{adjustment_id}", {
          params: { path: { adjustment_id: id } },
        }),
      ),
    onSuccess: () => {
      for (const key of ["journal", "accounts-overview", "trial-balance", "account-ledger"])
        void queryClient.invalidateQueries({ queryKey: [key] });
      void message.success(t("Adjustment deleted."));
    },
    onError: (e) => void message.error(e.message),
  });
  if (q.error) return <Failed error={q.error} retry={() => q.refetch()} />;
  const entries = q.data ?? [];
  const total = (e: Entry) => e.lines.reduce((s, l) => s + n(l.debit), 0);
  return (
    <>
      <Flex justify="space-between" align="center" wrap gap={8}>
        <Typography.Text type="secondary">{t("{n} entries", { n: entries.length })}</Typography.Text>
        <Button
          icon={<DownloadOutlined aria-hidden />}
          onClick={() =>
            void download("/api/v1/admin/accounts/journal", period, `primzee-journal-${period.from}-${period.to}`)
          }
        >
          {t("Download for the accountant (CSV)")}
        </Button>
      </Flex>
      <Table<Entry>
        size="small"
        rowKey="key"
        loading={q.isFetching && !q.data}
        dataSource={entries}
        pagination={{ pageSize: 50, hideOnSinglePage: true, showSizeChanger: false }}
        scroll={{ x: 760 }}
        expandable={{
          expandedRowRender: (e) => (
            <Table
              size="small"
              rowKey="account"
              pagination={false}
              dataSource={e.lines}
              columns={[
                { title: t("Account"), render: (_, l) => account(l.account) },
                { title: t("Debit"), align: "end", className: "num", render: (_, l) => amount(l.debit) },
                { title: t("Credit"), align: "end", className: "num", render: (_, l) => amount(l.credit) },
              ]}
            />
          ),
        }}
        locale={{ emptyText: <Empty description={t("No entries in this period.")} /> }}
        columns={[
          { title: t("Date"), width: 120, render: (_, e) => day(e.on) },
          { title: t("What happened"), render: (_, e) => <Tag>{KIND[e.kind] ?? e.kind}</Tag> },
          { title: t("Reference"), dataIndex: "ref" },
          { title: t("Description"), dataIndex: "memo" },
          { title: t("Amount"), align: "end", className: "num", render: (_, e) => money(total(e)) },
          {
            title: <span className="sr-only">{t("Actions")}</span>,
            width: 56,
            render: (_, e) =>
              can("accounts.manage") && e.key.startsWith("aj:") ? (
                <Popconfirm
                  title={t("Delete this adjustment?")}
                  okText={t("Delete")}
                  okButtonProps={{ danger: true }}
                  onConfirm={() => remove.mutate(Number(e.key.slice(3)))}
                >
                  <Button
                    type="text"
                    danger
                    icon={<DeleteOutlined aria-hidden />}
                    aria-label={t("Delete adjustment")}
                  />
                </Popconfirm>
              ) : null,
          },
        ]}
      />
    </>
  );
}

function AccountLedger({ period, code }: { period: Period; code: string }) {
  const download = useDownload();
  const q = useQuery({
    queryKey: ["account-ledger", code, period.from, period.to],
    queryFn: () =>
      unwrap(client.GET("/api/v1/admin/accounts/ledger", { params: { query: { ...period, account: code } } })),
    placeholderData: keepPreviousData,
  });
  if (q.error) return <Failed error={q.error} retry={() => q.refetch()} />;
  const l = q.data;
  return (
    <Card
      size="small"
      title={account(code)}
      extra={
        <Button
          icon={<DownloadOutlined aria-hidden />}
          onClick={() =>
            void download(
              "/api/v1/admin/accounts/ledger",
              { ...period, account: code },
              `primzee-ledger-${code}-${period.from}-${period.to}`,
            )
          }
        >
          {t("Download CSV")}
        </Button>
      }
    >
      <Flex gap={24} wrap style={{ marginBottom: 12 }}>
        <span>
          <Typography.Text type="secondary">{t("Balance at the start")}</Typography.Text>{" "}
          <strong className="num">{l ? drcr(l.opening) : "…"}</strong>
        </span>
        <span>
          <Typography.Text type="secondary">{t("Balance at the end")}</Typography.Text>{" "}
          <strong className="num">{l ? drcr(l.closing) : "…"}</strong>
        </span>
      </Flex>
      <Table<Schemas["LedgerRow"]>
        size="small"
        rowKey={(r) => `${r.key}-${r.debit}-${r.credit}`}
        loading={q.isPending}
        dataSource={l?.rows}
        pagination={{ pageSize: 50, hideOnSinglePage: true, showSizeChanger: false }}
        scroll={{ x: 760 }}
        locale={{ emptyText: <Empty description={t("Nothing moved this account in the period.")} /> }}
        columns={[
          { title: t("Date"), width: 120, render: (_, r) => day(r.on) },
          { title: t("What happened"), render: (_, r) => <Tag>{KIND[r.kind] ?? r.kind}</Tag> },
          { title: t("Reference"), dataIndex: "ref" },
          { title: t("Description"), dataIndex: "memo" },
          { title: t("Debit"), align: "end", className: "num", render: (_, r) => amount(r.debit) },
          { title: t("Credit"), align: "end", className: "num", render: (_, r) => amount(r.credit) },
          { title: t("Balance"), align: "end", className: "num", render: (_, r) => drcr(r.balance) },
        ]}
      />
    </Card>
  );
}

function TrialBalance({ period }: { period: Period }) {
  const download = useDownload();
  const q = useQuery({
    queryKey: ["trial-balance", period.from, period.to],
    staleTime: 60_000, // reports: tab switches reuse the last minute's answer; saves still refresh them
    queryFn: () => unwrap(client.GET("/api/v1/admin/accounts/trial-balance", { params: { query: period } })),
    placeholderData: keepPreviousData,
  });
  if (q.error) return <Failed error={q.error} retry={() => q.refetch()} />;
  const tb = q.data;
  const balanced = tb && Math.abs(n(tb.total_debit) - n(tb.total_credit)) < 0.0005;
  return (
    <Card
      size="small"
      title={t("Trial balance · {from} to {to}", { from: day(period.from), to: day(period.to) })}
      extra={
        <Button
          icon={<DownloadOutlined aria-hidden />}
          onClick={() =>
            void download(
              "/api/v1/admin/accounts/trial-balance",
              period,
              `primzee-trial-balance-${period.from}-${period.to}`,
            )
          }
        >
          {t("Download CSV")}
        </Button>
      }
    >
      {tb && (
        <Alert
          showIcon
          type={balanced ? "success" : "error"}
          style={{ marginBottom: 12 }}
          title={
            balanced
              ? t("Debits and credits are equal: {amount} each.", { amount: money(tb.total_debit) })
              : t("Debits and credits differ: tell support.")
          }
        />
      )}
      <Table<Schemas["TrialRow"]>
        size="small"
        rowKey="account"
        loading={q.isPending}
        dataSource={tb?.rows}
        pagination={false}
        scroll={{ x: 760 }}
        columns={[
          { title: t("Account"), render: (_, r) => account(r.account) },
          { title: t("At the start"), align: "end", className: "num", render: (_, r) => drcr(r.opening) },
          { title: t("Debit"), align: "end", className: "num", render: (_, r) => amount(r.debit) },
          { title: t("Credit"), align: "end", className: "num", render: (_, r) => amount(r.credit) },
          {
            title: t("At the end"),
            align: "end",
            className: "num",
            render: (_, r) => <strong>{drcr(r.closing)}</strong>,
          },
        ]}
        summary={() =>
          tb ? (
            <Table.Summary.Row>
              <Table.Summary.Cell index={0}>
                <strong>{t("Total")}</strong>
              </Table.Summary.Cell>
              <Table.Summary.Cell index={1} />
              <Table.Summary.Cell index={2} align="end">
                <strong className="num">{money(tb.total_debit)}</strong>
              </Table.Summary.Cell>
              <Table.Summary.Cell index={3} align="end">
                <strong className="num">{money(tb.total_credit)}</strong>
              </Table.Summary.Cell>
              <Table.Summary.Cell index={4} />
            </Table.Summary.Row>
          ) : null
        }
      />
    </Card>
  );
}

type Line = { account?: string; debit?: number | null; credit?: number | null };

function AdjustmentDrawer({ onClose }: { onClose: () => void }) {
  const [form] = Form.useForm();
  const queryClient = useQueryClient();
  const { message } = App.useApp();
  const { closed } = useLock();
  const lines = (Form.useWatch("lines", form) as Line[] | undefined) ?? [];
  const debit = lines.reduce((s, l) => s + n(l?.debit), 0);
  const credit = lines.reduce((s, l) => s + n(l?.credit), 0);
  const balanced = debit > 0 && Math.abs(debit - credit) < 0.0005;
  const save = useMutation({
    mutationFn: (v: { on: Dayjs; memo: string; reference?: string; lines: Line[] }) =>
      unwrap(
        client.POST("/api/v1/admin/accounts/adjustments", {
          body: {
            on: v.on.format("YYYY-MM-DD"),
            memo: v.memo,
            reference: v.reference ?? "",
            lines: v.lines.map((l) => ({
              account: l.account as Schemas["AdjustmentLineRequest"]["account"],
              debit: String(l.debit ?? 0),
              credit: String(l.credit ?? 0),
            })),
          },
        }),
      ),
    onSuccess: () => {
      for (const key of ["journal", "accounts-overview", "trial-balance", "account-ledger"])
        void queryClient.invalidateQueries({ queryKey: [key] });
      void message.success(t("Adjustment saved."));
      onClose();
    },
  });
  return (
    <Drawer
      open
      size="large"
      title={t("Add adjustment")}
      onClose={onClose}
      footer={
        <Flex justify="space-between" align="center" gap={12} wrap>
          <Typography.Text type={balanced ? "success" : "warning"} className="num" aria-live="polite">
            {t("Debits {d} · Credits {c}", { d: money(debit), c: money(credit) })}
            {balanced ? ` · ${t("Balanced")}` : ` · ${t("Not balanced yet")}`}
          </Typography.Text>
          <Button type="primary" disabled={!balanced} loading={save.isPending} onClick={() => form.submit()}>
            {t("Save")}
          </Button>
        </Flex>
      }
    >
      <Typography.Paragraph type="secondary">
        {t(
          "For your accountant's corrections: accruals, depreciation, a bill the owner paid personally. Every line is a debit or a credit, and they must be equal.",
        )}
      </Typography.Paragraph>
      {save.error && (
        <Alert type="error" showIcon title={save.error.message} style={{ marginBottom: 12 }} role="alert" />
      )}
      <Form
        form={form}
        layout="vertical"
        initialValues={{ on: dayjs(), lines: [{}, {}] }}
        onFinish={(v) => save.mutate(v)}
      >
        <Flex gap={12} wrap>
          <Form.Item name="on" label={t("Date")} rules={[{ required: true }]} style={{ minWidth: 180 }}>
            <DatePicker format="D MMM YYYY" disabledDate={closed} style={{ width: "100%" }} />
          </Form.Item>
          <Form.Item name="reference" label={t("Reference (optional)")} style={{ flex: 1, minWidth: 160 }}>
            <Input maxLength={60} />
          </Form.Item>
        </Flex>
        <Form.Item
          name="memo"
          label={t("What it's for")}
          rules={[{ required: true, message: t("Say what it's for.") }]}
        >
          <Input maxLength={200} placeholder={t("e.g. Depreciation of the shop fit-out, November")} />
        </Form.Item>
        <Form.List name="lines">
          {(fields, { add, remove }) => (
            <Flex vertical gap={8}>
              <Flex gap={8} aria-hidden style={{ fontSize: 13, color: "#6B6668" }}>
                <span style={{ flex: 2, minWidth: 220 }}>{t("Account")}</span>
                <span style={{ flex: 1, minWidth: 110 }}>{t("Debit")}</span>
                <span style={{ flex: 1, minWidth: 110 }}>{t("Credit")}</span>
                <span style={{ width: 32 }} />
              </Flex>
              {fields.map((field, i) => (
                <Flex key={field.key} gap={8} align="start" wrap>
                  <Form.Item
                    name={[field.name, "account"]}
                    rules={[{ required: true, message: t("Pick an account.") }]}
                    style={{ flex: 2, minWidth: 220, marginBottom: 0 }}
                  >
                    <Select
                      showSearch
                      optionFilterProp="label"
                      placeholder={t("Account")}
                      aria-label={t("Account of line {n}", { n: i + 1 })}
                      options={ACCOUNT_OPTIONS}
                    />
                  </Form.Item>
                  <Form.Item name={[field.name, "debit"]} style={{ flex: 1, minWidth: 110, marginBottom: 0 }}>
                    <InputNumber
                      min={0}
                      precision={3}
                      placeholder={t("Debit")}
                      aria-label={t("Debit of line {n}", { n: i + 1 })}
                      className="num"
                      style={{ width: "100%" }}
                      onChange={(v) => v && form.setFieldValue(["lines", field.name, "credit"], null)}
                    />
                  </Form.Item>
                  <Form.Item name={[field.name, "credit"]} style={{ flex: 1, minWidth: 110, marginBottom: 0 }}>
                    <InputNumber
                      min={0}
                      precision={3}
                      placeholder={t("Credit")}
                      aria-label={t("Credit of line {n}", { n: i + 1 })}
                      className="num"
                      style={{ width: "100%" }}
                      onChange={(v) => v && form.setFieldValue(["lines", field.name, "debit"], null)}
                    />
                  </Form.Item>
                  <Button
                    type="text"
                    icon={<MinusCircleOutlined aria-hidden />}
                    aria-label={t("Remove line {n}", { n: i + 1 })}
                    disabled={fields.length <= 2}
                    onClick={() => remove(field.name)}
                  />
                </Flex>
              ))}
              <Button type="dashed" icon={<PlusOutlined aria-hidden />} onClick={() => add({})}>
                {t("Add a line")}
              </Button>
            </Flex>
          )}
        </Form.List>
      </Form>
    </Drawer>
  );
}
