import { CheckCircleFilled, DeleteOutlined, DisconnectOutlined, UploadOutlined } from "@ant-design/icons";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Alert,
  App,
  Button,
  Card,
  Col,
  Drawer,
  Empty,
  Flex,
  Form,
  Input,
  InputNumber,
  Modal,
  Popconfirm,
  Radio,
  Row,
  Segmented,
  Select,
  Table,
  Tag,
  Typography,
  Upload,
} from "antd";
import dayjs from "dayjs";
import customParseFormat from "dayjs/plugin/customParseFormat";
import { useState } from "react";

import { client, unwrap, type Schemas } from "../../api";
import { useCan } from "../../auth";
import { day, money } from "../../format";
import { t } from "../../i18n";
import { CATEGORY, Failed, KIND, Kpi, n, type Period } from "../Accounts";
import { SupplierSelect } from "./Spending";

dayjs.extend(customParseFormat);

type Line = Schemas["BankLine"];
type EntryRef = Schemas["EntrySummary"];
type Parsed = { on: string; description: string; amount: number; balance: number | null; reference: string };

const signed = (v: string | number) => (n(v) < 0 ? `−${money(-n(v))}` : `+${money(v)}`);
const what = (e: EntryRef) => `${KIND[e.kind] ?? e.kind} · ${e.memo}${e.ref ? ` · ${e.ref}` : ""}`;

const refresh = (queryClient: ReturnType<typeof useQueryClient>) => {
  for (const key of [
    "bank",
    "accounts-overview",
    "journal",
    "expenses",
    "transfers",
    "suppliers",
    "bills",
    "month-end",
  ])
    void queryClient.invalidateQueries({ queryKey: [key] });
};

