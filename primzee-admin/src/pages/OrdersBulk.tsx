import { CarOutlined, CheckCircleOutlined, CloseOutlined, InboxOutlined, PrinterOutlined } from "@ant-design/icons";
import { useQueries, useQueryClient } from "@tanstack/react-query";
import { Alert, App, Button, Flex, Input, Modal, Progress, Table, Tag, Typography } from "antd";
import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router";

import { client, unwrap, type Schemas } from "../api";
import { CARRIER, money, PAYMENT_METHOD, power, when } from "../format";
import { planBatches, type PackLine } from "../batches";
import { t } from "../i18n";
import { Loading } from "../loading";
import { State } from "../states";
import { WarehouseSelect, shelfName, useHomeWarehouse, useWarehouses } from "../warehouse";

type Order = Schemas["StaffOrder"];
type Action = "pack" | "ship" | "deliver";

function useOrders(numbers: string[], enabled = true) {
  return useQueries({
    queries: numbers.map((n) => ({
      queryKey: ["order", n],
      queryFn: () =>
        unwrap(client.GET("/api/v1/admin/orders/{order_number}", { params: { path: { order_number: n } } })),
      enabled,
    })),
  });
}

const run = (action: Action, number: string, body?: object) =>
  unwrap(
    client.POST(`/api/v1/admin/orders/{order_number}/${action}` as "/api/v1/admin/orders/{order_number}/ship", {
      params: { path: { order_number: number } },
      body: body as Schemas["ShipInputRequest"],
    }),
  );

const line = (i: Order["items"][number]) => {
  const p = i.attributes.lens_power;
  return `${i.product_name} · ${i.variant_name}${p !== undefined ? ` · ${power(p)}` : ""} × ${i.quantity}`;
};

/**
 * Shown above the orders table once rows are ticked: the next step for all of them at once, plus printing.
 * Every order still goes through its own API call, so each keeps its own checks and history.
 */
export function BulkBar({ status, numbers, onClear }: { status: string; numbers: string[]; onClear: () => void }) {
  const [open, setOpen] = useState<Action | null>(null);
  const next: Action | null =
    status === "processing" ? "pack" : status === "packed" ? "ship" : status === "shipped" ? "deliver" : null;
  return (
    <section className="bulk-bar" aria-label={t("Selected orders")}>
      <Flex align="center" gap={8} wrap>
        <strong>{t("{n} selected", { n: numbers.length })}</strong>
        <Button
          icon={<PrinterOutlined aria-hidden />}
          onClick={() => window.open(`/orders/print?numbers=${numbers.join(",")}`, "_blank", "noopener")}
        >
          {t("Print packing slips")}
        </Button>
        {next === "pack" && (
          <Button type="primary" icon={<InboxOutlined aria-hidden />} onClick={() => setOpen("pack")}>
            {t("Mark packed")}
          </Button>
        )}
        {next === "ship" && (
          <Button type="primary" icon={<CarOutlined aria-hidden />} onClick={() => setOpen("ship")}>
            {t("Mark shipped")}
          </Button>
        )}
        {next === "deliver" && (
          <Button type="primary" icon={<CheckCircleOutlined aria-hidden />} onClick={() => setOpen("deliver")}>
            {t("Mark delivered")}
          </Button>
        )}
        <Button
          type="text"
          icon={<CloseOutlined aria-hidden />}
          onClick={onClear}
          style={{ marginInlineStart: "auto" }}
        >
          {t("Clear selection")}
        </Button>
        {open && (
          <BulkModal
            action={open}
            numbers={numbers}
            onClose={(done) => {
              setOpen(null);
              if (done) onClear();
            }}
          />
        )}
      </Flex>
    </section>
  );
}

type Outcome = { number: string; ok: boolean; message: string };

