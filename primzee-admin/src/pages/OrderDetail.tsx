import {
  CarOutlined,
  CheckCircleOutlined,
  DeleteOutlined,
  InboxOutlined,
  PlusOutlined,
  PrinterOutlined,
  StopOutlined,
} from "@ant-design/icons";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Alert,
  App,
  Breadcrumb,
  Button,
  Card,
  Col,
  Descriptions,
  Drawer,
  Flex,
  Form,
  Input,
  InputNumber,
  Modal,
  Row,
  Select,
  Table,
  Tag,
  Timeline,
  Typography,
} from "antd";
import dayjs from "dayjs";
import { useState } from "react";
import { Link, useParams } from "react-router";

import { client, unwrap, type ApiFailure, type Schemas } from "../api";
import { useCan } from "../auth";
import {
  CARRIER,
  CHANNEL,
  day,
  itemLabel,
  JOB_STATUS,
  LENS_USE,
  money,
  ORDER_STATUS,
  PAYMENT_METHOD,
  PAYMENT_STATUS,
  Phone,
  SHIPMENT_STATUS,
  StatusTag,
  when,
} from "../format";
import { t } from "../i18n";
import { Loading } from "../loading";
import { RecordNotes } from "../notes";
import { ErrorState } from "../states";
import { WarehouseSelect, shelfName, useHomeWarehouse, useWarehouses } from "../warehouse";

/** A payment's own progress (an order's payment status is the summary in the header). */
const PAYMENT_STEP: Record<string, string> = {
  initiated: t("Started"),
  authorized: t("Approved"),
  captured: t("Paid"),
  failed: t("Failed"),
  cancelled: t("Cancelled"),
  refunded: t("Refunded"),
  partially_refunded: t("Partly refunded"),
};
const REFUND_STEP: Record<string, string> = {
  requested: t("To send"),
  processing: t("Awaiting transfer"),
  succeeded: t("Refunded"),
  failed: t("Failed"),
};

type Order = Schemas["StaffOrder"];
type Item = Order["items"][number];
type Pick = { lot_id: number; quantity: number };

/** In one warehouse: first-expiring lots first, spilling into the next lot when one runs short (the default a
 * packer confirms). */
export function fefo(item: Item, warehouseId?: number): Pick[] {
  const picks: Pick[] = [];
  let left = item.quantity;
  for (const lot of item.pickable_lots.filter((l) => warehouseId === undefined || l.warehouse_id === warehouseId)) {
    if (left <= 0) break;
    const take = Math.min(left, lot.quantity_on_hand);
    picks.push({ lot_id: lot.id, quantity: take });
    left -= take;
  }
  return picks;
}

function useAction(number: string) {
  const queryClient = useQueryClient();
  const { message } = App.useApp();
  return useMutation<
    Order,
    ApiFailure,
    { action: "pack" | "ship" | "deliver" | "cancel"; body?: object; done: string }
  >({
    mutationFn: ({ action, body }) =>
      unwrap(
        client.POST(`/api/v1/admin/orders/{order_number}/${action}` as "/api/v1/admin/orders/{order_number}/ship", {
          params: { path: { order_number: number } },
          body: body as Schemas["ShipInputRequest"],
        }),
      ),
    onSuccess: (order, { done }) => {
      queryClient.setQueryData(["order", number], order);
      void queryClient.invalidateQueries({ queryKey: ["orders"] });
      void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
      void message.success(done);
    },
  });
}