/** Bank tab: the statement next to the books, line by line, until every line is matched. */
export function Bank({ period }: { period: Period }) {
  const can = useCan();
  const manage = can("accounts.manage");
  const [show, setShow] = useState<"todo" | "all">("todo");
  const [importing, setImporting] = useState(false);
  const [recording, setRecording] = useState<Line | null>(null);
  const queryClient = useQueryClient();
  const { message } = App.useApp();
  const q = useQuery({
    queryKey: ["bank", period.from, period.to],
    queryFn: () => unwrap(client.GET("/api/v1/admin/accounts/bank", { params: { query: period } })),
    placeholderData: keepPreviousData,
  });
  const match = useMutation({
    mutationFn: ({ id, key }: { id: number; key: string }) =>
      unwrap(
        client.POST("/api/v1/admin/accounts/bank/{line_id}/match", {
          params: { path: { line_id: id } },
          body: { key },
        }),
      ),
    onSuccess: () => {
      refresh(queryClient);
      void message.success(t("Matched."));
    },
    onError: (e) => void message.error(e.message),
  });
  const unmatch = useMutation({
    mutationFn: (id: number) =>
      unwrap(client.DELETE("/api/v1/admin/accounts/bank/{line_id}/match", { params: { path: { line_id: id } } })),
    onSuccess: () => refresh(queryClient),
    onError: (e) => void message.error(e.message),
  });
  const remove = useMutation({
    mutationFn: (id: number) =>
      unwrap(client.DELETE("/api/v1/admin/accounts/bank/{line_id}", { params: { path: { line_id: id } } })),
    onSuccess: () => {
      refresh(queryClient);
      void message.success(t("Statement line removed."));
    },
    onError: (e) => void message.error(e.message),
  });
  const opening = useMutation({
    mutationFn: () => {
      const gap = n(q.data?.summary.opening_gap);
      const value = String(Math.abs(gap));
      const [into, from] = gap > 0 ? ["1000", "3000"] : ["3000", "1000"];
      return unwrap(
        client.POST("/api/v1/admin/accounts/adjustments", {
          body: {
            on: dayjs(q.data?.summary.first_line).subtract(1, "day").format("YYYY-MM-DD"),
            memo: t("Opening bank balance"),
            reference: "",
            lines: [
              { account: into as "1000", debit: value, credit: "0" },
              { account: from as "3000", debit: "0", credit: value },
            ],
          },
        }),
      );
    },
    onSuccess: () => {
      refresh(queryClient);
      void message.success(t("Opening balance recorded."));
    },
    onError: (e) => void message.error(e.message),
  });
  if (q.error) return <Failed error={q.error} retry={() => q.refetch()} />;
  const v = q.data;
  const s = v?.summary;
  const lines = (v?.lines ?? []).filter((l) => show === "all" || !l.matched);
  const others = v?.not_on_statement ?? [];
  return (
    <Flex vertical gap={16}>
      {s && !s.last_line ? (
        <Card>
          <Empty
            image={<UploadOutlined style={{ fontSize: 40, color: "#5A2D4E" }} aria-hidden />}
            description={
              <Flex vertical gap={4} align="center">
                <Typography.Text strong>{t("Check the books against your bank")}</Typography.Text>
                <Typography.Text type="secondary">
                  {t(
                    "Download your statement from online banking as a CSV file and import it. Each line is matched to the books; anything missing is recorded in one click.",
                  )}
                </Typography.Text>
              </Flex>
            }
          >
            {manage && (
              <Button type="primary" icon={<UploadOutlined aria-hidden />} onClick={() => setImporting(true)}>
                {t("Import statement")}
              </Button>
            )}
          </Empty>
        </Card>
      ) : (
        <>
          <Row gutter={[12, 12]}>
            <Col xs={12} lg={6}>
              <Kpi
                label={t("Statement balance")}
                amount={s?.statement_balance ?? 0}
                foot={
                  <Typography.Text type="secondary" style={{ fontSize: 13 }}>
                    {s?.statement_on ? t("on {date}", { date: day(s.statement_on) }) : t("No balance column")}
                  </Typography.Text>
                }
              />
            </Col>
            <Col xs={12} lg={6}>
              <Kpi
                label={t("Bank in the books")}
                amount={s?.books_balance ?? 0}
                foot={
                  <Typography.Text type="secondary" style={{ fontSize: 13 }}>
                    {t("on {date}", { date: day(period.to) })}
                  </Typography.Text>
                }
              />
            </Col>
            <Col xs={12} lg={6}>
              <Card size="small" styles={{ body: { padding: 16 } }} style={{ height: "100%" }}>
                <Typography.Text type="secondary" style={{ fontSize: 13 }}>
                  {t("Lines to match")}
                </Typography.Text>
                <div className="fig" style={{ fontSize: 20, fontWeight: 600, margin: "4px 0 2px" }}>
                  {s?.unmatched_lines ?? "…"}
                </div>
                <Typography.Text type="secondary" style={{ fontSize: 13 }}>
                  {s?.unmatched_lines
                    ? t("{in} in · {out} out", { in: money(s.unmatched_in), out: money(s.unmatched_out) })
                    : t("All matched")}
                </Typography.Text>
              </Card>
            </Col>
            <Col xs={12} lg={6}>
              <Card size="small" styles={{ body: { padding: 16 } }} style={{ height: "100%" }}>
                <Typography.Text type="secondary" style={{ fontSize: 13 }}>
                  {t("Reconciled through")}
                </Typography.Text>
                <div style={{ fontSize: 20, fontWeight: 600, margin: "4px 0 2px" }}>
                  {s?.reconciled_through ? day(s.reconciled_through) : "—"}
                </div>
                <Typography.Text type="secondary" style={{ fontSize: 13 }}>
                  {s?.first_line && s.last_line
                    ? t("Statement {from} to {to}", { from: day(s.first_line), to: day(s.last_line) })
                    : ""}
                </Typography.Text>
              </Card>
            </Col>
          </Row>
          {s && s.opening_gap !== null && Math.abs(n(s.opening_gap)) >= 0.0005 && s.first_line && (
            <Alert
              type="warning"
              showIcon
              title={t("Before {date}, the bank held {bank}; the books show {books}.", {
                date: day(s.first_line),
                bank: money(n(s.statement_opening)),
                books: money(n(s.books_opening)),
              })}
              description={t(
                "Record the difference ({amount}) once as the opening balance: the owner's money the business started with, dated the day before.",
                { amount: money(Math.abs(n(s.opening_gap))) },
              )}
              action={
                manage && (
                  <Button size="small" type="primary" loading={opening.isPending} onClick={() => opening.mutate()}>
                    {t("Record opening balance")}
                  </Button>
                )
              }
            />
          )}
          <Flex justify="space-between" align="center" wrap gap={8}>
            <Segmented
              aria-label={t("Show")}
              value={show}
              onChange={(x) => setShow(x as "todo" | "all")}
              options={[
                { value: "todo", label: t("To match") },
                { value: "all", label: t("All lines") },
              ]}
            />
            {manage && (
              <Button icon={<UploadOutlined aria-hidden />} onClick={() => setImporting(true)}>
                {t("Import statement")}
              </Button>
            )}
          </Flex>
          <Table<Line>
            size="middle"
            rowKey="id"
            loading={q.isPending}
            dataSource={lines}
            pagination={{ pageSize: 30, hideOnSinglePage: true }}
            scroll={{ x: 880 }}
            locale={{
              emptyText: (
                <Empty
                  image={<CheckCircleFilled style={{ fontSize: 40, color: "#1F7A4D" }} aria-hidden />}
                  description={t("Every statement line in this period is matched to the books.")}
                />
              ),
            }}
            columns={[
              { title: t("Date"), width: 120, render: (_, l) => day(l.on) },
              {
                title: t("On the statement"),
                render: (_, l) => (
                  <Flex vertical>
                    <span>{l.description}</span>
                    {l.reference && (
                      <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                        {l.reference}
                      </Typography.Text>
                    )}
                  </Flex>
                ),
              },
              {
                title: t("Amount"),
                align: "end",
                className: "num",
                render: (_, l) => (
                  <span style={{ color: n(l.amount) < 0 ? undefined : "#1F7A4D" }}>{signed(l.amount)}</span>
                ),
              },
              {
                title: t("In the books"),
                render: (_, l) =>
                  l.matched ? (
                    <Flex gap={8} align="center" wrap>
                      <Tag color="success" icon={<CheckCircleFilled aria-hidden />}>
                        {t("Matched")}
                      </Tag>
                      <Typography.Text style={{ fontSize: 13 }}>
                        {what(l.matched)} · {day(l.matched.on)}
                      </Typography.Text>
                      {manage && (
                        <Button
                          size="small"
                          type="text"
                          icon={<DisconnectOutlined aria-hidden />}
                          onClick={() => unmatch.mutate(l.id)}
                        >
                          {t("Unmatch")}
                        </Button>
                      )}
                    </Flex>
                  ) : l.suggestions.length ? (
                    <Flex gap={8} align="center" wrap>
                      <Typography.Text style={{ fontSize: 13 }}>
                        {t("Looks like")}: {what(l.suggestions[0])} · {day(l.suggestions[0].on)}
                      </Typography.Text>
                      {manage && (
                        <Button
                          size="small"
                          type="primary"
                          loading={match.isPending && match.variables?.id === l.id}
                          onClick={() => match.mutate({ id: l.id, key: l.suggestions[0].key })}
                        >
                          {t("Match")}
                        </Button>
                      )}
                    </Flex>
                  ) : manage ? (
                    <Flex gap={8} wrap>
                      <Button size="small" type="primary" onClick={() => setRecording(l)}>
                        {t("Record it")}
                      </Button>
                      {others.some((e) => n(e.amount) === n(l.amount)) && (
                        <Select
                          size="small"
                          placeholder={t("Or match to…")}
                          aria-label={t("Match to a books entry")}
                          style={{ minWidth: 200 }}
                          onChange={(key: string) => match.mutate({ id: l.id, key })}
                          options={others
                            .filter((e) => n(e.amount) === n(l.amount))
                            .map((e) => ({ value: e.key, label: `${day(e.on)} · ${what(e)}` }))}
                        />
                      )}
                    </Flex>
                  ) : (
                    <Tag color="warning">{t("Not in the books")}</Tag>
                  ),
              },
              ...(manage
                ? [
                    {
                      title: <span className="sr-only">{t("Actions")}</span>,
                      width: 56,
                      render: (_: unknown, l: Line) =>
                        l.matched ? null : (
                          <Popconfirm
                            title={t("Remove this statement line?")}
                            description={t("Only for lines imported by mistake.")}
                            okText={t("Remove")}
                            okButtonProps={{ danger: true }}
                            onConfirm={() => remove.mutate(l.id)}
                          >
                            <Button
                              type="text"
                              danger
                              icon={<DeleteOutlined aria-hidden />}
                              aria-label={t("Remove statement line")}
                            />
                          </Popconfirm>
                        ),
                    },
                  ]
                : []),
            ]}
          />
          {others.length > 0 && (
            <Card size="small" title={t("In the books, not on the statement yet · {n}", { n: others.length })}>
              <Typography.Paragraph type="secondary" style={{ fontSize: 13 }}>
                {t(
                  "Money the books say moved through the bank that no statement line matches. Usually it clears on the next statement; if it never does, the entry is wrong.",
                )}
              </Typography.Paragraph>
              <Table<EntryRef>
                size="small"
                rowKey="key"
                pagination={{ pageSize: 10, hideOnSinglePage: true }}
                dataSource={others}
                scroll={{ x: 560 }}
                columns={[
                  { title: t("Date"), render: (_, e) => day(e.on) },
                  { title: t("In the books"), render: (_, e) => what(e) },
                  { title: t("Amount"), align: "end", className: "num", render: (_, e) => signed(e.amount) },
                ]}
              />
            </Card>
          )}
        </>
      )}
      {importing && <ImportStatement onClose={() => setImporting(false)} />}
      {recording && <RecordDrawer line={recording} onClose={() => setRecording(null)} />}
    </Flex>
  );
}