function BulkModal({
  action,
  numbers,
  onClose,
}: {
  action: Action;
  numbers: string[];
  onClose: (done: boolean) => void;
}) {
  const queryClient = useQueryClient();
  const { message } = App.useApp();
  const orders = useOrders(numbers);
  const [tracking, setTracking] = useState<Record<string, string>>({});
  const [outcomes, setOutcomes] = useState<Outcome[] | null>(null);
  const [busy, setBusy] = useState(false);
  const loaded = orders.every((q) => q.data && !q.isFetching); // plan on fresh stock, not a cached page
  const list = orders.flatMap((q) => (q.data ? [q.data] : []));

  const [warehouse, setWarehouse] = useHomeWarehouse();
  const anyWarehouse = (useWarehouses().data?.filter((w) => w.is_active).length ?? 0) > 0;
  const plans = planBatches(list, warehouse);
  const packPlan = (o: Order) => plans.get(o.order_number) ?? { lines: [], ready: false };
  const ready = (o: Order) => (action === "pack" ? packPlan(o).ready : o.actions.includes(action));
  const cash = list
    .filter((o) => o.payment_method === "cash_on_delivery" && o.payment_status !== "paid")
    .reduce((n, o) => n + Number(o.total), 0);

  const go = async () => {
    setBusy(true);
    const done: Outcome[] = [];
    for (const o of [...list].sort((a, b) => a.placed_at.localeCompare(b.placed_at)).filter(ready)) {
      try {
        if (action === "pack")
          await run("pack", o.order_number, {
            picks: packPlan(o).lines.flatMap((l) => l.picks.map((p) => ({ order_item_id: l.item.id, ...p }))),
          });
        else if (action === "ship")
          await run("ship", o.order_number, { tracking_number: tracking[o.order_number] ?? "" });
        else await run("deliver", o.order_number);
        done.push({ number: o.order_number, ok: true, message: "" });
      } catch (error) {
        done.push({ number: o.order_number, ok: false, message: (error as Error).message });
      }
      setOutcomes([...done]);
    }
    setBusy(false);
    for (const n of numbers) void queryClient.invalidateQueries({ queryKey: ["order", n] });
    void queryClient.invalidateQueries({ queryKey: ["orders"] });
    void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
    void queryClient.invalidateQueries({ queryKey: ["badges"] });
    const ok = done.filter((d) => d.ok).length;
    if (ok) void message.success(t("{n} orders updated.", { n: ok }));
  };

  const title = {
    pack: t("Mark {n} orders as packed", { n: numbers.length }),
    ship: t("Mark {n} orders as shipped", { n: numbers.length }),
    deliver: t("Mark {n} orders as delivered", { n: numbers.length }),
  }[action];
  const finished = outcomes !== null && !busy;

  return (
    <Modal
      open
      width={880}
      title={title}
      onCancel={() => onClose(finished)}
      footer={
        finished ? (
          <Button type="primary" onClick={() => onClose(true)}>
            {t("Done")}
          </Button>
        ) : (
          <Flex justify="end" gap={8}>
            <Button onClick={() => onClose(false)} disabled={busy}>
              {t("Cancel")}
            </Button>
            <Button type="primary" loading={busy} disabled={!loaded || !list.some(ready)} onClick={() => void go()}>
              {t("Confirm {n} orders", { n: list.filter(ready).length })}
            </Button>
          </Flex>
        )
      }
    >
      {!loaded ? (
        <Loading shape="table" />
      ) : finished ? (
        <Flex vertical gap={8}>
          <Alert
            type={outcomes.every((o) => o.ok) ? "success" : "warning"}
            showIcon
            title={t("{ok} of {all} done.", { ok: outcomes.filter((o) => o.ok).length, all: outcomes.length })}
          />
          {Object.entries(
            outcomes
              .filter((o) => !o.ok)
              .reduce<Record<string, string[]>>(
                (all, o) => ({ ...all, [o.message]: [...(all[o.message] ?? []), o.number] }),
                {},
              ),
          ).map(([reason, failed]) => (
            <Alert
              key={reason}
              type="error"
              title={reason}
              description={t("Not done, still waiting: {list}", { list: failed.join(", ") })}
            />
          ))}
        </Flex>
      ) : (
        <>
          <Typography.Paragraph type="secondary">
            {action === "pack"
              ? t(
                  "Check each box against the batch shown, the one that expires first. Orders without enough stock are left for you to pack from their own page.",
                )
              : action === "ship"
                ? t(
                    "Hand the boxes to the courier or driver. Add the courier's waybill number where there is one; leave it empty for your own drivers and pickups.",
                  )
                : t("Only confirm orders the customer has received.")}
          </Typography.Paragraph>
          {action === "pack" && anyWarehouse && (
            <Flex gap={8} align="center" wrap style={{ marginBottom: 12 }}>
              <label htmlFor="bulk-pack-in">{t("Pack in")}</label>
              <WarehouseSelect id="bulk-pack-in" value={warehouse} onChange={(v) => v && setWarehouse(v)} />
            </Flex>
          )}
          {action === "deliver" && cash > 0 && (
            <Alert
              type="info"
              showIcon
              style={{ marginBottom: 12 }}
              title={t("This records {amount} as cash collected by the courier.", { amount: money(cash) })}
            />
          )}
          {busy && outcomes && <Progress percent={Math.round((outcomes.length / list.filter(ready).length) * 100)} />}
          <Table<Order>
            size="small"
            rowKey="order_number"
            pagination={false}
            dataSource={list}
            scroll={{ x: 640, y: 420 }}
            columns={[
              { title: t("Order"), dataIndex: "order_number", width: 150 },
              {
                title: action === "pack" ? t("Boxes and batches") : t("What's in it"),
                render: (_, o) =>
                  action === "pack" ? (
                    <Flex vertical gap={2}>
                      {packPlan(o).lines.map((l) => (
                        <span key={l.item.id}>
                          {line(l.item)}
                          <Typography.Text
                            type={l.covered ? "secondary" : "danger"}
                            style={{ display: "block", fontSize: 13 }}
                          >
                            {l.covered
                              ? t("Batch {list}", {
                                  list: l.picks
                                    .map((p) => {
                                      const lot = l.item.pickable_lots.find((x) => x.id === p.lot_id);
                                      return `${shelfName(lot?.shelf_code)} · ${lot?.lot_number} × ${p.quantity}`;
                                    })
                                    .join(", "),
                                })
                              : t("Not enough boxes with enough shelf life in this warehouse")}
                          </Typography.Text>
                        </span>
                      ))}
                    </Flex>
                  ) : (
                    o.items.map(line).join(", ")
                  ),
              },
              ...(action === "ship"
                ? [
                    {
                      title: t("Waybill number"),
                      width: 220,
                      render: (_: unknown, o: Order) => (
                        <Input
                          aria-label={t("Waybill number for {number}", { number: o.order_number })}
                          placeholder={o.pickup_point ? t("Pickup: not needed") : t("Optional")}
                          value={tracking[o.order_number] ?? ""}
                          onChange={(e) => setTracking({ ...tracking, [o.order_number]: e.target.value })}
                        />
                      ),
                    },
                  ]
                : []),
              {
                title: t("Status"),
                width: 120,
                render: (_, o) =>
                  ready(o) ? <Tag color="success">{t("Ready")}</Tag> : <Tag color="warning">{t("Skipped")}</Tag>,
              },
            ]}
          />
        </>
      )}
    </Modal>
  );
}

