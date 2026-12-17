import {
  CheckCircleOutlined,
  ClockCircleOutlined,
  DeleteOutlined,
  EditOutlined,
  ExclamationCircleOutlined,
  PlusOutlined,
} from "@ant-design/icons";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Alert,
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
  Row,
  Segmented,
  Select,
  Switch,
  Table,
  Tag,
  Typography,
} from "antd";
import dayjs, { type Dayjs } from "dayjs";
import { useState, type ReactNode } from "react";

import { client, unwrap, type Schemas } from "../../api";
import { useCan } from "../../auth";
import { CURRENCIES, day, money } from "../../format";
import { t } from "../../i18n";
import { CampaignField, CATEGORY, Expenses, Failed, Kpi, n, useLock, type Period } from "../Accounts";
import { ImageUpload } from "../Media";

type Bill = Schemas["Bill"];
type SupplierRow = Schemas["SupplierRow"];

const STATUS: Record<string, { label: string; color: string; icon: ReactNode }> = {
  unpaid: { label: t("To pay"), color: "default", icon: <ClockCircleOutlined aria-hidden /> },
  part_paid: { label: t("Part paid"), color: "processing", icon: <ClockCircleOutlined aria-hidden /> },
  overdue: { label: t("Overdue"), color: "error", icon: <ExclamationCircleOutlined aria-hidden /> },
  paid: { label: t("Paid"), color: "success", icon: <CheckCircleOutlined aria-hidden /> },
};

const refresh = (queryClient: ReturnType<typeof useQueryClient>) => {
  for (const key of ["bills", "suppliers", "supplier", "accounts-overview", "journal", "bank", "trial-balance"])
    void queryClient.invalidateQueries({ queryKey: [key] });
};

/** Bills and expenses tab: costs paid on the spot, bills to pay later, and who the shop owes. */
export function Spending({ period }: { period: Period }) {
  const [view, setView] = useState<"expenses" | "bills" | "suppliers">("expenses");
  return (
    <Flex vertical gap={16}>
      <Segmented
        aria-label={t("View")}
        value={view}
        onChange={(v) => setView(v as typeof view)}
        options={[
          { value: "expenses", label: t("Paid expenses") },
          { value: "bills", label: t("Bills to pay") },
          { value: "suppliers", label: t("Suppliers") },
        ]}
        style={{ alignSelf: "flex-start" }}
      />
      {view === "expenses" ? <Expenses period={period} /> : view === "bills" ? <Bills /> : <Suppliers />}
    </Flex>
  );
}

function useSuppliers() {
  return useQuery({
    queryKey: ["suppliers"],
    queryFn: () => unwrap(client.GET("/api/v1/admin/accounts/suppliers")),
  });
}

// ------------------------------------------------------------------ bills