// ------------------------------------------------------------------ importing a statement

/** A bank CSV: quoted fields, comma, semicolon or tab separated (whichever the first line uses most). */
export function parseCsv(text: string): string[][] {
  const first = text.split(/\r?\n/, 1)[0] ?? "";
  const delim = [",", ";", "\t"].sort((a, b) => first.split(b).length - first.split(a).length)[0];
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === delim) {
      row.push(cell);
      cell = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(cell);
      if (row.some((x) => x.trim())) rows.push(row);
      row = [];
      cell = "";
    } else cell += c;
  }
  row.push(cell);
  if (row.some((x) => x.trim())) rows.push(row);
  return rows;
}

/** "1,234.50", "(80.00)", "80.00-", "1.234,50", "QAR 12" -> a number; blank -> null. */
export function parseAmount(raw: string | undefined): number | null {
  let s = (raw ?? "").trim();
  if (!s) return null;
  const negative = /^\(.*\)$/.test(s) || /^-|-$/.test(s) || /\bDR\b/i.test(s);
  s = s.replace(/[^\d.,]/g, "");
  if (!s) return null;
  if (s.includes(",") && s.includes("."))
    s = s.lastIndexOf(",") > s.lastIndexOf(".") ? s.replace(/\./g, "").replace(",", ".") : s.replace(/,/g, "");
  else if (s.includes(",")) s = /,\d{3}$/.test(s) ? s.replace(/,/g, "") : s.replace(",", ".");
  const v = Number(s);
  return Number.isFinite(v) ? (negative ? -v : v) : null;
}