/** /orders/print?numbers=A,B: one packing slip per page, then the browser's print dialog. */
export function PackingSlips() {
  const [params] = useSearchParams();
  const numbers = (params.get("numbers") ?? "").split(",").filter(Boolean).slice(0, 50);
  const orders = useOrders(numbers);
  const [warehouse] = useHomeWarehouse();
  const warehouseName = useWarehouses().data?.find((w) => w.id === warehouse)?.warehouse_name;
  const plans = planBatches(
    orders.flatMap((q) => (q.data ? [q.data] : [])),
    warehouse,
  );
  const loaded = orders.length > 0 && orders.every((q) => !q.isPending);
  useEffect(() => {
    // The tab title is what browsers print at the top of a page if their header is on: keep it to the brand.
    const before = document.title;
    document.title = "PRIMZEE";
    document.documentElement.classList.add("printing-slips");
    return () => {
      document.title = before;
      document.documentElement.classList.remove("printing-slips");
    };
  }, []);
  useEffect(() => {
    if (loaded) setTimeout(() => window.print(), 300);
  }, [loaded]);
  if (!numbers.length)
    return (
      <State
        icon={<PrinterOutlined />}
        title={t("Choose orders to print from the Orders list.")}
        actions={
          <Link to="/orders">
            <Button type="primary">{t("Go to Orders")}</Button>
          </Link>
        }
      />
    );
  if (!loaded) return <Loading shape="detail" />;
  return (
    <div className="slips">
      <h1 className="sr-only">{t("Packing slips")}</h1>
      <Flex className="no-print" gap={8} style={{ marginBottom: 16 }}>
        <Button type="primary" icon={<PrinterOutlined aria-hidden />} onClick={() => window.print()}>
          {t("Print")}
        </Button>
        <Typography.Text type="secondary">
          {t("{n} packing slips, one per page.", { n: numbers.length })}
        </Typography.Text>
      </Flex>
      {orders.map((q, i) =>
        q.data ? (
          <Slip
            key={numbers[i]}
            order={q.data}
            plan={plans.get(q.data.order_number)?.lines ?? []}
            warehouse={warehouseName}
          />
        ) : (
          <Alert key={numbers[i]} type="error" title={`${numbers[i]}: ${q.error?.message}`} />
        ),
      )}
    </div>
  );
}

