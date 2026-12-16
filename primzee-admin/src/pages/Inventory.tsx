import { DeleteOutlined, ScanOutlined } from "@ant-design/icons";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Alert,
  App,
  Button,
  Card,
  Checkbox,
  DatePicker,
  Descriptions,
  Drawer,
  Empty,
  Flex,
  Form,
  Input,
  InputNumber,
  Select,
  Table,
  Tabs,
  Tag,
  Timeline,
  Typography,
} from "antd";
import dayjs, { type Dayjs } from "dayjs";
import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router";

import { client, unwrap, type Schemas } from "../api";
import { useCan } from "../auth";
import { day, itemLabel, money, when } from "../format";
import { lang, t } from "../i18n";
import { SavedViews } from "../views";
import { ExpiryRadar } from "./Batches";
import { StockCounts } from "./Counts";
import { ErrorState } from "../states";
import { ShelfSelect, WarehouseSelect, shelfName, useHomeWarehouse, useWarehouses } from "../warehouse";
import { MoveDialog } from "./Warehouses";

type Row = Schemas["StockRow"];
const MOVEMENTS: Record<string, string> = {
  receipt: t("Received"),
  adjustment: t("Adjusted"),
  reservation: t("Held for order"),
  release: t("Hold released"),
  shipment: t("Packed for order"),
  return: t("Back in stock"),
  transfer: t("Moved"),
};

/** Available stock as a tag: never colour alone (the number and a word). */
function Level({ available, reorder }: { available: number; reorder: number }) {
  if (available <= 0) return <Tag color="error">{t("Sold out")}</Tag>;
  if (available <= reorder) return <Tag color="warning">Low · {available}</Tag>;
  return <Tag color="success">{available}</Tag>;
}

export function Stock() {
  const [params, setParams] = useSearchParams();
  const can = useCan();
  const byProduct = can("catalog.view"); // the grid picks from the product list
  const tab = params.get("tab") === "grid" && !byProduct ? "skus" : (params.get("tab") ?? "skus");
  return (
    <>
      <Flex justify="space-between" align="center" wrap gap={12} style={{ marginBottom: 4 }}>
        <Typography.Title level={1} style={{ margin: 0 }}>
          {t("Stock")}
        </Typography.Title>
        {can("inventory.update") && (
          <Link to="/inventory/receive">
            <Button type="primary" icon={<ScanOutlined aria-hidden />}>
              {t("Receive stock")}
            </Button>
          </Link>
        )}
      </Flex>
      <Typography.Paragraph type="secondary" className="intro">
        {t("How many boxes you have of every item, and which batches expire soon.")}
      </Typography.Paragraph>
      <Tabs
        activeKey={tab}
        onChange={(t) => setParams({ tab: t })}
        items={[
          { key: "skus", label: t("All items"), children: <SkuList /> },
          ...(byProduct ? [{ key: "grid", label: t("By product"), children: <Grid /> }] : []),
          { key: "radar", label: t("Sell before expiry"), children: <ExpiryRadar /> },
          { key: "lots", label: t("Expiring batches"), children: <Lots /> },
          { key: "counts", label: t("Counts"), children: <StockCounts /> },
        ]}
      />
    </>
  );
}