function Bills() {
  const can = useCan();
  const manage = can("accounts.manage");
  const [status, setStatus] = useState<"open" | "all">("open");
  const [editing, setEditing] = useState<Bill | "new" | null>(null);
  const [paying, setPaying] = useState<Bill | null>(null);
  const queryClient = useQueryClient();
  const { message } = App.useApp();
  const q = useQuery({
    queryKey: ["bills", status],
    queryFn: () => unwrap(client.GET("/api/v1/admin/accounts/bills", { params: { query: { status } } })),
  });
  const remove = useMutation({
    mutationFn: (id: number) =>
      unwrap(client.DELETE("/api/v1/admin/accounts/bills/{bill_id}", { params: { path: { bill_id: id } } })),
    onSuccess: () => {
      refresh(queryClient);
      void message.success(t("Bill deleted."));
    },
    onError: (e) => void message.error(e.message),
  });
  if (q.error) return <Failed error={q.error} retry={() => q.refetch()} />;
  const bills = q.data ?? [];
  const left = (b: Bill) => n(b.amount) - n(b.paid);
  const open = bills.filter((b) => b.status !== "paid");
  const toPay = open.reduce((s, b) => s + left(b), 0);
  const overdue = open.filter((b) => b.status === "overdue").reduce((s, b) => s + left(b), 0);
  const soon = open
    .filter((b) => b.status !== "overdue" && b.due_date && dayjs(b.due_date).diff(dayjs(), "day") <= 7)
    .reduce((s, b) => s + left(b), 0);
  return (
    <Flex vertical gap={16}>
      <Row gutter={[12, 12]}>
        <Col xs={24} sm={8}>
          <Kpi
            label={t("To pay")}
            amount={toPay}
            foot={<Typography.Text type="secondary">{t("Open bills: {n}", { n: open.length })}</Typography.Text>}
          />
        </Col>
        <Col xs={12} sm={8}>
          <Kpi label={t("Overdue")} amount={overdue} />
        </Col>
        <Col xs={12} sm={8}>
          <Kpi label={t("Due in the next 7 days")} amount={soon} />
        </Col>
      </Row>
      <Flex justify="space-between" align="center" wrap gap={8}>
        <Segmented
          aria-label={t("Show")}
          value={status}
          onChange={(v) => setStatus(v as "open" | "all")}
          options={[
            { value: "open", label: t("Not paid yet") },
            { value: "all", label: t("All bills") },
          ]}
        />
        {manage && (
          <Button type="primary" icon={<PlusOutlined aria-hidden />} onClick={() => setEditing("new")}>
            {t("Add bill")}
          </Button>
        )}
      </Flex>
      <Table<Bill>
        size="middle"
        rowKey="id"
        loading={q.isPending}
        dataSource={bills}
        pagination={{ pageSize: 25, hideOnSinglePage: true }}
        scroll={{ x: 820 }}
        locale={{
          emptyText: (
            <Empty
              description={
                status === "open"
                  ? t("No bills waiting to be paid.")
                  : t("No bills yet. Add rent, ads or any invoice you'll pay later.")
              }
            />
          ),
        }}
        columns={[
          { title: t("Due"), width: 120, render: (_, b) => (b.due_date ? day(b.due_date) : "—") },
          {
            title: t("Supplier"),
            render: (_, b) => (
              <Flex vertical>
                <span>{b.supplier_name}</span>
                <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                  {[b.bill_number, day(b.bill_date)].filter(Boolean).join(" · ")}
                </Typography.Text>
              </Flex>
            ),
          },
          {
            title: t("What for"),
            render: (_, b) => (
              <>
                {b.description} <Tag>{CATEGORY[b.category] ?? b.category}</Tag>
                {b.campaign && <Tag>{b.campaign}</Tag>}
              </>
            ),
          },
          { title: t("Amount"), align: "end", className: "num", render: (_, b) => money(b.amount) },
          { title: t("Left to pay"), align: "end", className: "num", render: (_, b) => money(left(b)) },
          {
            title: t("Status"),
            render: (_, b) => (
              <Tag color={STATUS[b.status].color} icon={STATUS[b.status].icon}>
                {STATUS[b.status].label}
              </Tag>
            ),
          },
          ...(manage
            ? [
                {
                  title: <span className="sr-only">{t("Actions")}</span>,
                  width: 170,
                  render: (_: unknown, b: Bill) => (
                    <Flex gap={4} justify="end">
                      {b.status !== "paid" && (
                        <Button size="small" onClick={() => setPaying(b)}>
                          {t("Pay")}
                        </Button>
                      )}
                      <Button
                        type="text"
                        icon={<EditOutlined aria-hidden />}
                        aria-label={t("Edit bill")}
                        onClick={() => setEditing(b)}
                      />
                      <Popconfirm
                        title={t("Delete this bill?")}
                        okText={t("Delete")}
                        okButtonProps={{ danger: true }}
                        onConfirm={() => remove.mutate(b.id)}
                      >
                        <Button
                          type="text"
                          danger
                          icon={<DeleteOutlined aria-hidden />}
                          aria-label={t("Delete bill")}
                        />
                      </Popconfirm>
                    </Flex>
                  ),
                },
              ]
            : []),
        ]}
      />
      {editing && <BillDrawer bill={editing === "new" ? null : editing} onClose={() => setEditing(null)} />}
      {paying && <PayDrawer supplierId={paying.supplier_id} bill={paying} onClose={() => setPaying(null)} />}
    </Flex>
  );
}

