import {
  CopyOutlined,
  DeleteOutlined,
  EditOutlined,
  InboxOutlined,
  PlusOutlined,
  PrinterOutlined,
  SendOutlined,
  ShoppingCartOutlined,
} from "@ant-design/icons";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Alert,
  App,
  Breadcrumb,
  Button,
  Card,
  DatePicker,
  Descriptions,
  Flex,
  Form,
  Input,
  InputNumber,
  Modal,
  Pagination,
  Segmented,
  Select,
  Table,
  Tabs,
  Tag,
  Typography,
} from "antd";
import dayjs, { type Dayjs } from "dayjs";
import { useEffect, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router";

import { client, unwrap, type Schemas } from "../api";
import { useCan } from "../auth";
import { day, DeleteButton, itemLabel, money, moneyIn, PO_STATUS, StatusTag, useUnsaved, when } from "../format";
import { t } from "../i18n";
import { Loading } from "../loading";
import { SavedViews } from "../views";
import { RecordNotes } from "../notes";
import { ErrorState } from "../states";
import { ShelfSelect, WarehouseSelect, useHomeWarehouse, useWarehouses } from "../warehouse";

type Row = Schemas["PurchaseOrderRow"];
type Po = Schemas["PurchaseOrder"];
type Suggestion = Schemas["Suggestion"];
type Price = Schemas["SupplierPrice"];

const BUY = "inventory.update";
const item = (l: { product_name: string; variant_name: string; item_label: string }) =>
  `${l.product_name} · ${l.variant_name} · ${itemLabel(l.item_label)}`;

function Late({ late }: { late: boolean }) {
  return late ? <Tag color="error">{t("Late")}</Tag> : null;
}

// ------------------------------------------------------------------ the list, the plan, the prices

/** Purchase orders: what's ordered from suppliers, what to order next, and what each supplier charges. */
export function PurchaseOrders() {
  const can = useCan();
  const [params, setParams] = useSearchParams();
  const tab = params.get("tab") ?? "orders";
  const stock = can("inventory.view");
  return (
    <>
      <Flex justify="space-between" align="center" wrap gap={12}>
        <Typography.Title level={1} style={{ margin: 0 }}>
          {t("Purchase orders")}
        </Typography.Title>
        {can(BUY) && <NewOrder />}
      </Flex>
      <Typography.Paragraph type="secondary" className="intro">
        {t(
          "What you order from suppliers. Make drafts from What to order, send them, then receive the boxes against the order when they arrive.",
        )}
      </Typography.Paragraph>
      <Tabs
        activeKey={tab}
        onChange={(key) => setParams(key === "orders" ? {} : { tab: key }, { replace: true })}
        items={[
          { key: "orders", label: t("Orders"), children: <Orders /> },
          ...(stock
            ? [
                { key: "plan", label: t("What to order"), children: <Plan /> },
                { key: "prices", label: t("Supplier prices"), children: <Prices /> },
              ]
            : []),
        ]}
      />
    </>
  );
}

function NewOrder() {
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [supplier, setSupplier] = useState<number>();
  const suppliers = useQuery({
    queryKey: ["supplier-names"],
    queryFn: () => unwrap(client.GET("/api/v1/admin/accounts/supplier-names")),
    enabled: open,
  });
  const make = useMutation({
    mutationFn: () =>
      unwrap(
        client.POST("/api/v1/admin/purchase-orders", { body: { supplier_id: supplier ?? 0, lines: [], note: "" } }),
      ),
    onSuccess: (po) => navigate(`/purchase-orders/${po.id}`),
  });
  return (
    <>
      <Button icon={<PlusOutlined aria-hidden />} onClick={() => setOpen(true)}>
        {t("New purchase order")}
      </Button>
      <Modal
        open={open}
        title={t("New purchase order")}
        okText={t("Make draft")}
        okButtonProps={{ disabled: !supplier, loading: make.isPending }}
        onOk={() => make.mutate()}
        onCancel={() => setOpen(false)}
      >
        {make.error && (
          <Alert type="error" showIcon role="alert" title={make.error.message} style={{ marginBottom: 12 }} />
        )}
        <Form layout="vertical" requiredMark={false}>
          <Form.Item
            label={t("Supplier")}
            htmlFor="po-supplier"
            extra={
              suppliers.data && !suppliers.data.length
                ? t("No suppliers yet. Finance adds them in Accounts › Suppliers.")
                : t("You add the boxes on the next screen.")
            }
          >
            <Select
              id="po-supplier"
              showSearch
              optionFilterProp="label"
              loading={suppliers.isPending}
              value={supplier}
              onChange={setSupplier}
              options={(suppliers.data ?? []).map((s) => ({ value: s.id, label: s.name }))}
            />
          </Form.Item>
        </Form>
      </Modal>
    </>
  );
}

function Orders() {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const status = params.get("status") ?? "open";
  const q = params.get("q") ?? "";
  const page = Number(params.get("page") ?? 1);
  const set = (changes: Record<string, string | undefined>) => {
    const next = new URLSearchParams(window.location.search); // the address as it is now
    for (const [k, v] of Object.entries(changes)) {
      if (v) next.set(k, v);
      else next.delete(k);
    }
    if (!("page" in changes)) next.delete("page");
    setParams(next, { replace: true });
  };
  const query = { status: status === "all" ? undefined : (status as never), q: q || undefined, page };
  const list = useQuery({
    queryKey: ["purchase-orders", query],
    queryFn: () => unwrap(client.GET("/api/v1/admin/purchase-orders", { params: { query } })),
    placeholderData: keepPreviousData,
  });
  if (list.error) return <ErrorState error={list.error} retry={() => list.refetch()} />;
  return (
    <>
      <search>
        <Flex wrap gap={8} align="center" style={{ marginBottom: 12 }}>
          <Segmented
            aria-label={t("Show")}
            value={status}
            onChange={(v) => set({ status: v === "open" ? undefined : String(v) })}
            options={[
              { value: "open", label: t("Open") },
              { value: "late", label: t("Late") },
              { value: "draft", label: t("Drafts") },
              { value: "received", label: t("Received") },
              { value: "cancelled", label: t("Cancelled") },
              { value: "mismatch", label: t("Invoice differs") },
              { value: "all", label: t("All") },
            ]}
          />
          <Input.Search
            aria-label={t("Search purchase orders")}
            placeholder={t("Order number or supplier")}
            allowClear
            key={q}
            defaultValue={q}
            onSearch={(v) => set({ q: v.trim() || undefined })}
            style={{ width: 260, maxWidth: "100%" }}
          />
          <SavedViews />
        </Flex>
      </search>
      <Table<Row>
        rowKey="id"
        loading={list.isPending}
        dataSource={list.data?.results}
        pagination={false}
        scroll={{ x: 760 }}
        onRow={(r) => ({ onClick: () => navigate(`/purchase-orders/${r.id}`), style: { cursor: "pointer" } })}
        locale={{
          emptyText:
            status === "open" ? t("Nothing on order. Make drafts from What to order.") : t("No purchase orders here."),
        }}
        columns={[
          {
            title: t("Order"),
            render: (_, r) => (
              <Link to={`/purchase-orders/${r.id}`} onClick={(e) => e.stopPropagation()}>
                {r.number}
              </Link>
            ),
          },
          { title: t("Supplier"), dataIndex: "supplier" },
          {
            title: t("Status"),
            render: (_, r) => (
              <Flex gap={4} wrap>
                <StatusTag status={r.po_status} of={PO_STATUS} />
                <Late late={r.late} />
              </Flex>
            ),
          },
          { title: t("Expected"), dataIndex: "expected_on", render: day },
          {
            title: t("Boxes"),
            align: "end",
            className: "num",
            render: (_, r) => (r.received ? `${r.received} / ${r.boxes}` : r.boxes),
          },
          {
            title: t("Value"),
            align: "end",
            className: "num",
            render: (_, r) => moneyIn(r.value, r.currency_code),
          },
        ]}
      />
      <Pagination
        style={{ marginTop: 12, textAlign: "end" }}
        current={page}
        pageSize={25}
        total={list.data?.count ?? 0}
        hideOnSinglePage
        showSizeChanger={false}
        onChange={(p) => set({ page: String(p) })}
      />
    </>
  );
}

/** What to order: each item's pace against what will sell in time and what's on order; tick, then make drafts. */
function Plan() {
  const can = useCan();
  const buying = can(BUY);
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { message } = App.useApp();
  const [cover, setCover] = useState(60);
  const [picked, setPicked] = useState<Map<number, number>>(new Map()); // sku id -> boxes
  const plan = useQuery({
    queryKey: ["purchase-plan", cover],
    queryFn: () => unwrap(client.GET("/api/v1/admin/purchase-orders/plan", { params: { query: { cover } } })),
  });
  const make = useMutation({
    mutationFn: () =>
      unwrap(
        client.POST("/api/v1/admin/purchase-orders/from-plan", {
          body: { lines: [...picked].map(([sku_id, quantity]) => ({ sku_id, quantity })) },
        }),
      ),
    onSuccess: (made) => {
      void queryClient.invalidateQueries({ queryKey: ["purchase-orders"] });
      void queryClient.invalidateQueries({ queryKey: ["purchase-plan"] });
      setPicked(new Map());
      void message.success(
        made.length === 1
          ? t("Draft {number} made. Check it, then send it.", { number: made[0].number })
          : t("{n} draft orders made, one per supplier. Check them, then send them.", { n: made.length }),
      );
      navigate(made.length === 1 ? `/purchase-orders/${made[0].id}` : "/purchase-orders?status=draft");
    },
    onError: (e) => void message.error(e.message),
  });
  if (plan.error) return <ErrorState error={plan.error} retry={() => plan.refetch()} />;
  const boxes = [...picked.values()].reduce((n, b) => n + b, 0);
  return (
    <Flex vertical gap={12}>
      <Typography.Paragraph type="secondary" style={{ margin: 0 }}>
        {t(
          "Each item's sales over the last 90 days, against the boxes that will sell before their sell-by date and those already on order, so stock lasts the supplier's delivery time plus the days you pick. Minimum boxes per item are rounded up.",
        )}
      </Typography.Paragraph>
      <Flex wrap gap={12} align="center" justify="space-between">
        <Segmented
          aria-label={t("Stock to last after it arrives")}
          value={cover}
          onChange={(v) => setCover(Number(v))}
          options={[30, 60, 90, 180].map((n) => ({ value: n, label: t("{n} days", { n }) }))}
        />
        {buying && (
          <Button
            type="primary"
            icon={<ShoppingCartOutlined aria-hidden />}
            disabled={!picked.size}
            loading={make.isPending}
            onClick={() => make.mutate()}
          >
            {picked.size ? t("Make draft orders ({n} boxes)", { n: boxes }) : t("Make draft orders")}
          </Button>
        )}
      </Flex>
      <Table<Suggestion>
        rowKey="sku_id"
        size="small"
        loading={plan.isPending}
        dataSource={plan.data?.rows}
        pagination={{ pageSize: 50, hideOnSinglePage: true }}
        scroll={{ x: 1100 }}
        locale={{ emptyText: t("Nothing to order: everything lasts the days you picked.") }}
        rowSelection={
          buying
            ? {
                selectedRowKeys: [...picked.keys()],
                getCheckboxProps: (r) => ({
                  disabled: !r.supplier_id,
                  "aria-label": t("Order {item}", { item: r.sku_code }),
                }),
                onChange: (_keys, rows) =>
                  setPicked((was) => new Map(rows.map((r) => [r.sku_id, was.get(r.sku_id) ?? r.order]))),
              }
            : undefined
        }
        columns={[
          {
            title: t("Item"),
            render: (_, r) => (
              <Flex vertical>
                <span>{item(r)}</span>
                <span style={{ fontSize: 12 }}>{r.sku_code}</span>
              </Flex>
            ),
          },
          {
            title: t("Supplier"),
            render: (_, r) =>
              r.supplier ? (
                <Flex vertical>
                  <span>{r.supplier}</span>
                  <span className="num" style={{ fontSize: 12 }}>
                    {t("{amount} a box", { amount: moneyIn(r.unit_cost, r.currency_code ?? "QAR") })}
                  </span>
                </Flex>
              ) : (
                <Link to="/purchase-orders?tab=prices">
                  <Tag color="warning">{t("No price yet")}</Tag>
                </Link>
              ),
          },
          { title: t("Sold in 90 days"), dataIndex: "sold", align: "end", className: "num" },
          { title: t("Sells in time"), dataIndex: "available", align: "end", className: "num" },
          {
            title: t("Passes sell-by"),
            align: "end",
            render: (_, r) => (r.wont_sell ? <Tag color="warning">{r.wont_sell}</Tag> : "—"),
          },
          { title: t("On order"), dataIndex: "on_order", align: "end", className: "num" },
          {
            title: t("Lasts"),
            align: "end",
            render: (_, r) => t("{n} days", { n: r.days_left ?? 0 }),
          },
          {
            title: t("Delivery"),
            align: "end",
            render: (_, r) => (r.supplier ? t("{n} days", { n: r.lead_time_days }) : "—"),
          },
          {
            title: t("Order"),
            align: "end",
            render: (_, r) =>
              picked.has(r.sku_id) ? (
                <InputNumber
                  aria-label={t("Boxes of {code}", { code: r.sku_code })}
                  min={1}
                  max={100000}
                  value={picked.get(r.sku_id)}
                  onChange={(v) => setPicked((was) => new Map(was).set(r.sku_id, Number(v) || 1))}
                  style={{ width: 90 }}
                />
              ) : (
                <span className="num">{r.order}</span>
              ),
          },
        ]}
      />
    </Flex>
  );
}

function Prices() {
  const can = useCan();
  const buying = can(BUY);
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState<Price | "new" | null>(null);
  const prices = useQuery({
    queryKey: ["supplier-prices"],
    queryFn: () => unwrap(client.GET("/api/v1/admin/supplier-prices")),
  });
  if (prices.error) return <ErrorState error={prices.error} retry={() => prices.refetch()} />;
  return (
    <Flex vertical gap={12}>
      <Flex wrap gap={12} align="center" justify="space-between">
        <Typography.Paragraph type="secondary" style={{ margin: 0, flex: "1 1 320px" }}>
          {t(
            "What each supplier charges a box of a product, how many days they take to deliver, and the fewest boxes of one item they take. Orders fill in these costs.",
          )}
        </Typography.Paragraph>
        {buying && (
          <Button icon={<PlusOutlined aria-hidden />} onClick={() => setEditing("new")}>
            {t("Add a price")}
          </Button>
        )}
      </Flex>
      <Table<Price>
        rowKey="id"
        size="small"
        loading={prices.isPending}
        dataSource={prices.data?.rows}
        pagination={{ pageSize: 50, hideOnSinglePage: true }}
        scroll={{ x: 760 }}
        locale={{ emptyText: t("No prices yet. Add what each supplier charges a box, so orders fill in their costs.") }}
        columns={[
          { title: t("Supplier"), dataIndex: "supplier" },
          { title: t("Product"), dataIndex: "product_name" },
          {
            title: t("Cost a box"),
            align: "end",
            className: "num",
            render: (_, p) => moneyIn(p.unit_cost, p.currency_code),
          },
          {
            title: t("Delivery"),
            align: "end",
            render: (_, p) => t("{n} days", { n: p.lead_time_days ?? 0 }),
          },
          { title: t("Fewest boxes"), dataIndex: "min_boxes", align: "end", className: "num" },
          { title: t("Their code"), dataIndex: "supplier_code", render: (v: string) => v || "—" },
          ...(buying
            ? [
                {
                  title: "",
                  render: (_: unknown, p: Price) => (
                    <Flex gap={8} justify="end">
                      <Button
                        icon={<EditOutlined aria-hidden />}
                        aria-label={t("Change {name}", { name: `${p.supplier} · ${p.product_name}` })}
                        onClick={() => setEditing(p)}
                      />
                      <DeleteButton
                        iconOnly
                        name={`${p.supplier} · ${p.product_name}`}
                        onDelete={() =>
                          unwrap(
                            client.DELETE("/api/v1/admin/supplier-prices/{price_id}", {
                              params: { path: { price_id: p.id } },
                            }),
                          )
                        }
                        onDone={() => void queryClient.invalidateQueries({ queryKey: ["supplier-prices"] })}
                      />
                    </Flex>
                  ),
                },
              ]
            : []),
        ]}
      />
      {editing && (
        <PriceDialog
          price={editing === "new" ? null : editing}
          products={prices.data?.products ?? []}
          onClose={() => setEditing(null)}
        />
      )}
    </Flex>
  );
}

type PriceForm = {
  supplier_id: number;
  product_id: number;
  unit_cost: number;
  lead_time_days: number;
  min_boxes: number;
  supplier_code: string;
};

function PriceDialog({
  price,
  products,
  onClose,
}: {
  price: Price | null;
  products: { id: number; name: string }[];
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const { message } = App.useApp();
  const [form] = Form.useForm<PriceForm>();
  const suppliers = useQuery({
    queryKey: ["supplier-names"],
    queryFn: () => unwrap(client.GET("/api/v1/admin/accounts/supplier-names")),
  });
  const save = useMutation({
    mutationFn: (v: PriceForm) => {
      const body = { ...v, unit_cost: String(v.unit_cost), supplier_code: v.supplier_code ?? "" };
      return unwrap(
        price
          ? client.PUT("/api/v1/admin/supplier-prices/{price_id}", { params: { path: { price_id: price.id } }, body })
          : client.POST("/api/v1/admin/supplier-prices", { body }),
      );
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["supplier-prices"] });
      void queryClient.invalidateQueries({ queryKey: ["purchase-plan"] });
      void message.success(t("Price saved."));
      onClose();
    },
  });
  return (
    <Modal
      open
      title={price ? t("Change price") : t("Add a price")}
      okText={t("Save")}
      okButtonProps={{ loading: save.isPending }}
      onOk={() => form.submit()}
      onCancel={onClose}
    >
      {save.error && (
        <Alert type="error" showIcon role="alert" title={save.error.message} style={{ marginBottom: 12 }} />
      )}
      <Form<PriceForm>
        form={form}
        name="supplier-price"
        layout="vertical"
        requiredMark={false}
        initialValues={
          price
            ? { ...price, unit_cost: Number(price.unit_cost) }
            : { lead_time_days: 14, min_boxes: 1, supplier_code: "" }
        }
        onFinish={(v) => save.mutate(v)}
      >
        <Form.Item
          name="supplier_id"
          label={t("Supplier")}
          rules={[{ required: true, message: t("Pick a supplier.") }]}
        >
          <Select
            showSearch
            optionFilterProp="label"
            loading={suppliers.isPending}
            options={(suppliers.data ?? []).map((s) => ({ value: s.id, label: s.name }))}
          />
        </Form.Item>
        <Form.Item name="product_id" label={t("Product")} rules={[{ required: true, message: t("Pick a product.") }]}>
          <Select showSearch optionFilterProp="label" options={products.map((p) => ({ value: p.id, label: p.name }))} />
        </Form.Item>
        <Flex gap={12} wrap>
          <Form.Item
            name="unit_cost"
            label={t("Cost a box, in the supplier's currency")}
            rules={[{ required: true, message: t("Enter what one box costs.") }]}
            style={{ flex: "1 1 140px" }}
          >
            <InputNumber min={0} precision={3} className="num" style={{ width: "100%" }} />
          </Form.Item>
          <Form.Item
            name="lead_time_days"
            label={t("Delivery (days)")}
            rules={[{ required: true }]}
            style={{ flex: "1 1 120px" }}
          >
            <InputNumber min={0} max={365} precision={0} style={{ width: "100%" }} />
          </Form.Item>
          <Form.Item
            name="min_boxes"
            label={t("Fewest boxes")}
            tooltip={t("Of one item on an order.")}
            rules={[{ required: true }]}
            style={{ flex: "1 1 120px" }}
          >
            <InputNumber min={1} max={10000} precision={0} style={{ width: "100%" }} />
          </Form.Item>
        </Flex>
        <Form.Item name="supplier_code" label={t("Their code for it (optional)")}>
          <Input maxLength={60} />
        </Form.Item>
      </Form>
    </Modal>
  );
}