function SkuList() {
  const [params, setParams] = useSearchParams();
  const [open, setOpen] = useState<string | null>(null);
  const page = Number(params.get("page") ?? 1);
  const warehouse = Number(params.get("warehouse")) || undefined;
  const warehouses = useWarehouses();
  const many = (warehouses.data?.filter((w) => w.is_active).length ?? 0) > 1;
  const query = {
    q: params.get("q") || undefined,
    low: params.get("low") === "1" || undefined,
    warehouse,
    page,
    page_size: 50,
  };
  const rows = useQuery({
    queryKey: ["stock", query],
    queryFn: () => unwrap(client.GET("/api/v1/admin/inventory", { params: { query } })),
    placeholderData: keepPreviousData,
  });
  const set = (k: string, v?: string) => {
    const next = new URLSearchParams(window.location.search);
    if (v) next.set(k, v);
    else next.delete(k);
    if (k !== "page") next.delete("page");
    setParams(next);
  };
  return (
    <>
      <search>
        <Flex wrap gap={8} style={{ marginBottom: 12 }}>
          <Input.Search
            aria-label={t("Search stock")}
            placeholder={t("Product, shade or item code")}
            allowClear
            key={params.get("q") ?? ""}
            defaultValue={params.get("q") ?? ""}
            onSearch={(q) => set("q", q.trim())}
            style={{ width: 280, maxWidth: "100%" }}
          />
          {many && (
            <WarehouseSelect all value={warehouse} onChange={(v) => set("warehouse", v ? String(v) : undefined)} />
          )}
          <Checkbox
            checked={params.get("low") === "1"}
            onChange={(e) => set("low", e.target.checked ? "1" : undefined)}
          >
            {t("Low or sold out only")}
          </Checkbox>
          <SavedViews />
        </Flex>
      </search>
      {rows.error ? (
        <ErrorState error={rows.error} retry={() => rows.refetch()} />
      ) : (
        <div style={{ overflowX: "auto" }}>
          <Table<Row>
            style={{ minWidth: 960 }}
            rowKey="sku_code"
            size="small"
            loading={rows.isFetching}
            dataSource={rows.data?.results}
            onRow={(r) => ({ onClick: () => setOpen(r.sku_code) })}
            pagination={{
              current: page,
              pageSize: 50,
              total: rows.data?.count ?? 0,
              showSizeChanger: false,
              onChange: (p) => set("page", String(p)),
            }}
            columns={[
              {
                title: t("Product"),
                render: (_, r) => (
                  <Flex vertical>
                    <Button
                      type="link"
                      style={{ padding: 0, height: "auto", justifyContent: "flex-start" }}
                      onClick={() => setOpen(r.sku_code)}
                    >
                      {r.product_name} · {r.variant_name}
                    </Button>
                    <span style={{ fontSize: 12 }}>{r.sku_code}</span>
                  </Flex>
                ),
              },
              { title: t("Power or size"), className: "num", render: (_, r) => itemLabel(r.item_label) },
              {
                title: t("Box"),
                align: "right",
                className: "num",
                render: (_, r) => r.attributes.pack_quantity ?? "—",
              },
              { title: t("On hand"), dataIndex: "on_hand", align: "right", className: "num" },
              { title: t("Held for orders"), dataIndex: "reserved", align: "right", className: "num" },
              { title: t("Available"), render: (_, r) => <Level available={r.available} reorder={r.reorder_level} /> },
              { title: t("Next expiry"), dataIndex: "next_expiry", render: (d) => (d ? day(d) : "—") },
              {
                title: t("Shelves"),
                render: (_, r) => {
                  const codes = [...new Set(r.places.map((p) => shelfName(p.shelf_code)))];
                  return codes.length ? (
                    <span className="num">
                      {codes.slice(0, 3).join(", ")}
                      {codes.length > 3 && ` ${t("+{n} more", { n: codes.length - 3 })}`}
                    </span>
                  ) : (
                    "—"
                  );
                },
              },
            ]}
          />
        </div>
      )}
      {open && <SkuDrawer skuCode={open} onClose={() => setOpen(null)} />}
    </>
  );
}