/** Supplier picker with "add a supplier" right there, so a new landlord doesn't send staff to another screen. */
export function SupplierSelect({ value, onChange }: { value?: number; onChange?: (v: number) => void }) {
  const suppliers = useSuppliers();
  const [adding, setAdding] = useState(false);
  return (
    <Flex gap={8}>
      <Select
        showSearch
        optionFilterProp="label"
        value={value}
        onChange={onChange}
        loading={suppliers.isPending}
        placeholder={t("Pick a supplier")}
        options={(suppliers.data ?? []).filter((s) => s.is_active).map((s) => ({ value: s.id, label: s.name }))}
        style={{ flex: 1, minWidth: 0 }}
      />
      <Button icon={<PlusOutlined aria-hidden />} onClick={() => setAdding(true)}>
        {t("New")}
      </Button>
      {adding && (
        <SupplierDrawer
          supplier={null}
          onClose={(made) => {
            setAdding(false);
            if (made) onChange?.(made);
          }}
        />
      )}
    </Flex>
  );
}

function BillDrawer({ bill, onClose }: { bill: Bill | null; onClose: () => void }) {
  const [form] = Form.useForm();
  const queryClient = useQueryClient();
  const { message } = App.useApp();
  const { closed } = useLock();
  const receipt = Form.useWatch("receipt_url", form) as string | undefined;
  const save = useMutation({
    mutationFn: (v: Record<string, unknown>) => {
      const body = {
        supplier_id: v.supplier_id as number,
        bill_number: (v.bill_number as string) ?? "",
        bill_date: (v.bill_date as Dayjs).format("YYYY-MM-DD"),
        due_date: v.due_date ? (v.due_date as Dayjs).format("YYYY-MM-DD") : null,
        category: v.category as Schemas["BillRequest"]["category"],
        description: v.description as string,
        amount: String(v.amount),
        receipt_url: (v.receipt_url as string) ?? "",
        campaign: (v.campaign as string) ?? "",
      };
      return bill
        ? unwrap(client.PUT("/api/v1/admin/accounts/bills/{bill_id}", { params: { path: { bill_id: bill.id } }, body }))
        : unwrap(client.POST("/api/v1/admin/accounts/bills", { body }));
    },
    onSuccess: () => {
      refresh(queryClient);
      void message.success(t("Bill saved."));
      onClose();
    },
    onError: (e) => form.setFields(Object.entries(e.fields).map(([name, text]) => ({ name, errors: [text] }))),
  });
  return (
    <Drawer
      open
      title={bill ? t("Edit bill") : t("Add bill")}
      onClose={onClose}
      footer={
        <Flex justify="end">
          <Button type="primary" loading={save.isPending} onClick={() => form.submit()}>
            {t("Save")}
          </Button>
        </Flex>
      }
    >
      <Typography.Paragraph type="secondary">
        {t(
          "A bill is a cost on its date and owed until paid. Stock invoices aren't bills: enter the cost on Receive stock.",
        )}
      </Typography.Paragraph>
      {save.error && !Object.keys(save.error.fields).length && (
        <Alert type="error" showIcon title={save.error.message} style={{ marginBottom: 12 }} role="alert" />
      )}
      <Form
        form={form}
        layout="vertical"
        initialValues={
          bill
            ? {
                ...bill,
                bill_date: dayjs(bill.bill_date),
                due_date: bill.due_date ? dayjs(bill.due_date) : null,
                amount: n(bill.amount),
              }
            : { bill_date: dayjs(), due_date: dayjs().add(30, "day"), category: "other" }
        }
        onFinish={(v) => save.mutate(v)}
      >
        <Form.Item
          name="supplier_id"
          label={t("Supplier")}
          rules={[{ required: true, message: t("Pick a supplier.") }]}
        >
          <SupplierSelect />
        </Form.Item>
        <Flex gap={12} wrap>
          <Form.Item
            name="bill_date"
            label={t("Bill date")}
            rules={[{ required: true }]}
            style={{ flex: 1, minWidth: 150 }}
          >
            <DatePicker format="D MMM YYYY" disabledDate={closed} style={{ width: "100%" }} />
          </Form.Item>
          <Form.Item name="due_date" label={t("Due date")} style={{ flex: 1, minWidth: 150 }}>
            <DatePicker format="D MMM YYYY" style={{ width: "100%" }} />
          </Form.Item>
        </Flex>
        <Form.Item name="bill_number" label={t("Bill or invoice number")}>
          <Input maxLength={60} />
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
          <Input maxLength={200} placeholder={t("e.g. December rent")} />
        </Form.Item>
        <Form.Item
          name="amount"
          label={t("Amount (QAR)")}
          rules={[{ required: true, message: t("Enter the amount.") }]}
        >
          <InputNumber min={0.001} step={1} precision={3} style={{ width: "100%" }} className="num" />
        </Form.Item>
        <Form.Item name="receipt_url" label={t("Copy of the bill (optional)")}>
          <Input dir="ltr" placeholder="https://" />
        </Form.Item>
        <Flex gap={8} align="center" style={{ marginTop: -12 }}>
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

function PayDrawer({ supplierId, bill, onClose }: { supplierId: number; bill: Bill | null; onClose: () => void }) {
  const [form] = Form.useForm();
  const queryClient = useQueryClient();
  const { message } = App.useApp();
  const { closed } = useLock();
  const open = useQuery({
    queryKey: ["bills", "open", supplierId],
    queryFn: () =>
      unwrap(
        client.GET("/api/v1/admin/accounts/bills", { params: { query: { status: "open", supplier: supplierId } } }),
      ),
  });
  const billId = Form.useWatch("bill_id", form) as number | undefined;
  const chosen = (open.data ?? []).find((b) => b.id === billId) ?? (bill && bill.id === billId ? bill : null);
  const left = chosen ? n(chosen.amount) - n(chosen.paid) : null;
  const save = useMutation({
    mutationFn: (v: Record<string, unknown>) =>
      unwrap(
        client.POST("/api/v1/admin/accounts/supplier-payments", {
          body: {
            supplier_id: supplierId,
            bill_id: (v.bill_id as number | undefined) ?? null,
            paid_on: (v.paid_on as Dayjs).format("YYYY-MM-DD"),
            amount: String(v.amount),
            paid_from: v.paid_from as "bank" | "cash",
            reference: (v.reference as string) ?? "",
            note: (v.note as string) ?? "",
          },
        }),
      ),
    onSuccess: () => {
      refresh(queryClient);
      void message.success(t("Payment recorded."));
      onClose();
    },
    onError: (e) => form.setFields(Object.entries(e.fields).map(([name, text]) => ({ name, errors: [text] }))),
  });
  return (
    <Drawer
      open
      title={bill ? t("Pay {name}", { name: bill.supplier_name }) : t("Record a payment")}
      onClose={onClose}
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
      <Form
        form={form}
        layout="vertical"
        initialValues={{
          bill_id: bill?.id,
          paid_on: dayjs(),
          paid_from: "bank",
          amount: bill ? n(bill.amount) - n(bill.paid) : undefined,
        }}
        onFinish={(v) => save.mutate(v)}
      >
        <Form.Item
          name="bill_id"
          label={t("For which bill")}
          extra={t("Leave empty for a payment on account, e.g. for stock deliveries.")}
        >
          <Select
            allowClear
            placeholder={t("On account (no bill)")}
            loading={open.isPending}
            options={(open.data ?? []).map((b) => ({
              value: b.id,
              label: `${b.bill_number || b.description} · ${t("{amount} left", { amount: money(n(b.amount) - n(b.paid)) })}`,
            }))}
            onChange={(id) => {
              const b = (open.data ?? []).find((x) => x.id === id);
              if (b) form.setFieldValue("amount", n(b.amount) - n(b.paid));
            }}
          />
        </Form.Item>
        <Form.Item name="paid_on" label={t("Date paid")} rules={[{ required: true }]}>
          <DatePicker format="D MMM YYYY" disabledDate={closed} style={{ width: "100%" }} />
        </Form.Item>
        <Form.Item
          name="amount"
          label={t("Amount (QAR)")}
          rules={[{ required: true, message: t("Enter the amount.") }]}
          extra={left !== null ? t("{amount} left on this bill.", { amount: money(left) }) : undefined}
        >
          <InputNumber
            min={0.001}
            max={left ?? undefined}
            step={1}
            precision={3}
            style={{ width: "100%" }}
            className="num"
          />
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
        <Form.Item name="reference" label={t("Reference")} extra={t("e.g. the bank transfer number")}>
          <Input maxLength={120} />
        </Form.Item>
        <Form.Item name="note" label={t("Note")}>
          <Input maxLength={255} />
        </Form.Item>
      </Form>
    </Drawer>
  );
}

// ------------------------------------------------------------------ suppliers

function Suppliers() {
  const can = useCan();
  const manage = can("accounts.manage");
  const q = useSuppliers();
  const [editing, setEditing] = useState<SupplierRow | "new" | null>(null);
  const [viewing, setViewing] = useState<number | null>(null);
  const [paying, setPaying] = useState<number | null>(null);
  if (q.error) return <Failed error={q.error} retry={() => q.refetch()} />;
  const rows = q.data ?? [];
  const owed = rows.reduce((s, r) => s + n(r.owed), 0);
  return (
    <Flex vertical gap={16}>
      <Flex justify="space-between" align="center" wrap gap={12}>
        <div>
          <Typography.Text type="secondary">{t("Owed to suppliers")}</Typography.Text>
          <div className="fig" style={{ fontSize: 24, fontWeight: 600 }}>
            {money(owed)}
          </div>
        </div>
        {manage && (
          <Button type="primary" icon={<PlusOutlined aria-hidden />} onClick={() => setEditing("new")}>
            {t("Add supplier")}
          </Button>
        )}
      </Flex>
      <Table<SupplierRow>
        size="middle"
        rowKey="id"
        loading={q.isPending}
        dataSource={rows}
        pagination={{ pageSize: 25, hideOnSinglePage: true }}
        scroll={{ x: 820 }}
        onRow={(r) => ({ onClick: () => setViewing(r.id), style: { cursor: "pointer" } })}
        locale={{
          emptyText: (
            <Empty description={t("No suppliers yet. Add your product suppliers and anyone who sends you bills.")} />
          ),
        }}
        columns={[
          {
            title: t("Supplier"),
            render: (_, r) => (
              <Flex vertical>
                <span>
                  {r.name} {!r.is_active && <Tag>{t("Not in use")}</Tag>}
                </span>
                {r.contact && (
                  <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                    {r.contact}
                  </Typography.Text>
                )}
              </Flex>
            ),
          },
          { title: t("Stock received"), align: "end", className: "num", render: (_, r) => money(r.stock_received) },
          { title: t("Bills"), align: "end", className: "num", render: (_, r) => money(r.billed) },
          { title: t("Paid"), align: "end", className: "num", render: (_, r) => money(r.paid) },
          {
            title: t("Owed"),
            align: "end",
            className: "num",
            render: (_, r) => (
              <Flex vertical align="end">
                <strong>{money(r.owed)}</strong>
                {n(r.overdue) > 0 && (
                  <Typography.Text type="danger" style={{ fontSize: 12 }}>
                    {t("{amount} overdue", { amount: money(r.overdue) })}
                  </Typography.Text>
                )}
              </Flex>
            ),
          },
          ...(manage
            ? [
                {
                  title: <span className="sr-only">{t("Actions")}</span>,
                  width: 130,
                  render: (_: unknown, r: SupplierRow) => (
                    <Flex gap={4} justify="end" onClick={(e) => e.stopPropagation()}>
                      <Button size="small" onClick={() => setPaying(r.id)}>
                        {t("Pay")}
                      </Button>
                      <Button
                        type="text"
                        icon={<EditOutlined aria-hidden />}
                        aria-label={t("Edit supplier")}
                        onClick={() => setEditing(r)}
                      />
                    </Flex>
                  ),
                },
              ]
            : []),
        ]}
      />
      {editing && <SupplierDrawer supplier={editing === "new" ? null : editing} onClose={() => setEditing(null)} />}
      {viewing !== null && <Statement id={viewing} onClose={() => setViewing(null)} />}
      {paying !== null && <PayDrawer supplierId={paying} bill={null} onClose={() => setPaying(null)} />}
    </Flex>
  );
}

function SupplierDrawer({ supplier, onClose }: { supplier: SupplierRow | null; onClose: (made?: number) => void }) {
  const [form] = Form.useForm();
  const queryClient = useQueryClient();
  const { message } = App.useApp();
  const save = useMutation({
    mutationFn: (v: Schemas["SupplierRequest"]) =>
      supplier
        ? unwrap(
            client.PUT("/api/v1/admin/accounts/suppliers/{supplier_id}", {
              params: { path: { supplier_id: supplier.id } },
              body: v,
            }),
          )
        : unwrap(client.POST("/api/v1/admin/accounts/suppliers", { body: v })),
    onSuccess: (made) => {
      void queryClient.invalidateQueries({ queryKey: ["suppliers"] });
      void queryClient.invalidateQueries({ queryKey: ["supplier-names"] });
      void message.success(t("Supplier saved."));
      onClose(made.id);
    },
    onError: (e) => form.setFields(Object.entries(e.fields).map(([name, text]) => ({ name, errors: [text] }))),
  });
  return (
    <Drawer
      open
      title={supplier ? t("Edit supplier") : t("Add supplier")}
      onClose={() => onClose()}
      footer={
        <Flex justify="end">
          <Button type="primary" loading={save.isPending} onClick={() => form.submit()}>
            {t("Save")}
          </Button>
        </Flex>
      }
    >
      <Form
        form={form}
        layout="vertical"
        initialValues={supplier ?? { is_active: true, currency_code: "QAR" }}
        onFinish={(v) =>
          save.mutate({
            name: v.name,
            contact: v.contact ?? "",
            note: v.note ?? "",
            is_active: v.is_active,
            currency_code: v.currency_code ?? "QAR",
          })
        }
      >
        <Form.Item name="name" label={t("Name")} rules={[{ required: true, message: t("Enter the supplier's name.") }]}>
          <Input maxLength={120} />
        </Form.Item>
        <Form.Item name="contact" label={t("Phone or email (optional)")}>
          <Input maxLength={200} />
        </Form.Item>
        <Form.Item name="note" label={t("Note")}>
          <Input maxLength={255} />
        </Form.Item>
        <Form.Item
          name="currency_code"
          label={t("Bills stock in")}
          extra={t("Purchase orders use this currency; deliveries are valued in QAR at the order's exchange rate.")}
        >
          <Select showSearch options={CURRENCIES.map((c) => ({ value: c, label: c }))} />
        </Form.Item>
        <Form.Item
          name="is_active"
          label={t("In use")}
          valuePropName="checked"
          extra={t("Switched off, it's hidden from pickers but keeps its history.")}
        >
          <Switch />
        </Form.Item>
      </Form>
    </Drawer>
  );
}

function Statement({ id, onClose }: { id: number; onClose: () => void }) {
  const q = useQuery({
    queryKey: ["supplier", id],
    queryFn: () =>
      unwrap(client.GET("/api/v1/admin/accounts/suppliers/{supplier_id}", { params: { path: { supplier_id: id } } })),
  });
  const KIND: Record<string, string> = { stock: t("Stock delivered"), bill: t("Bill"), payment: t("Payment") };
  const s = q.data?.supplier;
  return (
    <Drawer open size="large" title={s?.name ?? t("Supplier")} onClose={onClose}>
      {q.error && <Alert type="error" showIcon title={q.error.message} role="alert" />}
      {s && (
        <Flex vertical gap={16}>
          <Card size="small">
            <Flex justify="space-between" wrap gap={12}>
              <span>
                <Typography.Text type="secondary">{t("Owed now")}</Typography.Text>{" "}
                <strong className="num">{money(s.owed)}</strong>
              </span>
              {n(s.overdue) > 0 && (
                <Typography.Text type="danger">{t("{amount} overdue", { amount: money(s.overdue) })}</Typography.Text>
              )}
              {s.contact && <Typography.Text type="secondary">{s.contact}</Typography.Text>}
            </Flex>
          </Card>
          <Table<Schemas["StatementLine"]>
            size="small"
            rowKey={(r) => `${r.on}-${r.kind}-${r.ref}-${r.amount}`}
            pagination={false}
            dataSource={q.data?.statement}
            scroll={{ x: 560 }}
            locale={{ emptyText: <Empty description={t("Nothing with this supplier yet.")} /> }}
            columns={[
              { title: t("Date"), render: (_, r) => day(r.on) },
              { title: t("What"), render: (_, r) => <Tag>{KIND[r.kind]}</Tag> },
              { title: t("Reference"), render: (_, r) => r.ref || r.memo || "—" },
              {
                title: t("Amount"),
                align: "end",
                className: "num",
                render: (_, r) => (n(r.amount) < 0 ? `−${money(-n(r.amount))}` : money(r.amount)),
              },
              {
                title: t("Owed after"),
                align: "end",
                className: "num",
                render: (_, r) => <strong>{money(r.balance)}</strong>,
              },
            ]}
          />
        </Flex>
      )}
    </Drawer>
  );
}