function Slip({ order: o, plan, warehouse }: { order: Order; plan: PackLine[]; warehouse?: string }) {
  const a = o.shipping_address;
  const packed = o.shipments.flatMap((s) => s.items);
  // Each line's shelves and batches; lines in shelf order, so the packer walks the aisles once.
  const where = new Map(
    o.items.map((i) => {
      const lots = new Map(i.pickable_lots.map((l) => [l.id, l]));
      const rows = packed.length
        ? packed.filter((p) => p.sku_code === i.sku_code).map((p) => [p.shelf_code, p.lot_number, p.quantity] as const)
        : (plan.find((l) => l.item.id === i.id)?.picks ?? []).map(
            (p) => [lots.get(p.lot_id)?.shelf_code, lots.get(p.lot_id)?.lot_number, p.quantity] as const,
          );
      return [i.id, rows];
    }),
  );
  const first = (id: number) => where.get(id)?.[0]?.[0] ?? "~"; // no shelf last
  const items = [...o.items].sort((x, y) => first(x.id).localeCompare(first(y.id)));
  const from = packed[0]?.warehouse_name ?? warehouse;
  const cod = o.payment_method === "cash_on_delivery" && o.payment_status !== "paid";
  return (
    <section className="slip" aria-label={t("Packing slip {number}", { number: o.order_number })}>
      <Flex justify="space-between" align="flex-start" gap={16}>
        <div>
          <span className="wordmark" style={{ fontSize: 22 }}>
            PRIMZEE
          </span>
          <h2 style={{ margin: "8px 0 0", fontSize: 20 }}>{o.order_number}</h2>
          <span>{when(o.placed_at)}</span>
          {from && (
            <div>
              {packed.length
                ? t("Packed in {warehouse}", { warehouse: from })
                : t("Pack in {warehouse}", { warehouse: from })}
            </div>
          )}
        </div>
        <div style={{ textAlign: "end" }}>
          <strong>{o.pickup_point ? t("Customer collects") : o.shipping_method_name}</strong>
          {o.delivery_date && (
            <div>
              {o.delivery_date} · {o.delivery_window}
            </div>
          )}
          {o.shipments[0] && <div>{CARRIER[o.shipments[0].carrier_code] ?? o.shipments[0].carrier_code}</div>}
        </div>
      </Flex>
      <div className="slip__to">
        <strong>{o.pickup_point ? t("Collects from") : t("Deliver to")}</strong>
        {o.pickup_point ? (
          <p>
            {o.pickup_point.point_name}, {o.pickup_point.address_text}
            <br />
            {a.recipient_name} · {a.phone_number}
          </p>
        ) : (
          <p>
            {a.recipient_name} · {a.phone_number}
            <br />
            {[
              a.unit_number && t("Unit {n}", { n: a.unit_number }),
              a.building_number && t("Building {n}", { n: a.building_number }),
              a.street_number && t("Street {n}", { n: a.street_number }),
              a.zone_number && t("Zone {n}", { n: a.zone_number }),
              a.city,
            ]
              .filter(Boolean)
              .join(", ")}
            {a.address_line && (
              <>
                <br />
                {a.address_line}
              </>
            )}
          </p>
        )}
      </div>
      <table className="slip__items">
        <thead>
          <tr>
            <th scope="col">{t("Product")}</th>
            <th scope="col">{t("Power")}</th>
            <th scope="col">{t("Boxes")}</th>
            <th scope="col">{packed.length ? t("Packed from shelf · batch") : t("Take from shelf · batch")}</th>
          </tr>
        </thead>
        <tbody>
          {items.map((i) => {
            const batches = (where.get(i.id) ?? []).map(
              ([shelf, lot, n]) => `${shelfName(shelf)} · ${lot ?? "—"} × ${n}`,
            );
            return (
              <tr key={i.id}>
                <td>
                  {i.product_name} · {i.variant_name}
                  <div className="slip__code">{i.sku_code}</div>
                </td>
                <td className="num">{power(i.attributes.lens_power)}</td>
                <td className="num">{i.quantity}</td>
                <td className="num">{batches.length ? batches.map((b) => <div key={b}>{b}</div>) : "—"}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <Flex justify="space-between" gap={16} className="slip__foot">
        <span>{o.customer_note && `${t("Note")}: ${o.customer_note}`}</span>
        <strong>
          {cod
            ? t("Collect {amount} in cash", { amount: money(o.total) })
            : t("Paid · {method}", { method: PAYMENT_METHOD[o.payment_method] ?? o.payment_method })}
        </strong>
      </Flex>
    </section>
  );
}