function SkuDrawer({ skuCode, onClose }: { skuCode: string; onClose: () => void }) {
  const can = useCan();
  const queryClient = useQueryClient();
  const { message } = App.useApp();
  const [adjustForm] = Form.useForm<{ lot_id: number; quantity_delta: number; reason: string; note: string }>();
  const [moving, setMoving] = useState<Schemas["StockLot"] | null>(null);
  const detail = useQuery({
    queryKey: ["stock-sku", skuCode],
    queryFn: () =>
      unwrap(client.GET("/api/v1/admin/inventory/{sku_code}", { params: { path: { sku_code: skuCode } } })),
  });
  const refresh = (data: Schemas["SkuStock"], text: string) => {
    queryClient.setQueryData(["stock-sku", skuCode], data);
    void queryClient.invalidateQueries({ queryKey: ["stock"] });
    void message.success(text);
  };
  const adjust = useMutation({
    mutationFn: (body: { lot_id: number; quantity_delta: number; reason: string; note: string }) =>
      unwrap(client.POST("/api/v1/admin/inventory/adjustments", { body: body as Schemas["AdjustInputRequest"] })),
    onSuccess: (data) => {
      adjustForm.resetFields();
      refresh(data, t("Stock adjusted."));
    },
  });
  const reorder = useMutation({
    mutationFn: (level: number) =>
      unwrap(
        client.PUT("/api/v1/admin/inventory/{sku_code}", {
          params: { path: { sku_code: skuCode } },
          body: { reorder_level: level },
        }),
      ),
    onSuccess: (data) => refresh(data, t("Low-stock alert saved.")),
    onError: (error) => void message.error(error.message),
  });
  const d = detail.data;
  return (
    <Drawer open size="large" title={d ? `${d.product_name} · ${d.variant_name}` : skuCode} onClose={onClose}>
      {detail.error && <Alert type="error" showIcon title={detail.error.message} role="alert" />}
      {d && (
        <Flex vertical gap={16}>
          <Descriptions
            size="small"
            column={{ xs: 1, sm: 2 }}
            items={[
              { label: t("Item code"), children: d.sku_code },
              { label: t("Barcode"), children: d.barcode ?? "—" },
              { label: t("Power or size"), children: itemLabel(d.item_label) },
              ...(d.attributes.pack_quantity
                ? [{ label: t("Lenses per box"), children: d.attributes.pack_quantity }]
                : []),
              { label: t("On hand"), children: <span className="num">{d.on_hand}</span> },
              { label: t("Available"), children: <Level available={d.available} reorder={d.reorder_level} /> },
            ]}
          />
          <Card
            size="small"
            title={
              <Typography.Title level={2} style={{ fontSize: 15, margin: 0 }}>
                {t("Where it is")}
              </Typography.Title>
            }
          >
            {d.lots.length ? (
              <Table
                size="small"
                rowKey="id"
                pagination={false}
                dataSource={d.lots}
                scroll={{ x: 720 }}
                columns={[
                  { title: t("Warehouse"), dataIndex: "warehouse_name" },
                  {
                    title: t("Shelf"),
                    render: (_, l) =>
                      l.shelf_code ? (
                        <strong className="num">{l.shelf_code}</strong>
                      ) : (
                        <Tag color="warning">{shelfName(null)}</Tag>
                      ),
                  },
                  {
                    title: t("Batch"),
                    render: (_, l) => <Link to={`/inventory/batches/${l.id}`}>{l.lot_number}</Link>,
                  },
                  { title: t("Expires"), dataIndex: "expiry_date", render: day },
                  { title: t("Boxes"), dataIndex: "quantity_on_hand", align: "right", className: "num" },
                  {
                    title: t("Cost per box"),
                    align: "right",
                    className: "num",
                    render: (_, l) => (l.unit_cost === null ? "—" : money(l.unit_cost)),
                  },
                  {
                    title: "",
                    render: (_, l) =>
                      l.recalled ? (
                        <Tag color="error">{t("Recalled")}</Tag>
                      ) : l.sellable ? (
                        <Tag color="success">{t("Sellable")}</Tag>
                      ) : (
                        <Tag color="error">{t("Too close to expiry")}</Tag>
                      ),
                  },
                  ...(can("inventory.update")
                    ? [
                        {
                          title: "",
                          render: (_: unknown, l: Schemas["StockLot"]) =>
                            !l.recalled && (
                              <Button size="small" onClick={() => setMoving(l)}>
                                {l.shelf_id ? t("Move") : t("Put away")}
                              </Button>
                            ),
                        },
                      ]
                    : []),
                ]}
              />
            ) : (
              <Empty description={t("No boxes in stock.")} />
            )}
          </Card>
          {can("inventory.update") && d.lots.length > 0 && (
            <Card
              size="small"
              title={
                <Typography.Title level={2} style={{ fontSize: 15, margin: 0 }}>
                  {t("Adjust")}
                </Typography.Title>
              }
            >
              {adjust.error && (
                <Alert type="error" showIcon title={adjust.error.message} style={{ marginBottom: 8 }} role="alert" />
              )}
              <Form
                layout="vertical"
                form={adjustForm}
                initialValues={{ lot_id: d.lots[0].id, reason: d.adjust_reasons[0]?.value, note: "" }}
                onFinish={(v) => adjust.mutate(v)}
              >
                <Flex gap={8} wrap>
                  <Form.Item name="lot_id" label={t("Batch")} style={{ minWidth: 160 }}>
                    <Select
                      showSearch
                      optionFilterProp="label"
                      options={d.lots.map((l) => ({
                        value: l.id,
                        label: `${l.lot_number} · ${shelfName(l.shelf_code)} · ${l.warehouse_name}`,
                      }))}
                    />
                  </Form.Item>
                  <Form.Item
                    name="quantity_delta"
                    label={t("Boxes (+ add, − remove)")}
                    rules={[{ required: true, message: t("How many?") }]}
                  >
                    <InputNumber min={-10000} max={10000} />
                  </Form.Item>
                  <Form.Item name="reason" label={t("Reason")} style={{ minWidth: 180 }}>
                    <Select
                      showSearch
                      optionFilterProp="label"
                      // The reasons are a list in Settings › Lists.
                      options={d.adjust_reasons.map((r) => ({
                        value: r.value,
                        label: (lang === "ar" && r.ar) || r.en,
                      }))}
                    />
                  </Form.Item>
                </Flex>
                <Form.Item name="note" label={t("Note (optional)")}>
                  <Input maxLength={200} />
                </Form.Item>
                <Button htmlType="submit" loading={adjust.isPending}>
                  {t("Save adjustment")}
                </Button>
              </Form>
            </Card>
          )}
          {can("inventory.update") && (
            <Flex gap={8} align="center" wrap>
              <label htmlFor="reorder">{t("Low-stock alert at")}</label>
              <InputNumber
                id="reorder"
                min={0}
                max={10000}
                defaultValue={d.reorder_level}
                onBlur={(e) => {
                  const n = Number(e.target.value);
                  if (!Number.isNaN(n) && n !== d.reorder_level) reorder.mutate(n);
                }}
              />
              <Typography.Text type="secondary">{t("boxes or fewer")}</Typography.Text>
            </Flex>
          )}
          <Card
            size="small"
            title={
              <Typography.Title level={2} style={{ fontSize: 15, margin: 0 }}>
                {t("History")}
              </Typography.Title>
            }
          >
            <Timeline
              items={d.movements.map((m) => ({
                title: when(m.created_at),
                content: (
                  <Flex vertical>
                    <span>
                      {MOVEMENTS[m.movement_type] ?? m.movement_type}{" "}
                      <span className="num">{m.quantity_delta > 0 ? `+${m.quantity_delta}` : m.quantity_delta}</span>
                      {m.lot_number && ` · ${t("batch {number}", { number: m.lot_number })}`}
                      {` · ${m.shelf_code ? `${m.warehouse_name}, ${m.shelf_code}` : m.warehouse_name}`}
                      {m.reference && (
                        <>
                          {" · "}
                          <Link to={`/orders/${m.reference}`} style={{ textDecoration: "underline" }}>
                            {m.reference}
                          </Link>
                        </>
                      )}
                    </span>
                    <Typography.Text type="secondary">{[m.note, m.by].filter(Boolean).join(" · ")}</Typography.Text>
                  </Flex>
                ),
              }))}
            />
          </Card>
        </Flex>
      )}
      {moving && d && (
        <MoveDialog
          lot={{
            id: moving.id,
            label: `${d.product_name} · ${d.variant_name} · ${itemLabel(d.item_label)}`,
            lot_number: moving.lot_number,
            boxes: moving.quantity_on_hand,
            shelf_id: moving.shelf_id,
          }}
          warehouseId={moving.warehouse_id}
          onClose={() => setMoving(null)}
        />
      )}
    </Drawer>
  );
}