// ------------------------------------------------------------------ one order

/** One purchase order: a draft is edited and sent; a sent one is printed or shared, then received in deliveries. */
export function PurchaseOrderPage() {
  const { id = "" } = useParams();
  const navigate = useNavigate();
  const can = useCan();
  const buying = can(BUY);
  const queryClient = useQueryClient();
  const { message, modal } = App.useApp();
  const [receiving, setReceiving] = useState(false);
  const path = { params: { path: { po_id: Number(id) } } };
  const po = useQuery({
    queryKey: ["purchase-order", id],
    queryFn: () => unwrap(client.GET("/api/v1/admin/purchase-orders/{po_id}", path)),
  });
  const after = (data: Po, text: string) => {
    queryClient.setQueryData(["purchase-order", id], data);
    for (const key of [["purchase-orders"], ["purchase-plan"], ["stock"], ["badges"], ["dashboard"]])
      void queryClient.invalidateQueries({ queryKey: key });
    void message.success(text);
  };
  const send = useMutation({
    mutationFn: () => unwrap(client.POST("/api/v1/admin/purchase-orders/{po_id}/send", path)),
    onSuccess: (data) => after(data, t("Sent. Print it or copy it to the supplier.")),
    onError: (e) => void message.error(e.message),
  });
  const close = useMutation({
    mutationFn: () => unwrap(client.POST("/api/v1/admin/purchase-orders/{po_id}/close", path)),
    onSuccess: (data) => after(data, data.po_status === "cancelled" ? t("Order cancelled.") : t("Order closed.")),
    onError: (e) => void message.error(e.message),
  });
  const crumbs = (
    <Breadcrumb
      className="no-print"
      style={{ marginBottom: 12 }}
      items={[{ title: <Link to="/purchase-orders">{t("Purchase orders")}</Link> }, { title: t("Order") }]}
    />
  );
  if (po.error)
    return (
      <>
        {crumbs}
        <ErrorState page error={po.error} />
      </>
    );
  if (!po.data)
    return (
      <>
        {crumbs}
        <Loading shape="detail" />
      </>
    );
  const o = po.data;
  const draft = o.po_status === "draft";
  const open = o.po_status === "sent" || o.po_status === "partly_received";
  const cur = (v: string | number | null | undefined) => moneyIn(v, o.currency_code);
  const text = [
    t("PRIMZEE purchase order {number}", { number: o.number }),
    t("Supplier: {name}", { name: o.supplier }),
    ...(o.expected_on ? [t("Needed by: {date}", { date: day(o.expected_on) })] : []),
    "",
    ...o.lines.map((l) => `• ${item(l)} (${l.sku_code}): ${t("{n} boxes", { n: l.quantity })} × ${cur(l.unit_cost)}`),
    "",
    t("Total: {boxes} boxes, {amount}", { boxes: o.boxes, amount: cur(o.value) }),
    ...(o.note ? [o.note] : []),
  ].join("\n");
  return (
    <>
      {crumbs}
      <Flex justify="space-between" align="center" wrap gap={12}>
        <Flex align="center" gap={8} wrap>
          <Typography.Title level={1} style={{ margin: 0 }}>
            {o.number}
          </Typography.Title>
          <StatusTag status={o.po_status} of={PO_STATUS} />
          <Late late={o.late} />
        </Flex>
        <Flex gap={8} wrap className="no-print">
          {!draft && (
            <>
              <Button icon={<PrinterOutlined aria-hidden />} onClick={() => window.print()}>
                {t("Print")}
              </Button>
              <Button
                icon={<CopyOutlined aria-hidden />}
                onClick={() =>
                  void navigator.clipboard
                    .writeText(text)
                    .then(() => message.success(t("Copied. Paste it into WhatsApp or an email.")))
                }
              >
                {t("Copy for the supplier")}
              </Button>
            </>
          )}
          {buying && open && (
            <>
              <Button
                loading={close.isPending}
                onClick={() =>
                  modal.confirm({
                    title: t("Nothing more is coming?"),
                    content:
                      o.received > 0
                        ? t("The order closes with the {n} boxes received so far.", { n: o.received })
                        : t("The order is cancelled: no boxes arrived."),
                    okText: o.received > 0 ? t("Close order") : t("Cancel order"),
                    okButtonProps: { danger: o.received === 0 },
                    cancelText: t("Keep it open"),
                    onOk: () => close.mutateAsync(),
                  })
                }
              >
                {t("Nothing more is coming")}
              </Button>
              <Button type="primary" icon={<InboxOutlined aria-hidden />} onClick={() => setReceiving(true)}>
                {t("Receive a delivery")}
              </Button>
            </>
          )}
        </Flex>
      </Flex>
      <Typography.Paragraph type="secondary" className="intro">
        {o.supplier}
        {o.supplier_contact ? ` · ${o.supplier_contact}` : ""}
      </Typography.Paragraph>
      <Card style={{ marginBottom: 16 }}>
        <Descriptions
          size="small"
          column={{ xs: 1, md: 2, xl: 4 }}
          items={[
            { label: t("Expected"), children: day(o.expected_on) },
            { label: t("Made"), children: `${when(o.created_at)}${o.created_by ? ` · ${o.created_by}` : ""}` },
            { label: t("Sent"), children: when(o.sent_at) },
            { label: t("Value"), children: <span className="num">{cur(o.value)}</span> },
            ...(o.currency_code !== "QAR"
              ? [
                  {
                    label: t("Exchange rate"),
                    children: o.exchange_rate
                      ? t("1 {currency} = {rate} QAR", { currency: o.currency_code, rate: Number(o.exchange_rate) })
                      : t("Not set yet"),
                  },
                ]
              : []),
            ...(o.note ? [{ label: t("Note"), children: o.note }] : []),
          ]}
        />
      </Card>
      {draft && buying ? (
        <DraftEditor
          po={o}
          onSaved={(data) => after(data, t("Saved."))}
          onSend={() =>
            modal.confirm({
              title: t("Send {number}?", { number: o.number }),
              content: t("It can't be changed after this. Print it or copy it to the supplier next."),
              okText: t("Send"),
              onOk: () => send.mutateAsync(),
            })
          }
          sending={send.isPending}
          onDeleted={() => {
            void queryClient.invalidateQueries({ queryKey: ["purchase-orders"] });
            navigate("/purchase-orders?status=draft");
          }}
        />
      ) : (
        <Card title={t("Boxes ordered")} style={{ marginBottom: 16 }}>
          <Table
            rowKey="id"
            size="small"
            pagination={false}
            dataSource={o.lines}
            scroll={{ x: 640 }}
            columns={[
              {
                title: t("Item"),
                render: (_, l) => (
                  <Flex vertical>
                    <span>{item(l)}</span>
                    <span style={{ fontSize: 12 }}>{l.sku_code}</span>
                  </Flex>
                ),
              },
              { title: t("Ordered"), dataIndex: "quantity", align: "end", className: "num" },
              {
                title: t("Received"),
                align: "end",
                render: (_, l) => (
                  <span className="num">
                    {l.received_quantity}
                    {l.received_quantity < l.quantity && open ? (
                      <Typography.Text type="secondary">
                        {" "}
                        {t("({n} to come)", { n: l.quantity - l.received_quantity })}
                      </Typography.Text>
                    ) : null}
                  </span>
                ),
              },
              {
                title: t("Cost a box"),
                dataIndex: "unit_cost",
                align: "end",
                className: "num",
                render: (v: string) => cur(v),
              },
              {
                title: t("Value"),
                align: "end",
                className: "num",
                render: (_, l) => cur(Number(l.unit_cost) * l.quantity),
              },
            ]}
            summary={() => (
              <Table.Summary.Row>
                <Table.Summary.Cell index={0}>{t("Total")}</Table.Summary.Cell>
                <Table.Summary.Cell index={1} align="end" className="num">
                  {o.boxes}
                </Table.Summary.Cell>
                <Table.Summary.Cell index={2} align="end" className="num">
                  {o.received}
                </Table.Summary.Cell>
                <Table.Summary.Cell index={3} />
                <Table.Summary.Cell index={4} align="end" className="num">
                  {cur(o.value)}
                </Table.Summary.Cell>
              </Table.Summary.Row>
            )}
          />
        </Card>
      )}
      {!draft && o.po_status !== "cancelled" && (
        <InvoiceCard po={o} canEdit={can(BUY) || can("accounts.manage")} onSaved={(data) => after(data, t("Saved."))} />
      )}
      {can("inventory.view") && <RecordNotes type="purchase_order" recordKey={String(o.id)} />}
      {o.deliveries.length > 0 && (
        <Card title={t("Deliveries")} className="no-print">
          <Table
            rowKey={(d) => `${d.created_at}|${d.lot_id}|${d.sku_code}`}
            size="small"
            pagination={{ pageSize: 25, hideOnSinglePage: true }}
            dataSource={o.deliveries}
            scroll={{ x: 640 }}
            columns={[
              { title: t("Received"), dataIndex: "created_at", render: when },
              { title: t("Item code"), dataIndex: "sku_code" },
              {
                title: t("Batch"),
                render: (_, d) => <Link to={`/inventory/batches/${d.lot_id}`}>{d.lot_number}</Link>,
              },
              { title: t("Boxes"), dataIndex: "quantity", align: "end", className: "num" },
              {
                title: t("Shipping and customs a box"),
                dataIndex: "landed_cost",
                align: "end",
                className: "num",
                render: (v: string | null) => (v ? money(v) : "—"),
              },
              { title: t("By"), dataIndex: "by", render: (v: string | null) => v ?? "—" },
            ]}
          />
        </Card>
      )}
      {receiving && (
        <ReceiveDialog
          po={o}
          onClose={() => setReceiving(false)}
          onDone={(data, boxes) => {
            setReceiving(false);
            after(
              data,
              boxes === 1
                ? t("1 box received. It's on sale now.")
                : t("{n} boxes received. They're on sale now.", { n: boxes }),
            );
          }}
        />
      )}
    </>
  );
}