export function OrderDetail() {
  const { number = "" } = useParams();
  const order = useQuery({
    queryKey: ["order", number],
    queryFn: () =>
      unwrap(client.GET("/api/v1/admin/orders/{order_number}", { params: { path: { order_number: number } } })),
  });
  const act = useAction(number);
  const allowed = useCan();
  const { modal } = App.useApp();
  const [dialog, setDialog] = useState<"pack" | "ship" | "cancel" | null>(null);

  const crumbs = (
    <Breadcrumb
      className="no-print"
      style={{ marginBottom: 12 }}
      items={[{ title: <Link to="/orders">{t("Orders")}</Link> }, { title: number }]}
    />
  );
  if (order.error)
    return (
      <>
        {crumbs}
        <ErrorState
          page
          error={order.error}
          retry={() => order.refetch()}
          title={t("There's no order {number}.", { number })}
        />
      </>
    );
  if (!order.data)
    return (
      <>
        {crumbs}
        <Loading shape="detail" />
      </>
    );

  const o = order.data;
  const address = o.shipping_address;
  const cod = o.payment_method === "cash_on_delivery";
  const can = (a: string) => o.actions.includes(a as Order["actions"][number]);
  const deliver = () =>
    modal.confirm({
      title: t("Mark as delivered?"),
      content: cod
        ? t("This records {amount} as collected in cash by the courier.", { amount: money(o.total) })
        : t("The customer can then request a return within the return window."),
      okText: t("Mark delivered"),
      onOk: () => act.mutateAsync({ action: "deliver", done: t("{number} delivered.", { number: o.order_number }) }),
    });

  return (
    <>
      {crumbs}
      <Flex justify="space-between" align="flex-start" wrap gap={12} style={{ marginBottom: 16 }}>
        <Flex vertical gap={6}>
          <Typography.Title level={1} style={{ fontSize: 26, margin: 0 }} className="num">
            {o.order_number}
          </Typography.Title>
          <Flex wrap gap={6} align="center">
            <StatusTag status={o.order_status} />
            <StatusTag status={o.payment_status} of={PAYMENT_STATUS} />
            <Typography.Text type="secondary">{t("Placed {date}", { date: when(o.placed_at) })}</Typography.Text>
          </Flex>
        </Flex>
        <Flex wrap gap={8} className="no-print">
          {can("pack") && (
            <Button type="primary" icon={<InboxOutlined aria-hidden />} onClick={() => setDialog("pack")}>
              {t("Pack")}
            </Button>
          )}
          {can("ship") && (
            <Button type="primary" icon={<CarOutlined aria-hidden />} onClick={() => setDialog("ship")}>
              {o.pickup_point ? t("Ready for collection") : t("Ship")}
            </Button>
          )}
          {can("deliver") && (
            <Button type="primary" icon={<CheckCircleOutlined aria-hidden />} onClick={deliver}>
              {o.pickup_point ? t("Mark collected") : t("Mark delivered")}
            </Button>
          )}
          <Button
            icon={<PrinterOutlined aria-hidden />}
            onClick={() => window.open(`/orders/print?numbers=${o.order_number}`, "_blank", "noopener")}
          >
            {t("Packing slip")}
          </Button>
          {can("cancel") && (
            <Button
              danger
              icon={<StopOutlined aria-hidden />}
              onClick={() => setDialog("cancel")}
              style={{ marginInlineStart: 16 }}
            >
              {t("Cancel order")}
            </Button>
          )}
        </Flex>
      </Flex>

      <Row gutter={[16, 16]}>
        <Col xs={24} xl={16}>
          <Flex vertical gap={16}>
            <Card title={t("Items")}>
              <Table
                size="small"
                rowKey="id"
                pagination={false}
                scroll={{ x: 560 }}
                dataSource={o.items}
                columns={[
                  {
                    title: t("Product"),
                    render: (_, i) => (
                      <Flex vertical>
                        <span>{i.product_name}</span>
                        <Typography.Text type="secondary" className="num">
                          {i.sku_code}
                        </Typography.Text>
                        {i.lenses && (
                          <Flex vertical gap={4} align="start" style={{ marginTop: 4 }}>
                            <span>
                              {t("Prescription lenses: {lenses}", {
                                lenses: [
                                  i.lenses.package_name,
                                  i.lenses.lens_index,
                                  LENS_USE[i.lenses.use],
                                  ...i.lenses.extras,
                                ]
                                  .filter(Boolean)
                                  .join(" · "),
                              })}
                              {i.lenses.wearer_name ? ` · ${t("for {name}", { name: i.lenses.wearer_name })}` : ""}
                            </span>
                            {allowed("prescriptions.check") ? (
                              <Link to={`/glasses/${i.lenses.job_id}`}>
                                <StatusTag status={i.lenses.status} of={JOB_STATUS} />
                              </Link>
                            ) : (
                              <StatusTag status={i.lenses.status} of={JOB_STATUS} />
                            )}
                          </Flex>
                        )}
                      </Flex>
                    ),
                  },
                  { title: t("Shade or colour"), dataIndex: "variant_name" },
                  { title: t("Power or size"), render: (_, i) => itemLabel(i.item_label) },
                  { title: t("Boxes"), dataIndex: "quantity", align: "right", className: "num" },
                  { title: t("Unit"), dataIndex: "unit_price", align: "right", className: "num", render: money },
                  { title: t("Total"), dataIndex: "line_total", align: "right", className: "num", render: money },
                ]}
              />
            </Card>

            {o.shipments.map((s, n) => (
              <Card
                key={n}
                title={t("Shipment · {carrier}", { carrier: CARRIER[s.carrier_code] ?? s.carrier_code })}
                extra={<StatusTag status={s.status} of={SHIPMENT_STATUS} />}
              >
                <Descriptions
                  size="small"
                  column={{ xs: 1, sm: 2 }}
                  items={[
                    { label: t("Tracking"), children: s.tracking_number ?? "—" },
                    { label: t("Cash to collect"), children: s.cod_amount ? money(s.cod_amount) : "—" },
                    { label: t("Shipped"), children: when(s.shipped_at) },
                    { label: t("Delivered"), children: when(s.delivered_at) },
                  ]}
                />
                <Table
                  size="small"
                  style={{ marginTop: 12 }}
                  rowKey={(r) => `${r.sku_code}-${r.lot_number}`}
                  pagination={false}
                  dataSource={s.items}
                  columns={[
                    { title: t("Item code"), dataIndex: "sku_code", className: "num" },
                    {
                      title: t("Packed from"),
                      render: (_, r) => (r.warehouse_name ? `${r.warehouse_name} · ${shelfName(r.shelf_code)}` : "—"),
                    },
                    { title: t("Batch"), dataIndex: "lot_number", className: "num" },
                    { title: t("Expires"), dataIndex: "expiry_date", render: day },
                    { title: t("Boxes"), dataIndex: "quantity", align: "right", className: "num" },
                  ]}
                />
              </Card>
            ))}

            <Card title={t("History")}>
              <Timeline
                items={[...o.history].reverse().map((h) => ({
                  title: when(h.at),
                  content: (
                    <Flex vertical>
                      <span>
                        {ORDER_STATUS[h.to_status]?.label ?? h.to_status}
                        {h.by_customer
                          ? ` · ${t("by the customer")}`
                          : h.by
                            ? ` · ${t("by {name}", { name: h.by })}`
                            : ""}
                      </span>
                      {h.note && <Typography.Text type="secondary">{h.note}</Typography.Text>}
                    </Flex>
                  ),
                }))}
              />
            </Card>
          </Flex>
        </Col>

        <Col xs={24} xl={8}>
          <Flex vertical gap={16}>
            {o.cod_refusals > 0 && (
              <Alert
                type="warning"
                showIcon
                title={
                  o.cod_refusals === 1
                    ? t("This phone refused a cash delivery before.")
                    : t("This phone refused {n} cash deliveries before.", { n: o.cod_refusals })
                }
                description={t("Consider calling to confirm before sending it out.")}
              />
            )}
            <RecordNotes type="order" recordKey={o.order_number} />
            <Card title={t("Customer")}>
              <Descriptions
                size="small"
                column={1}
                items={[
                  { label: t("Buyer"), children: o.buyer_name || "—" },
                  { label: t("Mobile"), children: <Phone number={o.customer_phone} /> },
                  {
                    label: t("Email"),
                    children: o.customer_email ? <a href={`mailto:${o.customer_email}`}>{o.customer_email}</a> : "—",
                  },
                  { label: t("Account"), children: o.is_guest ? t("Guest checkout") : t("Registered") },
                ]}
              />
            </Card>
            <Card title={t("Delivery")}>
              <Descriptions
                size="small"
                column={1}
                items={[
                  { label: t("Method"), children: o.shipping_method_name },
                  ...(o.promised_by && !o.delivery_date
                    ? [{ label: t("Arrives by"), children: dayjs(o.promised_by).format("ddd D MMM YYYY") }]
                    : []),
                  ...(o.delivery_date
                    ? [
                        {
                          label: t("Window"),
                          children: `${dayjs(o.delivery_date).format("ddd D MMM YYYY")} · ${o.delivery_window}`,
                        },
                      ]
                    : []),
                  ...(o.pickup_point
                    ? [
                        {
                          label: t("Collects from"),
                          children: `${o.pickup_point.point_name}, ${o.pickup_point.address_text}`,
                        },
                      ]
                    : []),
                  ...(o.pickup_point
                    ? [{ label: t("Collected by"), children: `${address.recipient_name} · ${address.phone_number}` }]
                    : [
                        { label: t("Receiver"), children: address.recipient_name || "—" },
                        { label: t("Receiver's mobile"), children: <Phone number={address.phone_number} /> },
                        {
                          label: t("Address"),
                          children: [
                            address.unit_number && t("Unit {n}", { n: address.unit_number }),
                            address.building_number && t("Building {n}", { n: address.building_number }),
                            address.street_number && t("Street {n}", { n: address.street_number }),
                            address.zone_number && t("Zone {n}", { n: address.zone_number }),
                            address.city,
                          ]
                            .filter(Boolean)
                            .join(", "),
                        },
                        { label: t("Directions"), children: address.address_line || "—" },
                        {
                          label: t("Pin"),
                          children: o.map_url ? (
                            <a href={o.map_url} target="_blank" rel="noreferrer">
                              {t("Open in Maps")}
                            </a>
                          ) : (
                            t("No pin dropped")
                          ),
                        },
                      ]),
                  { label: t("Note"), children: o.customer_note || "—" },
                ]}
              />
            </Card>
            <Card title={t("Payment")}>
              <Descriptions
                size="small"
                column={1}
                items={[
                  { label: t("Method"), children: PAYMENT_METHOD[o.payment_method] ?? "—" },
                  { label: t("From"), children: CHANNEL[o.channel] ?? "—" },
                  { label: t("Subtotal"), children: <span className="num">{money(o.subtotal)}</span> },
                  ...(Number(o.discount) - Number(o.points_discount) > 0
                    ? [
                        {
                          label: t("Discount"),
                          children: (
                            <span className="num">−{money(Number(o.discount) - Number(o.points_discount))}</span>
                          ),
                        },
                      ]
                    : []),
                  ...(o.points_redeemed > 0
                    ? [
                        {
                          label: t("Points ({n})", { n: o.points_redeemed }),
                          children: <span className="num">−{money(o.points_discount)}</span>,
                        },
                      ]
                    : []),
                  {
                    label: t("Delivery"),
                    children: <span className="num">{money(Number(o.shipping) - Number(o.cod_fee))}</span>,
                  },
                  ...(Number(o.cod_fee) > 0
                    ? [
                        {
                          label: t("Cash on delivery fee"),
                          children: <span className="num">{money(o.cod_fee)}</span>,
                        },
                      ]
                    : []),
                  {
                    label: t("Total"),
                    children: (
                      <Typography.Text strong className="num">
                        {money(o.total)}
                      </Typography.Text>
                    ),
                  },
                ]}
              />
              {o.payments.map((p, n) => (
                <Flex key={n} justify="space-between" wrap gap={6} style={{ marginTop: 8 }}>
                  <span>
                    {p.payment_method === "wallet" && o.customer_id ? (
                      <Link to={`/customers/${o.customer_id}#wallet`}>{t("Paid from the customer's wallet")}</Link>
                    ) : (
                      (PAYMENT_METHOD[p.payment_method] ?? p.payment_method)
                    )}
                    {p.failure_message && (
                      <Typography.Text type="danger" style={{ display: "block" }}>
                        {p.failure_message}
                      </Typography.Text>
                    )}
                  </span>
                  <Flex gap={8} align="center">
                    <span className="num">{money(p.amount)}</span>
                    <Tag>{PAYMENT_STEP[p.payment_status] ?? p.payment_status}</Tag>
                  </Flex>
                </Flex>
              ))}
              {o.refunds.map((r, n) => (
                <Alert
                  key={n}
                  style={{ marginTop: 8 }}
                  type={r.refund_status === "succeeded" ? "success" : "warning"}
                  showIcon
                  title={t("Refund {amount} · {status}", {
                    amount: money(r.refund_amount),
                    status: REFUND_STEP[r.refund_status] ?? r.refund_status,
                  })}
                  description={r.refund_reason}
                />
              ))}
            </Card>
          </Flex>
        </Col>
      </Row>

      {dialog === "pack" && <PackDrawer order={o} act={act} onClose={() => setDialog(null)} />}
      <ShipModal open={dialog === "ship"} order={o} act={act} onClose={() => setDialog(null)} />
      <CancelModal open={dialog === "cancel"} order={o} act={act} onClose={() => setDialog(null)} />
    </>
  );
}