/** Shade x power: the boxes available in each cell, so gaps in a range show at a glance. */
function Grid() {
  const [params, setParams] = useSearchParams();
  const productId = Number(params.get("product") ?? 0);
  const warehouse = Number(params.get("warehouse")) || undefined;
  const many = (useWarehouses().data?.filter((w) => w.is_active).length ?? 0) > 1;
  const products = useQuery({
    queryKey: ["products", { page_size: 100 }],
    queryFn: () => unwrap(client.GET("/api/v1/admin/products", { params: { query: { page_size: 100 } } })),
  });
  const skus = useQuery({
    queryKey: ["skus", productId, warehouse],
    queryFn: () =>
      unwrap(
        client.GET("/api/v1/admin/products/{product_id}/skus", {
          params: { path: { product_id: productId }, query: { warehouse } },
        }),
      ),
    enabled: productId > 0,
  });
  const { powers, shades, cell } = useMemo(() => {
    const rows = skus.data ?? [];
    // Lens powers run from + to −; anything else (sizes, lengths) sorts as text.
    const powers = [...new Map(rows.map((s) => [s.item_label, Number(s.attributes.lens_power ?? NaN)]))]
      .sort(([a, x], [b, y]) => y - x || a.localeCompare(b, undefined, { numeric: true }))
      .map(([label]) => label);
    const shades = [...new Map(rows.map((s) => [s.variant_code, s.variant_name])).entries()];
    const by = new Map(rows.map((s) => [`${s.variant_code}|${s.item_label}`, s]));
    return { powers, shades, cell: (shade: string, p: string) => by.get(`${shade}|${p}`) };
  }, [skus.data]);

  return (
    <>
      <Select
        aria-label={t("Product")}
        placeholder={t("Choose a product")}
        showSearch
        optionFilterProp="label"
        value={productId || undefined}
        onChange={(id: number) =>
          setParams({ tab: "grid", product: String(id), ...(warehouse ? { warehouse: String(warehouse) } : {}) })
        }
        style={{ width: 320, maxWidth: "100%", marginBottom: 12, marginInlineEnd: 8 }}
        options={(products.data?.results ?? []).map((p) => ({ value: p.id, label: p.product_name }))}
      />
      {many && (
        <WarehouseSelect
          all
          value={warehouse}
          onChange={(v) =>
            setParams({
              tab: "grid",
              ...(productId ? { product: String(productId) } : {}),
              ...(v ? { warehouse: String(v) } : {}),
            })
          }
          style={{ marginBottom: 12 }}
        />
      )}
      {!productId ? (
        <Empty description={t("Choose a product to see the stock of each item.")} />
      ) : skus.error ? (
        <ErrorState error={skus.error} />
      ) : (
        <section style={{ overflowX: "auto" }} tabIndex={0} aria-label={t("Stock of each item")}>
          <table className="num" style={{ borderCollapse: "collapse", fontSize: 13 }}>
            <caption style={{ textAlign: "start", marginBottom: 8, color: "#625D63" }}>
              {t("Boxes available (on hand minus held for orders). Totals across box sizes.")}
            </caption>
            <thead>
              <tr>
                <th scope="col" style={{ textAlign: "start", padding: "6px 10px" }}>
                  {t("Shade or colour")}
                </th>
                {powers.map((p) => (
                  <th key={p} scope="col" style={{ padding: "6px 8px", whiteSpace: "nowrap" }}>
                    <bdi dir="ltr">{p}</bdi>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {shades.map(([code, name]) => (
                <tr key={code}>
                  <th scope="row" style={{ textAlign: "start", padding: "6px 10px", whiteSpace: "nowrap" }}>
                    {name}
                  </th>
                  {powers.map((p) => {
                    const s = cell(code, p);
                    const n = s?.available ?? null;
                    const bg = n === null ? "transparent" : n <= 0 ? "#FBEDEC" : n <= 5 ? "#FBF3E6" : "#EDF5EF";
                    return (
                      <td
                        key={p}
                        style={{ padding: "6px 8px", textAlign: "center", background: bg, border: "1px solid #EFECEC" }}
                      >
                        {n === null ? "—" : n <= 0 ? "0" : n}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
    </>
  );
}

function Lots() {
  const lots = useQuery({ queryKey: ["lots"], queryFn: () => unwrap(client.GET("/api/v1/admin/inventory/lots")) });
  if (lots.error) return <ErrorState error={lots.error} retry={() => lots.refetch()} />;
  return (
    <>
      <Typography.Paragraph type="secondary">
        {t(
          "Batches close to their expiry date are taken off sale every night. Use this list to take them off the shelf, and to sell the next ones first.",
        )}
      </Typography.Paragraph>
      <Table
        rowKey="id"
        size="small"
        loading={lots.isPending}
        dataSource={lots.data}
        pagination={{ pageSize: 50, hideOnSinglePage: true }}
        locale={{ emptyText: t("No batches near expiry.") }}
        columns={[
          { title: t("Product"), render: (_, l) => `${l.product_name} · ${l.variant_name}` },
          { title: t("Item code"), dataIndex: "sku_code" },
          {
            title: t("Batch"),
            render: (_, l) => <Link to={`/inventory/batches/${l.id}`}>{l.lot_number}</Link>,
          },
          {
            title: t("Where"),
            render: (_, l) => `${l.warehouse_name} · ${shelfName(l.shelf_code)}`,
          },
          { title: t("Expires"), dataIndex: "expiry_date", render: day },
          { title: t("Boxes"), dataIndex: "quantity_on_hand", align: "right", className: "num" },
          {
            title: t("Status"),
            render: (_, l) =>
              l.sellable ? (
                <Tag color="warning">{t("Sell first")}</Tag>
              ) : (
                <Tag color="error">{t("Pull from shelf")}</Tag>
              ),
          },
        ]}
      />
    </>
  );
}

type Line = {
  code: string;
  label: string;
  rule: Schemas["StockRow"]["expiry_rule"];
  quantity: number;
  lot_number: string;
  expiry: Dayjs | null;
  unit_cost: number | null;
  shelf: number | null;
};

/** Receiving a delivery: scan or type each box's barcode; lot and expiry carry over until changed. */
export function Receive() {
  const { message } = App.useApp();
  const queryClient = useQueryClient();
  const [lines, setLines] = useState<Line[]>([]);
  const [scan, setScan] = useState("");
  const [scanError, setScanError] = useState("");
  const [lot, setLot] = useState("");
  const [expiry, setExpiry] = useState<Dayjs | null>(null);
  const [cost, setCost] = useState<number | null>(null);
  const [supplier, setSupplier] = useState<number | undefined>();
  const [note, setNote] = useState("");
  const [warehouse, setWarehouse] = useHomeWarehouse();
  const warehouses = useWarehouses();
  const suppliers = useQuery({
    queryKey: ["supplier-names"],
    queryFn: () => unwrap(client.GET("/api/v1/admin/accounts/supplier-names")),
  });
  const scanInput = useRef<HTMLInputElement>(null);
  useEffect(() => scanInput.current?.focus(), []); // the scanner types here, then Enter

  const lookup = useMutation({
    mutationFn: (code: string) => unwrap(client.GET("/api/v1/admin/inventory", { params: { query: { code } } })),
    onSuccess: (page, code) => {
      const sku = page.results[0];
      if (!sku)
        return setScanError(
          t("Nothing has the code {code}. Check the label, or add that item to its product first.", { code }),
        );
      setScanError("");
      setLines((all) => {
        // A frame has no batch or expiry: what's typed above is for the boxes that do.
        const [batch, date] = sku.expiry_rule === "none" ? ["", null] : [lot, expiry];
        const same = all.findIndex((l) => l.code === sku.sku_code && l.lot_number === batch);
        if (same >= 0) return all.map((l, i) => (i === same ? { ...l, quantity: l.quantity + 1 } : l)); // another box
        const label = `${sku.product_name} · ${sku.variant_name} · ${itemLabel(sku.item_label)}`;
        // Suggest the shelf this item already sits on here (the one with most boxes comes first in walking order).
        const shelf = sku.places.find((p) => p.warehouse_id === warehouse && p.shelf_id)?.shelf_id ?? null;
        return [
          ...all,
          {
            code: sku.sku_code,
            label,
            rule: sku.expiry_rule,
            quantity: 1,
            lot_number: batch,
            expiry: date,
            unit_cost: cost,
            shelf,
          },
        ];
      });
    },
    onError: (error) => setScanError(error.message),
  });
  const receive = useMutation({
    mutationFn: () =>
      unwrap(
        client.POST("/api/v1/admin/inventory/receipts", {
          body: {
            note,
            supplier_id: supplier ?? null,
            warehouse_id: warehouse ?? null,
            lines: lines.map((l) => ({
              code: l.code,
              quantity: l.quantity,
              lot_number: l.lot_number,
              expiry_date: l.expiry?.format("YYYY-MM-DD") ?? null,
              shelf_id: l.shelf,
              ...(l.unit_cost != null ? { unit_cost: String(l.unit_cost) } : {}),
            })),
          },
        }),
      ),
    onSuccess: (r) => {
      void message.success(
        t("{boxes} boxes received for {skus} items. They're on sale now.", { boxes: r.boxes, skus: r.skus }),
      );
      setLines([]);
      setNote("");
      void queryClient.invalidateQueries({ queryKey: ["stock"] });
      scanInput.current?.focus();
    },
  });
  const incomplete = lines.some((l) => l.rule === "required" && (!l.lot_number || !l.expiry));
  const set = (i: number, change: Partial<Line>) =>
    setLines((all) => all.map((l, k) => (k === i ? { ...l, ...change } : l)));

  return (
    <>
      <Typography.Title level={1} style={{ marginTop: 0 }}>
        {t("Receive stock")}
      </Typography.Title>
      <Typography.Paragraph type="secondary" className="intro">
        {t(
          "When boxes arrive from the supplier: type the batch number and expiry date printed on them, then scan each box.",
        )}{" "}
        <Link to="/purchase-orders">{t("Delivery for a purchase order? Receive it from the order instead.")}</Link>
      </Typography.Paragraph>
      <Card style={{ marginBottom: 16 }}>
        {/* Labels above the fields: beside them, a long label squeezes the scan box to nothing on narrow rows. */}
        <Form layout="vertical" component="div">
          <Flex wrap gap={12} align="flex-end">
            {(warehouses.data?.filter((w) => w.is_active).length ?? 0) > 0 && (
              <Form.Item label={t("Delivered to")} htmlFor="receive-warehouse" style={{ marginBottom: 0 }}>
                <WarehouseSelect
                  id="receive-warehouse"
                  value={warehouse}
                  onChange={(v) => {
                    if (v) setWarehouse(v);
                    setLines((all) => all.map((l) => ({ ...l, shelf: null }))); // shelves belong to a warehouse
                  }}
                />
              </Form.Item>
            )}
            <Form.Item label={t("Batch number on the boxes")} htmlFor="receive-lot" style={{ marginBottom: 0 }}>
              <Input
                id="receive-lot"
                value={lot}
                onChange={(e) => setLot(e.target.value.trim())}
                maxLength={40}
                style={{ width: 200 }}
              />
            </Form.Item>
            <Form.Item label={t("Expiry date")} htmlFor="receive-expiry" style={{ marginBottom: 0 }}>
              <DatePicker
                id="receive-expiry"
                value={expiry}
                onChange={setExpiry}
                format="D MMM YYYY"
                disabledDate={(d) => d.isBefore(dayjs(), "day")}
              />
            </Form.Item>
            {(suppliers.data?.length ?? 0) > 0 && (
              <Form.Item
                label={t("Supplier")}
                htmlFor="receive-supplier"
                tooltip={t("Who delivered it. Their cost is owed to them until it's paid.")}
                style={{ marginBottom: 0 }}
              >
                <Select
                  id="receive-supplier"
                  allowClear
                  showSearch
                  optionFilterProp="label"
                  value={supplier}
                  onChange={setSupplier}
                  placeholder={t("Pick a supplier")}
                  options={(suppliers.data ?? []).map((x) => ({ value: x.id, label: x.name }))}
                  style={{ width: 200 }}
                />
              </Form.Item>
            )}
            <Form.Item
              label={t("Cost per box (QAR)")}
              htmlFor="receive-cost"
              tooltip={t(
                "From the supplier's invoice. It's how profit is worked out; leave it empty if you don't know yet.",
              )}
              style={{ marginBottom: 0 }}
            >
              <InputNumber
                id="receive-cost"
                value={cost}
                onChange={setCost}
                min={0}
                step={1}
                precision={3}
                className="num"
                style={{ width: 140 }}
              />
            </Form.Item>
            <Form.Item
              label={t("Scan the barcode or type the item code")}
              htmlFor="receive-scan"
              validateStatus={scanError ? "error" : undefined}
              help={scanError || t("Each scan adds a box; batch, expiry and cost come from the fields above.")}
              style={{ marginBottom: 0, flex: 1, minWidth: 260 }}
            >
              <Input
                ref={(el) => {
                  scanInput.current = el?.input ?? null;
                }}
                id="receive-scan"
                value={scan}
                onChange={(e) => setScan(e.target.value)}
                onPressEnter={() => {
                  // Clear at once, so a fast second scan isn't swallowed while the first is looked up.
                  const code = scan.trim();
                  setScan("");
                  if (code) lookup.mutate(code);
                }}
                prefix={<ScanOutlined aria-hidden />}
                autoComplete="off"
                enterKeyHint="go"
              />
            </Form.Item>
          </Flex>
        </Form>
      </Card>
      {receive.error && (
        <Alert type="error" showIcon title={receive.error.message} style={{ marginBottom: 12 }} role="alert" />
      )}
      <Table<Line>
        rowKey={(l) => `${l.code}|${l.lot_number}`}
        size="small"
        pagination={false}
        dataSource={lines}
        locale={{ emptyText: t("Scan the first box to start.") }}
        columns={[
          {
            title: t("Product"),
            render: (_, l) => (
              <Flex vertical>
                <span>{l.label}</span>
                <span style={{ fontSize: 12 }}>{l.code}</span>
              </Flex>
            ),
          },
          {
            title: t("Boxes"),
            render: (_, l, i) => (
              <InputNumber
                aria-label={t("Boxes of {code}", { code: l.code })}
                min={1}
                max={10000}
                value={l.quantity}
                onChange={(q) => set(i, { quantity: q ?? 1 })}
              />
            ),
          },
          {
            title: t("Batch"),
            render: (_, l, i) =>
              l.rule === "none" ? (
                <Typography.Text type="secondary">{t("Not needed")}</Typography.Text>
              ) : (
                <Input
                  aria-label={t("Batch of {code}", { code: l.code })}
                  value={l.lot_number}
                  status={l.lot_number || l.rule !== "required" ? undefined : "error"}
                  onChange={(e) => set(i, { lot_number: e.target.value.trim() })}
                  style={{ width: 150 }}
                />
              ),
          },
          {
            title: t("Expiry"),
            render: (_, l, i) =>
              l.rule === "none" ? (
                <Typography.Text type="secondary">{t("No expiry")}</Typography.Text>
              ) : (
                <DatePicker
                  aria-label={t("Expiry of {code}", { code: l.code })}
                  value={l.expiry}
                  status={l.expiry || l.rule !== "required" ? undefined : "error"}
                  onChange={(d) => set(i, { expiry: d })}
                  format="D MMM YYYY"
                />
              ),
          },
          {
            title: t("Shelf"),
            render: (_, l, i) => (
              <ShelfSelect
                ariaLabel={t("Shelf for {code}", { code: l.code })}
                warehouseId={warehouse}
                value={l.shelf}
                onChange={(shelf) => set(i, { shelf })}
              />
            ),
          },
          {
            title: t("Cost per box (QAR)"),
            render: (_, l, i) => (
              <InputNumber
                aria-label={t("Cost per box of {code}", { code: l.code })}
                value={l.unit_cost}
                onChange={(v) => set(i, { unit_cost: v })}
                min={0}
                step={1}
                precision={3}
                className="num"
                style={{ width: 120 }}
              />
            ),
          },
          {
            title: "",
            render: (_, l, i) => (
              <Button
                aria-label={t("Remove {code}", { code: l.code })}
                icon={<DeleteOutlined aria-hidden />}
                onClick={() => setLines((all) => all.filter((_x, k) => k !== i))}
              />
            ),
          },
        ]}
      />
      {lines.length > 0 && (
        <Form layout="vertical" component="div">
          <Flex wrap gap={12} align="flex-end" style={{ marginTop: 16 }}>
            <Form.Item
              label={t("Note (optional)")}
              htmlFor="receive-note"
              style={{ marginBottom: 0, flex: 1, minWidth: 240 }}
            >
              <Input
                id="receive-note"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder={t("e.g. supplier invoice number")}
                maxLength={255}
              />
            </Form.Item>
            <Button
              type="primary"
              size="large"
              loading={receive.isPending}
              disabled={incomplete}
              onClick={() => receive.mutate()}
            >
              {t("Receive {n} boxes", { n: lines.reduce((n, l) => n + l.quantity, 0) })}
            </Button>
          </Flex>
        </Form>
      )}
      {lines.length > 0 && (
        <Typography.Paragraph type="secondary" style={{ marginTop: 8 }}>
          {lines.some((l) => l.unit_cost == null)
            ? t("Lines without a cost are left out of profit until finance adds it (Accounts › Stock).")
            : t("Delivery cost: {amount}, owed to the supplier until it's paid.", {
                amount: money(lines.reduce((n, l) => n + l.quantity * (l.unit_cost ?? 0), 0)),
              })}
        </Typography.Paragraph>
      )}
      {incomplete && (
        <Typography.Paragraph type="danger" style={{ marginTop: 8 }}>
          {t("Lenses need a batch number and expiry date on every line.")}
        </Typography.Paragraph>
      )}
    </>
  );
}