type Draft = { sku_code: string; label: string; quantity: number; unit_cost: number | null };

function DraftEditor({
  po,
  onSaved,
  onSend,
  sending,
  onDeleted,
}: {
  po: Po;
  onSaved: (data: Po) => void;
  onSend: () => void;
  sending: boolean;
  onDeleted: () => void;
}) {
  const fromPo = (o: Po): Draft[] =>
    o.lines.map((l) => ({
      sku_code: l.sku_code,
      label: item(l),
      quantity: l.quantity,
      unit_cost: Number(l.unit_cost),
    }));
  const [lines, setLines] = useState<Draft[]>(() => fromPo(po));
  const [expected, setExpected] = useState<Dayjs | null>(po.expected_on ? dayjs(po.expected_on) : null);
  const [note, setNote] = useState(po.note);
  const [rate, setRate] = useState<number | null>(po.exchange_rate ? Number(po.exchange_rate) : null);
  const [search, setSearch] = useState("");
  const [dirty, setDirty] = useUnsaved();
  const found = useQuery({
    queryKey: ["po-item-search", search],
    queryFn: () => unwrap(client.GET("/api/v1/admin/inventory", { params: { query: { q: search, page_size: 20 } } })),
    enabled: search.trim().length >= 2,
  });
  const save = useMutation({
    mutationFn: () =>
      unwrap(
        client.PUT("/api/v1/admin/purchase-orders/{po_id}", {
          params: { path: { po_id: po.id } },
          body: {
            lines: lines.map((l) => ({
              sku_code: l.sku_code,
              quantity: l.quantity,
              ...(l.unit_cost != null ? { unit_cost: String(l.unit_cost) } : {}),
            })),
            expected_on: expected?.format("YYYY-MM-DD") ?? null,
            exchange_rate: rate ? String(rate) : null,
            note,
          },
        }),
      ),
    onSuccess: (data) => {
      setLines(fromPo(data));
      setDirty(false);
      onSaved(data);
    },
  });
  useEffect(() => setDirty(false), [setDirty]);
  const change = (fn: () => void) => {
    fn();
    setDirty(true);
  };
  const set = (i: number, part: Partial<Draft>) =>
    change(() => setLines((all) => all.map((l, k) => (k === i ? { ...l, ...part } : l))));
  return (
    <Card
      title={t("Boxes to order")}
      style={{ marginBottom: 16 }}
      extra={
        <DeleteButton
          name={po.number}
          label={t("Delete draft")}
          onDelete={() =>
            unwrap(client.DELETE("/api/v1/admin/purchase-orders/{po_id}", { params: { path: { po_id: po.id } } }))
          }
          onDone={() => {
            setDirty(false);
            onDeleted();
          }}
        />
      }
    >
      <Form layout="vertical" requiredMark={false}>
        <Form.Item label={t("Add an item")} htmlFor="po-add" style={{ maxWidth: 520 }}>
          <Select
            id="po-add"
            showSearch
            value={null}
            placeholder={t("Type a product, shade or item code")}
            filterOption={false}
            onSearch={setSearch}
            loading={found.isFetching}
            notFoundContent={search.trim().length < 2 ? t("Type at least 2 letters.") : t("Nothing found.")}
            options={(found.data?.results ?? []).map((s) => ({
              value: s.sku_code,
              label: `${s.product_name} · ${s.variant_name} · ${itemLabel(s.item_label)} (${s.sku_code})`,
            }))}
            onSelect={(code: string | null, option) =>
              code &&
              change(() =>
                setLines((all) =>
                  all.some((l) => l.sku_code === code)
                    ? all.map((l) => (l.sku_code === code ? { ...l, quantity: l.quantity + 1 } : l))
                    : [...all, { sku_code: code, label: String(option.label), quantity: 1, unit_cost: null }],
                ),
              )
            }
          />
        </Form.Item>
      </Form>
      {save.error && (
        <Alert type="error" showIcon role="alert" title={save.error.message} style={{ marginBottom: 12 }} />
      )}
      <Table<Draft>
        rowKey="sku_code"
        size="small"
        pagination={false}
        dataSource={lines}
        scroll={{ x: 640 }}
        locale={{ emptyText: t("No boxes yet. Add items above, or make drafts from What to order.") }}
        columns={[
          {
            title: t("Item"),
            render: (_, l) => (
              <Flex vertical>
                <span>{l.label}</span>
                <span style={{ fontSize: 12 }}>{l.sku_code}</span>
              </Flex>
            ),
          },
          {
            title: t("Boxes"),
            render: (_, l, i) => (
              <InputNumber
                aria-label={t("Boxes of {code}", { code: l.sku_code })}
                min={1}
                max={100000}
                value={l.quantity}
                onChange={(v) => set(i, { quantity: Number(v) || 1 })}
                style={{ width: 100 }}
              />
            ),
          },
          {
            title: t("Cost a box ({currency})", { currency: po.currency_code }),
            render: (_, l, i) => (
              <InputNumber
                aria-label={t("Cost per box of {code}", { code: l.sku_code })}
                min={0}
                precision={3}
                value={l.unit_cost}
                placeholder={t("Supplier's price")}
                onChange={(v) => set(i, { unit_cost: v === null ? null : Number(v) })}
                className="num"
                style={{ width: 140 }}
              />
            ),
          },
          {
            title: "",
            render: (_, l, i) => (
              <Button
                aria-label={t("Remove {code}", { code: l.sku_code })}
                icon={<DeleteOutlined aria-hidden />}
                onClick={() => change(() => setLines((all) => all.filter((_x, k) => k !== i)))}
              />
            ),
          },
        ]}
      />
      <Form layout="vertical" component="div">
        <Flex wrap gap={12} align="flex-end" style={{ marginTop: 16 }}>
          {po.currency_code !== "QAR" && (
            <Form.Item
              label={t("Exchange rate: QAR for 1 {currency}", { currency: po.currency_code })}
              htmlFor="po-rate"
              style={{ marginBottom: 0 }}
            >
              <InputNumber
                id="po-rate"
                min={0.000001}
                precision={6}
                value={rate}
                onChange={(v) => change(() => setRate(v === null ? null : Number(v)))}
                className="num"
                style={{ width: 160 }}
              />
            </Form.Item>
          )}
          <Form.Item label={t("Needed by")} htmlFor="po-expected" style={{ marginBottom: 0 }}>
            <DatePicker
              id="po-expected"
              value={expected}
              format="D MMM YYYY"
              onChange={(d) => change(() => setExpected(d))}
            />
          </Form.Item>
          <Form.Item label={t("Note (optional)")} htmlFor="po-note" style={{ marginBottom: 0, flex: "1 1 240px" }}>
            <Input id="po-note" value={note} maxLength={255} onChange={(e) => change(() => setNote(e.target.value))} />
          </Form.Item>
          <Button onClick={() => save.mutate()} loading={save.isPending} disabled={!dirty}>
            {t("Save")}
          </Button>
          <Button
            type="primary"
            icon={<SendOutlined aria-hidden />}
            disabled={dirty || !po.lines.length}
            loading={sending}
            onClick={onSend}
          >
            {t("Send")}
          </Button>
        </Flex>
      </Form>
      {dirty && (
        <Typography.Paragraph type="secondary" style={{ marginTop: 8, marginBottom: 0 }}>
          {t("Save your changes before sending.")}
        </Typography.Paragraph>
      )}
    </Card>
  );
}