const DATE_FORMATS = [
  "YYYY-MM-DD",
  "DD/MM/YYYY",
  "D/M/YYYY",
  "MM/DD/YYYY",
  "DD-MM-YYYY",
  "DD.MM.YYYY",
  "DD MMM YYYY",
  "D MMM YYYY",
  "DD-MMM-YYYY",
];
const guess = (headers: string[], re: RegExp) => {
  const i = headers.findIndex((h) => re.test(h));
  return i >= 0 ? i : undefined;
};

function ImportStatement({ onClose }: { onClose: () => void }) {
  const queryClient = useQueryClient();
  const { message } = App.useApp();
  const [rows, setRows] = useState<string[][] | null>(null);
  const [map, setMap] = useState<Record<string, number | undefined>>({});
  const [mode, setMode] = useState<"one" | "two">("one");
  const [format, setFormat] = useState<string>("DD/MM/YYYY");
  const headers = rows?.[0] ?? [];
  const body = rows?.slice(1) ?? [];
  const read = async (file: File) => {
    const all = parseCsv(await file.text());
    if (all.length < 2) return void message.error(t("That file has no lines. Pick the CSV statement from your bank."));
    const h = all[0].map((x) => x.trim().toLowerCase());
    const next = {
      on: guess(h, /date/),
      description: guess(h, /desc|detail|narrat|particular|memo|transaction/),
      amount: guess(h, /^amount|amount$/),
      out: guess(h, /debit|withdraw|money out|paid out/),
      in: guess(h, /credit|deposit|money in|paid in/),
      balance: guess(h, /balance/),
      reference: guess(h, /ref/),
    };
    setMap(next);
    setMode(next.amount === undefined && next.out !== undefined && next.in !== undefined ? "two" : "one");
    const sample = all
      .slice(1, 30)
      .map((r) => (r[next.on ?? 0] ?? "").trim())
      .filter(Boolean);
    setFormat(DATE_FORMATS.find((f) => sample.every((d) => dayjs(d, f, true).isValid())) ?? "DD/MM/YYYY");
    setRows(all);
  };
  const cell = (r: string[], key: string) => (map[key] === undefined ? "" : (r[map[key] as number] ?? "").trim());
  const parsed: (Parsed | null)[] = body.map((r) => {
    const when = dayjs(cell(r, "on"), format, true);
    const amount =
      mode === "one"
        ? parseAmount(cell(r, "amount"))
        : (parseAmount(cell(r, "in")) ?? 0) - Math.abs(parseAmount(cell(r, "out")) ?? 0);
    const description = cell(r, "description").slice(0, 255);
    if (!when.isValid() || !amount || !description) return null;
    return {
      on: when.format("YYYY-MM-DD"),
      description,
      amount: Math.round(amount * 1000) / 1000,
      balance: parseAmount(cell(r, "balance")),
      reference: cell(r, "reference").slice(0, 120),
    };
  });
  const good = parsed.filter((p): p is Parsed => p !== null);
  const save = useMutation({
    mutationFn: () =>
      unwrap(
        client.POST("/api/v1/admin/accounts/bank/import", {
          body: {
            lines: good.map((p) => ({
              ...p,
              amount: String(p.amount),
              balance: p.balance === null ? null : String(p.balance),
            })),
          },
        }),
      ),
    onSuccess: (r) => {
      refresh(queryClient);
      void message.success(
        r.skipped
          ? t("{added} lines added; {skipped} were already imported.", { added: r.added, skipped: r.skipped })
          : t("{added} lines added.", { added: r.added }),
      );
      onClose();
    },
  });
  const pick = (key: string, label: string, optional = false) => (
    <Form.Item label={label} style={{ marginBottom: 8, minWidth: 170, flex: 1 }}>
      <Select
        allowClear={optional}
        value={map[key]}
        onChange={(v) => setMap({ ...map, [key]: v })}
        placeholder={optional ? t("Not in this file") : t("Pick a column")}
        options={headers.map((h, i) => ({ value: i, label: h || t("Column {n}", { n: i + 1 }) }))}
      />
    </Form.Item>
  );
  return (
    <Modal
      open
      width={880}
      title={t("Import bank statement")}
      onCancel={onClose}
      okText={good.length ? t("Import {n} lines", { n: good.length }) : t("Import")}
      okButtonProps={{ disabled: !good.length || good.length > 5000, loading: save.isPending }}
      onOk={() => save.mutate()}
    >
      {save.error && (
        <Alert type="error" showIcon title={save.error.message} style={{ marginBottom: 12 }} role="alert" />
      )}
      {!rows ? (
        <Flex vertical gap={12}>
          <Typography.Paragraph type="secondary" style={{ margin: 0 }}>
            {t(
              "In your online banking, download the account statement as CSV (Excel files: save as CSV first). Importing the same statement again is harmless: lines already in are skipped.",
            )}
          </Typography.Paragraph>
          <Upload
            accept=".csv,text/csv"
            showUploadList={false}
            beforeUpload={(file) => {
              void read(file);
              return false;
            }}
          >
            <Button type="primary" icon={<UploadOutlined aria-hidden />}>
              {t("Choose CSV file")}
            </Button>
          </Upload>
        </Flex>
      ) : (
        <Flex vertical gap={12}>
          <Typography.Text type="secondary">
            {t("We matched the columns we could. Check them, then the preview below.")}
          </Typography.Text>
          <Flex gap={12} wrap>
            {pick("on", t("Date"))}
            <Form.Item label={t("Date format")} style={{ marginBottom: 8, minWidth: 170, flex: 1 }}>
              <Select value={format} onChange={setFormat} options={DATE_FORMATS.map((f) => ({ value: f, label: f }))} />
            </Form.Item>
            {pick("description", t("Description"))}
          </Flex>
          <Radio.Group
            value={mode}
            onChange={(e) => setMode(e.target.value)}
            options={[
              { value: "one", label: t("One amount column (+ in, − out)") },
              { value: "two", label: t("Separate money in and money out columns") },
            ]}
          />
          <Flex gap={12} wrap>
            {mode === "one" ? (
              pick("amount", t("Amount"))
            ) : (
              <>
                {pick("in", t("Money in"))}
                {pick("out", t("Money out"))}
              </>
            )}
            {pick("balance", t("Balance"), true)}
            {pick("reference", t("Reference"), true)}
          </Flex>
          <Alert
            type={good.length === body.length ? "success" : "warning"}
            showIcon
            title={t("{good} of {all} lines read correctly.", { good: good.length, all: body.length })}
            description={
              good.length < body.length
                ? t("Lines without a date, an amount or a description are left out. Check the columns and date format.")
                : undefined
            }
          />
          <Table<Parsed>
            size="small"
            rowKey={(p) => `${p.on}-${p.amount}-${p.description}-${p.balance}`}
            pagination={false}
            dataSource={good.slice(0, 6)}
            scroll={{ x: 600 }}
            columns={[
              { title: t("Date"), render: (_, p) => day(p.on) },
              { title: t("Description"), dataIndex: "description" },
              { title: t("Amount"), align: "end", className: "num", render: (_, p) => signed(p.amount) },
              {
                title: t("Balance"),
                align: "end",
                className: "num",
                render: (_, p) => (p.balance === null ? "—" : money(p.balance)),
              },
            ]}
          />
        </Flex>
      )}
    </Modal>
  );
}