type Act = ReturnType<typeof useAction>;

/** Boxes of an item on this warehouse's shelves that can be packed. */
const boxesIn = (item: Item, warehouseId?: number) =>
  item.pickable_lots.filter((l) => l.warehouse_id === warehouseId).reduce((n, l) => n + l.quantity_on_hand, 0);

function PackDrawer({ order, act, onClose }: { order: Order; act: Act; onClose: () => void }) {
  const can = useCan();
  const [home, setHome] = useHomeWarehouse();
  const warehouses = useWarehouses();
  const active = (warehouses.data ?? []).filter((w) => w.is_active);
  // Where every box is: this browser's warehouse if it can, else the first that can, else this browser's. Worked
  // out on every render, so it's right once the warehouses have loaded.
  const whole = (id?: number) => order.items.every((i) => boxesIn(i, id) >= i.quantity);
  const [chosen, setChosen] = useState<number>();
  const warehouse = chosen ?? (whole(home) ? home : (active.find((w) => whole(w.id))?.id ?? home));
  const [edited, setEdited] = useState<Record<number, Pick[]> | null>(null);
  const picks = edited ?? Object.fromEntries(order.items.map((i) => [i.id, fefo(i, warehouse)]));
  const packIn = (id?: number) => {
    setChosen(id);
    if (id) setHome(id);
    setEdited(null);
  };
  const set = (itemId: number, rows: Pick[]) => setEdited({ ...picks, [itemId]: rows });
  const complete = order.items.every((i) => (picks[i.id] ?? []).reduce((n, p) => n + p.quantity, 0) === i.quantity);

  return (
    <Drawer
      open
      size="large"
      title={t("Pack {number}", { number: order.order_number })}
      onClose={onClose}
      footer={
        <Flex justify="flex-end" gap={8}>
          <Button
            type="primary"
            disabled={!complete}
            loading={act.isPending}
            onClick={() =>
              act.mutate(
                {
                  action: "pack",
                  done: t("{number} packed.", { number: order.order_number }),
                  body: {
                    picks: Object.entries(picks).flatMap(([id, rows]) =>
                      rows.map((r) => ({ order_item_id: Number(id), ...r })),
                    ),
                  },
                },
                { onSuccess: onClose },
              )
            }
          >
            {t("Confirm packed")}
          </Button>
        </Flex>
      }
    >
      <Typography.Paragraph type="secondary">
        {t(
          "Take each box from the shelf and batch shown (the one that expires first comes first) and check the batch number on the box. Batches too close to expiry are never offered.",
        )}
      </Typography.Paragraph>
      {active.length > 0 && (
        <Form layout="vertical" component="div">
          <Form.Item
            label={t("Pack in")}
            htmlFor="pack-in"
            extra={t("All of an order's boxes are packed in one warehouse.")}
          >
            <WarehouseSelect id="pack-in" value={warehouse} onChange={packIn} />
          </Form.Item>
        </Form>
      )}
      {act.error && <Alert type="error" showIcon title={act.error.message} style={{ marginBottom: 12 }} role="alert" />}
      <Flex vertical gap={12}>
        {order.items.map((item) => {
          const rows = picks[item.id] ?? [];
          const picked = rows.reduce((n, p) => n + p.quantity, 0);
          const lots = item.pickable_lots.filter((l) => l.warehouse_id === warehouse);
          const here = boxesIn(item, warehouse);
          const name = active.find((w) => w.id === warehouse)?.warehouse_name ?? "";
          const elsewhere = item.pickable_lots.length > lots.length;
          return (
            <Card
              key={item.id}
              size="small"
              title={`${item.product_name} · ${item.variant_name} · ${itemLabel(item.item_label)}`}
              extra={
                <Tag color={picked === item.quantity ? "success" : "warning"} className="num">
                  {t("{picked} of {quantity} boxes", { picked, quantity: item.quantity })}
                </Tag>
              }
            >
              {here < item.quantity && elsewhere && (
                <Alert
                  type="warning"
                  showIcon
                  style={{ marginBottom: 8 }}
                  title={
                    item.quantity === 1
                      ? t("{warehouse} doesn't have this box.", { warehouse: name })
                      : t("{warehouse} has {n} of the {quantity} boxes.", {
                          warehouse: name,
                          n: here,
                          quantity: item.quantity,
                        })
                  }
                  description={
                    !can("inventory.update") ? (
                      t("Ask the stock team to move the rest here with a transfer.")
                    ) : (
                      <Link
                        to={`/inventory/transfers/new?from=${item.pickable_lots.find((l) => l.warehouse_id !== warehouse)?.warehouse_id ?? ""}&to=${warehouse}&sku=${encodeURIComponent(item.sku_code)}`}
                      >
                        {t("Move the rest here with a transfer")}
                      </Link>
                    )
                  }
                />
              )}
              {lots.length === 0 ? (
                !elsewhere && (
                  <Alert
                    type="error"
                    showIcon
                    title={t("No batch of this item can be packed")}
                    description={t("Nothing in stock has enough shelf life. Receive new stock, or cancel the order.")}
                  />
                )
              ) : (
                <Flex vertical gap={8}>
                  {rows.map((row, n) => (
                    <Flex key={n} gap={8} wrap align="center">
                      <Select
                        aria-label={t("Batch for {sku_code}, row {value}", { sku_code: item.sku_code, value: n + 1 })}
                        value={row.lot_id}
                        style={{ minWidth: 280, flex: 1 }}
                        onChange={(lot_id: number) =>
                          set(
                            item.id,
                            rows.map((r, k) => (k === n ? { ...r, lot_id } : r)),
                          )
                        }
                        options={lots.map((l) => ({
                          value: l.id,
                          label:
                            l.lot_number === "NO-BATCH" // kept without a batch number (lashes, frames)
                              ? t("{shelf} · {quantity_on_hand} there", {
                                  shelf: shelfName(l.shelf_code),
                                  quantity_on_hand: l.quantity_on_hand,
                                })
                              : t("{shelf} · batch {lot_number} · expires {date} · {quantity_on_hand} there", {
                                  shelf: shelfName(l.shelf_code),
                                  lot_number: l.lot_number,
                                  date: day(l.expiry_date),
                                  quantity_on_hand: l.quantity_on_hand,
                                }),
                        }))}
                      />
                      <InputNumber
                        aria-label={t("Boxes from this batch, row {value}", { value: n + 1 })}
                        min={1}
                        max={lots.find((l) => l.id === row.lot_id)?.quantity_on_hand ?? item.quantity}
                        value={row.quantity}
                        onChange={(q) =>
                          set(
                            item.id,
                            rows.map((r, k) => (k === n ? { ...r, quantity: q ?? 1 } : r)),
                          )
                        }
                      />
                      <Button
                        aria-label={t("Remove this batch")}
                        icon={<DeleteOutlined aria-hidden />}
                        disabled={rows.length === 1}
                        onClick={() =>
                          set(
                            item.id,
                            rows.filter((_, k) => k !== n),
                          )
                        }
                      />
                    </Flex>
                  ))}
                  {picked < item.quantity && (
                    <Button
                      type="dashed"
                      icon={<PlusOutlined aria-hidden />}
                      onClick={() => set(item.id, [...rows, { lot_id: lots[0].id, quantity: item.quantity - picked }])}
                    >
                      {t("Split across another batch")}
                    </Button>
                  )}
                </Flex>
              )}
            </Card>
          );
        })}
      </Flex>
    </Drawer>
  );
}