type Arriving = {
  line_id: number;
  label: string;
  code: string;
  rule: Po["lines"][number]["expiry_rule"];
  left: number;
  quantity: number;
  lot: string;
  expiry: Dayjs | null;
  shelf: number | null;
};

/** A delivery: boxes per line (what's still to come by default), their batch and expiry, and its shipping costs. */
function ReceiveDialog({
  po,
  onClose,
  onDone,
}: {
  po: Po;
  onClose: () => void;
  onDone: (data: Po, boxes: number) => void;
}) {
  const [rows, setRows] = useState<Arriving[]>(() =>
    po.lines
      .filter((l) => l.received_quantity < l.quantity)
      .map((l) => ({
        line_id: l.id,
        label: item(l),
        code: l.sku_code,
        rule: l.expiry_rule,
        left: l.quantity - l.received_quantity,
        quantity: l.quantity - l.received_quantity,
        lot: "",
        expiry: null,
        shelf: null,
      })),
  );
  const [warehouse, setWarehouse] = useHomeWarehouse();
  const many = (useWarehouses().data?.filter((w) => w.is_active).length ?? 0) > 1;
  const [lot, setLot] = useState("");
  const [expiry, setExpiry] = useState<Dayjs | null>(null);
  const [extra, setExtra] = useState<number | null>(null);
  const foreign = po.currency_code !== "QAR";
  const [rate, setRate] = useState<number | null>(po.exchange_rate ? Number(po.exchange_rate) : null);
  const arriving = rows
    .filter((r) => r.quantity > 0)
    // A frame has no batch or expiry, so the two fields that fill every line skip it.
    .map((r) => (r.rule === "none" ? r : { ...r, lot: r.lot || lot, expiry: r.expiry ?? expiry }));
  const missing = arriving.some((r) => r.rule === "required" && (!r.lot || !r.expiry));
  const boxes = arriving.reduce((n, r) => n + r.quantity, 0);
  const save = useMutation({
    mutationFn: () =>
      unwrap(
        client.POST("/api/v1/admin/purchase-orders/{po_id}/receipts", {
          params: { path: { po_id: po.id } },
          body: {
            lines: arriving.map((r) => ({
              line_id: r.line_id,
              quantity: r.quantity,
              lot_number: r.lot,
              expiry_date: r.expiry?.format("YYYY-MM-DD") ?? null,
              shelf_id: r.shelf,
            })),
            warehouse_id: warehouse ?? null,
            extra_costs: String(extra ?? 0),
            ...(foreign && rate ? { exchange_rate: String(rate) } : {}),
          },
        }),
      ),
    onSuccess: (data) => onDone(data, boxes),
  });
  const set = (i: number, part: Partial<Arriving>) =>
    setRows((all) => all.map((r, k) => (k === i ? { ...r, ...part } : r)));
  return (
    <Modal
      open
      width={960}
      title={t("Receive a delivery for {number}", { number: po.number })}
      okText={boxes === 1 ? t("Receive 1 box") : t("Receive {n} boxes", { n: boxes })}
      okButtonProps={{ disabled: !boxes || missing || (foreign && !rate), loading: save.isPending }}
      onOk={() => save.mutate()}
      onCancel={onClose}
    >
      <Typography.Paragraph type="secondary">
        {t(
          "Count what arrived: each line starts with what's still to come. Type the batch and expiry printed on the boxes; the two fields here fill every line you leave empty.",
        )}
      </Typography.Paragraph>
      {save.error && (
        <Alert type="error" showIcon role="alert" title={save.error.message} style={{ marginBottom: 12 }} />
      )}
      <Form layout="vertical" component="div">
        <Flex wrap gap={12} style={{ marginBottom: 12 }}>
          {many && (
            <Form.Item label={t("Delivered to")} htmlFor="po-warehouse" style={{ marginBottom: 0 }}>
              <WarehouseSelect
                id="po-warehouse"
                value={warehouse}
                onChange={(v) => {
                  if (v) setWarehouse(v);
                  setRows((all) => all.map((r) => ({ ...r, shelf: null }))); // shelves belong to a warehouse
                }}
              />
            </Form.Item>
          )}
          <Form.Item label={t("Batch number on the boxes")} htmlFor="po-lot" style={{ marginBottom: 0 }}>
            <Input
              id="po-lot"
              value={lot}
              maxLength={40}
              onChange={(e) => setLot(e.target.value.trim())}
              style={{ width: 200 }}
            />
          </Form.Item>
          <Form.Item label={t("Expiry date")} htmlFor="po-expiry" style={{ marginBottom: 0 }}>
            <DatePicker
              id="po-expiry"
              value={expiry}
              onChange={setExpiry}
              format="D MMM YYYY"
              disabledDate={(d) => d.isBefore(dayjs(), "day")}
            />
          </Form.Item>
        </Flex>
      </Form>
      <Table<Arriving>
        rowKey="line_id"
        size="small"
        pagination={false}
        dataSource={rows}
        scroll={{ x: 900 }}
        columns={[
          {
            title: t("Item"),
            render: (_, r) => (
              <Flex vertical>
                <span>{r.label}</span>
                <span style={{ fontSize: 12 }}>{t("{n} to come", { n: r.left })}</span>
              </Flex>
            ),
          },
          {
            title: t("Boxes now"),
            render: (_, r, i) => (
              <InputNumber
                aria-label={t("Boxes of {code}", { code: r.code })}
                min={0}
                max={100000}
                value={r.quantity}
                onChange={(v) => set(i, { quantity: Number(v) || 0 })}
                style={{ width: 90 }}
              />
            ),
          },
          {
            title: t("Batch"),
            render: (_, r, i) =>
              r.rule === "none" ? (
                <Typography.Text type="secondary">{t("Not needed")}</Typography.Text>
              ) : (
                <Input
                  aria-label={t("Batch of {code}", { code: r.code })}
                  value={r.lot}
                  placeholder={lot}
                  status={r.quantity && r.rule === "required" && !(r.lot || lot) ? "error" : undefined}
                  onChange={(e) => set(i, { lot: e.target.value.trim() })}
                  style={{ width: 150 }}
                />
              ),
          },
          {
            title: t("Expiry"),
            render: (_, r, i) =>
              r.rule === "none" ? (
                <Typography.Text type="secondary">{t("No expiry")}</Typography.Text>
              ) : (
                <DatePicker
                  aria-label={t("Expiry of {code}", { code: r.code })}
                  value={r.expiry}
                  placeholder={expiry ? expiry.format("D MMM YYYY") : undefined}
                  status={r.quantity && r.rule === "required" && !(r.expiry ?? expiry) ? "error" : undefined}
                  onChange={(d) => set(i, { expiry: d })}
                  format="D MMM YYYY"
                />
              ),
          },
          {
            title: t("Shelf"),
            render: (_, r, i) => (
              <ShelfSelect
                ariaLabel={t("Shelf for {code}", { code: r.code })}
                warehouseId={warehouse}
                value={r.shelf}
                onChange={(shelf) => set(i, { shelf })}
              />
            ),
          },
        ]}
      />
      <Form layout="vertical" requiredMark={false} style={{ marginTop: 16 }}>
        {foreign && (
          <Form.Item
            label={t("Exchange rate today: QAR for 1 {currency}", { currency: po.currency_code })}
            htmlFor="po-day-rate"
            extra={t("The boxes are valued in QAR at this rate; what's owed to the supplier follows it.")}
          >
            <InputNumber
              id="po-day-rate"
              min={0.000001}
              precision={6}
              value={rate}
              onChange={(v) => setRate(v === null ? null : Number(v))}
              className="num"
              style={{ width: 180 }}
            />
          </Form.Item>
        )}
        <Form.Item
          label={t("Shipping and customs for this delivery (QAR)")}
          htmlFor="po-extra"
          extra={t(
            "Spread over these boxes by value and added to their cost. Record the bill itself in Accounts › Bills, with the category Shipping and customs on stock.",
          )}
          style={{ marginBottom: 0 }}
        >
          <InputNumber
            id="po-extra"
            min={0}
            precision={3}
            value={extra}
            onChange={setExtra}
            className="num"
            style={{ width: 180 }}
          />
        </Form.Item>
      </Form>
      {missing && boxes > 0 && (
        <Typography.Paragraph type="danger" style={{ marginTop: 8, marginBottom: 0 }}>
          {t("Lenses need a batch number and expiry date on every line with boxes.")}
        </Typography.Paragraph>
      )}
    </Modal>
  );
}