// ------------------------------------------------------------------ recording a line

const AS_IN = ["owner_in", "gateway_payout", "other_income"] as const;
const AS_OUT = ["expense", "supplier_payment", "owner_out"] as const;

function RecordDrawer({ line, onClose }: { line: Line; onClose: () => void }) {
  const [form] = Form.useForm();
  const queryClient = useQueryClient();
  const { message } = App.useApp();
  const incoming = n(line.amount) > 0;
  const as = (Form.useWatch("record_as", form) as string | undefined) ?? (incoming ? "owner_in" : "expense");
  const LABEL: Record<string, string> = {
    expense: t("A cost (expense)"),
    supplier_payment: t("Paying a supplier"),
    owner_out: t("The owner took money out"),
    owner_in: t("The owner put money in"),
    gateway_payout: t("Card gateway payout"),
    other_income: t("Other income (e.g. bank interest)"),
  };
  const save = useMutation({
    mutationFn: (v: Record<string, unknown>) =>
      unwrap(
        client.POST("/api/v1/admin/accounts/bank/{line_id}/record", {
          params: { path: { line_id: line.id } },
          body: {
            record_as: v.record_as as Schemas["RecordInputRequest"]["record_as"],
            category: v.category as Schemas["RecordInputRequest"]["category"],
            description: (v.description as string) ?? "",
            supplier_id: (v.supplier_id as number | undefined) ?? null,
            fee: v.fee === undefined || v.fee === null ? "0" : String(v.fee),
          },
        }),
      ),
    onSuccess: () => {
      refresh(queryClient);
      void message.success(t("Recorded and matched."));
      onClose();
    },
    onError: (e) => form.setFields(Object.entries(e.fields).map(([name, text]) => ({ name, errors: [text] }))),
  });
  return (
    <Drawer
      open
      title={t("Record this statement line")}
      onClose={onClose}
      footer={
        <Flex justify="end">
          <Button type="primary" loading={save.isPending} onClick={() => form.submit()}>
            {t("Record and match")}
          </Button>
        </Flex>
      }
    >
      <Card size="small" style={{ marginBottom: 16 }}>
        <Flex justify="space-between" gap={12}>
          <span>
            {day(line.on)} · {line.description}
          </span>
          <strong className="num">{signed(line.amount)}</strong>
        </Flex>
      </Card>
      {save.error && !Object.keys(save.error.fields).length && (
        <Alert type="error" showIcon title={save.error.message} style={{ marginBottom: 12 }} role="alert" />
      )}
      <Form
        form={form}
        layout="vertical"
        initialValues={{
          record_as: incoming ? "owner_in" : "expense",
          category: "other",
          description: line.description,
        }}
        onFinish={(v) => save.mutate(v)}
      >
        <Form.Item name="record_as" label={t("What was it?")}>
          <Radio.Group
            style={{ display: "flex", flexDirection: "column", gap: 8 }}
            options={(incoming ? AS_IN : AS_OUT).map((value) => ({ value, label: LABEL[value] }))}
          />
        </Form.Item>
        {as === "expense" && (
          <Form.Item name="category" label={t("Category")} rules={[{ required: true }]}>
            <Select options={Object.entries(CATEGORY).map(([value, label]) => ({ value, label }))} />
          </Form.Item>
        )}
        {as === "supplier_payment" && (
          <Form.Item
            name="supplier_id"
            label={t("Supplier")}
            rules={[{ required: true, message: t("Pick a supplier.") }]}
          >
            <SupplierSelect />
          </Form.Item>
        )}
        {as === "gateway_payout" && (
          <Form.Item
            name="fee"
            label={t("Gateway fee kept (QAR)")}
            extra={t("What the gateway kept from this payout, if you know it.")}
          >
            <InputNumber min={0} precision={3} style={{ width: "100%" }} className="num" />
          </Form.Item>
        )}
        <Form.Item name="description" label={t("Description")}>
          <Input maxLength={200} />
        </Form.Item>
      </Form>
    </Drawer>
  );
}