function ShipModal({ open, order, act, onClose }: { open: boolean; order: Order; act: Act; onClose: () => void }) {
  const [form] = Form.useForm<{ tracking_number?: string }>();
  const pickup = Boolean(order.pickup_point);
  const own = pickup || order.shipments[0]?.carrier_code === "primzee";
  return (
    <Modal
      open={open}
      title={
        pickup
          ? t("{order_number} ready for collection?", { order_number: order.order_number })
          : t("Ship {number}", { number: order.order_number })
      }
      okText={pickup ? t("Mark ready") : t("Mark shipped")}
      confirmLoading={act.isPending}
      onCancel={onClose}
      onOk={() => form.submit()}
      destroyOnHidden
    >
      <Form
        form={form}
        layout="vertical"
        preserve={false}
        onFinish={(body) =>
          act.mutate(
            { action: "ship", body, done: t("{number} shipped.", { number: order.order_number }) },
            { onSuccess: onClose },
          )
        }
      >
        <Form.Item
          label={t("Tracking number")}
          name="tracking_number"
          extra={
            pickup
              ? t(
                  "Pickup: leave empty. A message tells the customer it's ready to collect, by WhatsApp or email where we have them.",
                )
              : own
                ? t("PRIMZEE same-day delivery: leave empty.")
                : t("The courier's waybill (AWB) number.")
          }
          rules={[{ required: !own, message: t("Enter the waybill number from the courier label.") }, { max: 60 }]}
        >
          <Input autoComplete="off" />
        </Form.Item>
        {act.error && <Alert type="error" showIcon title={act.error.message} role="alert" />}
      </Form>
    </Modal>
  );
}