/** The supplier's invoice, checked against what arrived: a difference is flagged before anyone pays it. */
function InvoiceCard({ po, canEdit, onSaved }: { po: Po; canEdit: boolean; onSaved: (data: Po) => void }) {
  const [number, setNumber] = useState(po.invoice_number);
  const [date, setDate] = useState<Dayjs | null>(po.invoice_date ? dayjs(po.invoice_date) : null);
  const [amount, setAmount] = useState<number | null>(po.invoice_amount ? Number(po.invoice_amount) : null);
  const save = useMutation({
    mutationFn: () =>
      unwrap(
        client.PUT("/api/v1/admin/purchase-orders/{po_id}/invoice", {
          params: { path: { po_id: po.id } },
          body: {
            invoice_number: number.trim(),
            invoice_date: date?.format("YYYY-MM-DD") ?? null,
            invoice_amount: amount === null ? null : String(amount),
          },
        }),
      ),
    onSuccess: onSaved,
  });
  const cur = (v: string | number | null | undefined) => moneyIn(v, po.currency_code);
  const gap = po.invoice_difference === null ? 0 : Number(po.invoice_difference);
  return (
    <Card title={t("Supplier invoice")} style={{ marginBottom: 16 }} className="no-print">
      <Flex wrap gap={24} style={{ marginBottom: 12 }}>
        <span>
          {t("Arrived")}: <strong className="num">{cur(po.received_value)}</strong>
        </span>
        <span>
          {t("Invoiced")}: <strong className="num">{po.invoice_amount === null ? "—" : cur(po.invoice_amount)}</strong>
        </span>
      </Flex>
      {Math.abs(gap) >= 1 && (
        <Alert
          type="warning"
          showIcon
          style={{ marginBottom: 12 }}
          title={
            gap > 0
              ? t("Billed {amount} more than what arrived. Check before paying.", { amount: cur(gap) })
              : t("Billed {amount} less than what arrived. More may be billed later.", { amount: cur(-gap) })
          }
        />
      )}
      {save.error && (
        <Alert type="error" showIcon role="alert" title={save.error.message} style={{ marginBottom: 12 }} />
      )}
      {canEdit && (
        <Form layout="vertical" requiredMark={false} component="div">
          <Flex wrap gap={12} align="flex-end">
            <Form.Item label={t("Invoice number")} htmlFor="inv-number" style={{ marginBottom: 0 }}>
              <Input id="inv-number" value={number} maxLength={60} onChange={(e) => setNumber(e.target.value)} />
            </Form.Item>
            <Form.Item label={t("Invoice date")} htmlFor="inv-date" style={{ marginBottom: 0 }}>
              <DatePicker id="inv-date" value={date} onChange={setDate} format="D MMM YYYY" />
            </Form.Item>
            <Form.Item
              label={t("Invoice total ({currency})", { currency: po.currency_code })}
              htmlFor="inv-amount"
              style={{ marginBottom: 0 }}
            >
              <InputNumber
                id="inv-amount"
                min={0}
                precision={3}
                value={amount}
                onChange={(v) => setAmount(v === null ? null : Number(v))}
                className="num"
                style={{ width: 160 }}
              />
            </Form.Item>
            <Button onClick={() => save.mutate()} loading={save.isPending}>
              {t("Save invoice")}
            </Button>
          </Flex>
        </Form>
      )}
    </Card>
  );
}