function CancelModal({ open, order, act, onClose }: { open: boolean; order: Order; act: Act; onClose: () => void }) {
  const [form] = Form.useForm<{ reason: string }>();
  const packed = ["packed", "shipped"].includes(order.order_status);
  // optical.models.MAKING: the lenses are at the lab, back for checking, or made
  const making = order.items.some((i) => ["at_lab", "quality", "ready"].includes(i.lenses?.status ?? ""));
  return (
    <Modal
      open={open}
      title={t("Cancel {number}?", { number: order.order_number })}
      okText={t("Cancel order")}
      okButtonProps={{ danger: true }}
      cancelText={t("Keep order")}
      confirmLoading={act.isPending}
      onCancel={onClose}
      onOk={() => form.submit()}
      destroyOnHidden
    >
      {making && (
        <Alert
          type="warning"
          showIcon
          style={{ marginBottom: 12 }}
          title={t("The lenses for this order are already being made.")}
          description={t(
            "Cancelling also cancels the glasses job here, but the lab isn't told. Contact the lab yourself.",
          )}
        />
      )}
      <Typography.Paragraph>
        {packed
          ? t("The packed boxes go back on the shelf, into the batches they came from.")
          : t("Reserved stock is released for other customers.")}{" "}
        {order.payment_status === "paid" && t("A refund request is created for finance.")} {t("This can't be undone.")}
      </Typography.Paragraph>
      <Form
        form={form}
        layout="vertical"
        preserve={false}
        onFinish={(body) =>
          act.mutate(
            { action: "cancel", body, done: t("{number} cancelled.", { number: order.order_number }) },
            { onSuccess: onClose },
          )
        }
      >
        <Form.Item
          label={t("Reason")}
          name="reason"
          rules={[{ required: true, message: t("Say why, for the order history.") }]}
        >
          <Input.TextArea maxLength={255} showCount rows={3} />
        </Form.Item>
        {act.error && <Alert type="error" showIcon title={act.error.message} role="alert" />}
      </Form>
    </Modal>
  );
}
