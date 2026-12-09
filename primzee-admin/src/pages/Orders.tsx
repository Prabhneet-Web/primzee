import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Button, Card, DatePicker, Flex, Input, Select, Table, Tag, Typography } from "antd";
import type { TableProps } from "antd";
import dayjs from "dayjs";
import { useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";

import { client, unwrap, type Schemas } from "../api";
import { CHANNEL, day, money, ORDER_STATUS, PAYMENT_METHOD, PAYMENT_STATUS, StatusTag, when } from "../format";
import { lang, t } from "../i18n";
import { SavedViews } from "../views";
import { BulkBar } from "./OrdersBulk";
import { ErrorState } from "../states";
import { useWarehouses } from "../warehouse";

type Row = Schemas["StaffOrderRow"];

// Tabs follow the fulfilment flow; each maps to one or more order statuses.
const TABS: { key: string; label: string; statuses: string[] }[] = [
  { key: "processing", label: t("To pack"), statuses: ["processing"] },
  { key: "packed", label: t("Packed"), statuses: ["packed"] },
  { key: "shipped", label: t("Shipped"), statuses: ["shipped"] },
  { key: "pending_payment", label: t("Awaiting payment"), statuses: ["pending_payment"] },
  { key: "delivered", label: t("Delivered"), statuses: ["delivered"] },
  { key: "cancelled", label: t("Cancelled / failed"), statuses: ["cancelled", "payment_failed"] },
  { key: "returned", label: t("Returned"), statuses: ["returned", "partially_returned"] },
  { key: "all", label: t("All"), statuses: [] },
];
const PAGE_SIZE = 25;

type Group = "status" | "payment" | "delivery" | "city" | "day";
const GROUP_BY: Record<Group, string> = {
  status: t("Status"),
  payment: t("Payment"),
  delivery: t("Delivery option"),
  city: t("City"),
  day: t("Day placed"),
};

export function Orders() {
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const [selected, setSelected] = useState<string[]>([]);
  const tab = TABS.find((tab) => tab.key === params.get("status")) ?? TABS[0];
  const page = Number(params.get("page") ?? 1);
  const warehouses = useWarehouses();
  const many = (warehouses.data?.filter((w) => w.is_active).length ?? 0) > 1;
  const query = {
    status: tab.statuses.join(",") || undefined,
    q: params.get("q") || undefined,
    placed_from: params.get("from") || undefined,
    placed_to: params.get("to") || undefined,
    payment_method: params.get("payment") || undefined,
    delivery_date: params.get("delivery") || undefined,
    shipping_method: Number(params.get("method")) || undefined,
    city: params.get("city") || undefined,
    pack_in: (tab.key === "processing" && Number(params.get("pack_in"))) || undefined,
    due: params.get("due") === "1" || undefined,
    group: (params.get("group") || undefined) as Group | undefined,
    ordering: (params.get("ordering") || (params.get("delivery") ? "delivery_date" : undefined)) as
      "placed_at" | "-placed_at" | "total" | "-total" | "delivery_date" | undefined,
    page,
    page_size: PAGE_SIZE,
  };
  const orders = useQuery({
    queryKey: ["orders", query],
    queryFn: () => unwrap(client.GET("/api/v1/admin/orders", { params: { query } })),
    placeholderData: keepPreviousData,
  });
  const counts = useQuery({
    queryKey: ["orders", "counts"],
    queryFn: () => unwrap(client.GET("/api/v1/admin/orders/counts")),
  });

  /** Filters live in the URL: shareable, and Back restores them. Any filter change goes back to page 1. */
  const update = (changes: Record<string, string | undefined>) => {
    const next = new URLSearchParams(window.location.search);
    for (const [k, v] of Object.entries(changes)) {
      if (v) next.set(k, v);
      else next.delete(k);
    }
    if (!("page" in changes)) next.delete("page");
    setParams(next);
  };

  const sortOrder = (field: string) => {
    const o = params.get("ordering");
    return o === field ? ("ascend" as const) : o === `-${field}` ? ("descend" as const) : null;
  };
  const columns: TableProps<Row>["columns"] = [
    {
      title: t("Order"),
      dataIndex: "order_number",
      render: (n: string) => (
        <Link to={`/orders/${n}`} onClick={(e) => e.stopPropagation()} className="num" style={{ whiteSpace: "nowrap" }}>
          {n}
        </Link>
      ),
    },
    {
      title: t("Placed"),
      dataIndex: "placed_at",
      sorter: true,
      sortOrder: sortOrder("placed_at") ?? (params.get("ordering") ? null : "descend"),
      render: when,
    },
    {
      title: t("Customer"),
      render: (_, r) => (
        <Flex vertical>
          <span>{r.recipient_name ?? "—"}</span>
          <Typography.Text type="secondary" className="num">
            {r.customer_phone}
          </Typography.Text>
        </Flex>
      ),
    },
    { title: t("From"), dataIndex: "channel", render: (c: string) => CHANNEL[c] ?? "—" },
    { title: t("Boxes"), dataIndex: "item_count", align: "right", className: "num" },
    {
      title: t("Total"),
      dataIndex: "total",
      align: "right",
      className: "num",
      sorter: true,
      sortOrder: sortOrder("total"),
      render: money,
    },
    {
      title: t("Payment"),
      render: (_, r) => (
        <Flex vertical gap={2} align="flex-start">
          <span>{PAYMENT_METHOD[r.payment_method ?? ""] ?? "—"}</span>
          <StatusTag status={r.payment_status} of={PAYMENT_STATUS} />
        </Flex>
      ),
    },
    { title: t("Status"), dataIndex: "order_status", render: (s: string) => <StatusTag status={s} /> },
    {
      title: t("Delivery"),
      render: (_, r) =>
        r.pickup_point_name ? (
          t("Pickup · {place}", { place: r.pickup_point_name })
        ) : r.delivery_date ? (
          <Flex vertical>
            <span>{dayjs(r.delivery_date).format("ddd D MMM")}</span>
            <Typography.Text type="secondary" style={{ fontSize: 12 }}>
              {r.delivery_window}
            </Typography.Text>
          </Flex>
        ) : (
          <Flex vertical>
            <span>{(lang === "ar" && r.shipping_method_name_ar) || r.shipping_method_name}</span>
            {r.promised_by && (
              <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                {t("Arrives by")} {dayjs(r.promised_by).format("ddd D MMM")}
              </Typography.Text>
            )}
          </Flex>
        ),
    },
  ];

  // Filtered by one delivery option, every row carries its name.
  const methodName = params.get("method") ? orders.data?.results[0]?.shipping_method_name : undefined;
  const count = (tab: (typeof TABS)[number]) =>
    tab.statuses.length && counts.data ? tab.statuses.reduce((n, s) => n + (counts.data[s] ?? 0), 0) : null;

  return (
    <>
      <Typography.Title level={1} style={{ marginTop: 0 }}>
        {t("Orders")}
      </Typography.Title>
      <Typography.Paragraph type="secondary" className="intro">
        {t(
          "Every order from the website and the app. Work through the tabs from left to right: pack, ship, then mark delivered. Click an order to see everything about it.",
        )}
      </Typography.Paragraph>
      {/* Status filter: wraps on small screens and reads as "To pack, 58" (tabs overflowed into an unlabelled menu). */}
      <fieldset className="status-filter">
        <legend className="sr-only">{t("Show orders that are")}</legend>
        {TABS.map((x) => {
          const n = count(x);
          return (
            <button
              key={x.key}
              type="button"
              aria-pressed={x.key === tab.key}
              onClick={() => {
                setSelected([]);
                update({ status: x.key });
              }}
            >
              {x.label}
              {n !== null && <span className={`status-filter__n num${n ? "" : " is-zero"}`}>{n}</span>}
            </button>
          );
        })}
      </fieldset>
      <search>
        <Flex wrap gap={8} style={{ marginBottom: 12 }}>
          <Input.Search
            aria-label={t("Search orders")}
            placeholder={t("Order number, phone or email")}
            allowClear
            key={params.get("q") ?? ""}
            defaultValue={params.get("q") ?? ""}
            onSearch={(q) => update({ q: q.trim() || undefined })}
            style={{ width: 300, maxWidth: "100%" }}
          />
          <DatePicker.RangePicker
            aria-label={t("Placed between")}
            value={[
              params.get("from") ? dayjs(params.get("from")) : null,
              params.get("to") ? dayjs(params.get("to")) : null,
            ]}
            onChange={(range) =>
              update({ from: range?.[0]?.format("YYYY-MM-DD"), to: range?.[1]?.format("YYYY-MM-DD") })
            }
          />
          <DatePicker
            aria-label={t("Delivery day")}
            placeholder={t("Delivery day")}
            value={params.get("delivery") ? dayjs(params.get("delivery")) : null}
            onChange={(day) => update({ delivery: day?.format("YYYY-MM-DD") })}
          />
          <Select
            aria-label={t("Payment method")}
            placeholder={t("Any payment")}
            allowClear
            value={params.get("payment") || undefined}
            onChange={(payment?: string) => update({ payment })}
            options={Object.entries(PAYMENT_METHOD).map(([value, label]) => ({ value, label }))}
            style={{ width: 180 }}
          />
          <Select
            aria-label={t("Group by")}
            placeholder={t("Group by")}
            allowClear
            value={params.get("group") || undefined}
            onChange={(group?: string) => update({ group })}
            options={Object.entries(GROUP_BY).map(([value, label]) => ({
              value,
              label: t("By {what}", { what: label }),
            }))}
            style={{ width: 190 }}
          />
          {tab.key === "processing" && many && (
            <Select
              aria-label={t("Orders whose boxes are all in")}
              placeholder={t("Boxes in any warehouse")}
              allowClear
              value={Number(params.get("pack_in")) || undefined}
              onChange={(id?: number) => update({ pack_in: id ? String(id) : undefined })}
              options={(warehouses.data ?? [])
                .filter((w) => w.is_active)
                .map((w) => ({ value: w.id, label: t("All boxes in {name}", { name: w.warehouse_name }) }))}
              style={{ width: 240 }}
            />
          )}
          <SavedViews />
        </Flex>
      </search>
      {(params.get("method") || params.get("city")) && (
        <Flex wrap gap={8} style={{ marginBottom: 12 }}>
          {params.get("method") && (
            <Tag closable onClose={() => update({ method: undefined })}>
              {t("Delivery option: {name}", { name: methodName ?? params.get("method") ?? "" })}
            </Tag>
          )}
          {params.get("city") && (
            <Tag closable onClose={() => update({ city: undefined })}>
              {t("City: {name}", { name: params.get("city") ?? "" })}
            </Tag>
          )}
        </Flex>
      )}
      {query.group && orders.data?.groups && (
        <Groups
          by={query.group}
          groups={orders.data.groups}
          onPick={(g) => {
            setSelected([]);
            const tabFor = TABS.find((x) => x.statuses.includes(g.key))?.key;
            const filter: Record<Group, Record<string, string | undefined>> = {
              status: { status: tabFor },
              payment: { payment: g.key || undefined },
              delivery: { method: g.key || undefined },
              city: { city: g.key || undefined },
              day: { from: g.key, to: g.key },
            };
            update({ ...filter[query.group as Group], group: undefined });
          }}
        />
      )}
      {orders.error ? (
        <ErrorState error={orders.error} retry={() => orders.refetch()} />
      ) : (
        <>
          {selected.length > 0 && (
            <BulkBar
              status={tab.statuses.length === 1 ? tab.statuses[0] : ""}
              numbers={selected}
              onClear={() => setSelected([])}
            />
          )}
          {/* Scrolls sideways inside its box on small screens (antd's scroll.x copied the select-all box into a hidden row). */}
          <div className="table-scroll">
            <Table<Row>
              rowKey="order_number"
              columns={columns}
              dataSource={orders.data?.results}
              loading={orders.isFetching}
              locale={{
                emptyText: params.size > 0 ? t("No orders match these filters.") : t("No orders here yet."),
              }}
              pagination={{
                current: page,
                pageSize: PAGE_SIZE,
                total: orders.data?.count ?? 0,
                showSizeChanger: false,
                showTotal: (total) => t("{n} orders", { n: total }),
              }}
              onChange={(pagination, _filters, sorter) => {
                const s = Array.isArray(sorter) ? sorter[0] : sorter;
                const field = s.field === "total" ? "total" : "placed_at";
                const ordering = s.order ? `${s.order === "descend" ? "-" : ""}${field}` : undefined;
                const changes: Record<string, string | undefined> = { ordering };
                if (ordering === (params.get("ordering") ?? undefined)) changes.page = String(pagination.current ?? 1);
                update(changes);
              }}
              rowSelection={{
                selectedRowKeys: selected,
                onChange: (keys) => setSelected(keys as string[]),
                preserveSelectedRowKeys: true,
                getCheckboxProps: (r) => ({ "aria-label": t("Select {code}", { code: r.order_number }) }),
              }}
              // A click on the row opens the order; the tick box only selects it.
              onRow={(r) => ({
                onClick: (e) => {
                  if (!(e.target as HTMLElement).closest(".ant-table-selection-column"))
                    navigate(`/orders/${r.order_number}`);
                },
              })}
            />
          </div>
        </>
      )}
    </>
  );
}

type OrderGroup = Schemas["OrderGroup"];

/** Every matching order (all pages) counted and summed by one field; a row filters the list to it. */
function Groups({ by, groups, onPick }: { by: Group; groups: OrderGroup[]; onPick: (g: OrderGroup) => void }) {
  const label = (g: OrderGroup) => {
    if (by === "status") return ORDER_STATUS[g.key]?.label ?? g.key;
    if (by === "payment") return PAYMENT_METHOD[g.key] ?? (g.key || t("Not known"));
    if (by === "day") return day(g.name);
    return g.name || t("Not known");
  };
  const most = Math.max(1, ...groups.map((g) => g.count));
  return (
    <Card size="small" title={t("Orders by {what}", { what: GROUP_BY[by].toLowerCase() })} style={{ marginBottom: 12 }}>
      <Table<OrderGroup>
        rowKey="key"
        size="small"
        pagination={false}
        dataSource={groups}
        scroll={{ x: 480, y: 320 }}
        columns={[
          {
            title: GROUP_BY[by],
            render: (_, g) => (
              <Button type="link" style={{ padding: 0, height: "auto" }} onClick={() => onPick(g)}>
                {label(g)}
              </Button>
            ),
          },
          {
            title: t("Orders"),
            align: "end",
            render: (_, g) => (
              <Flex align="center" gap={8} justify="end">
                <span aria-hidden className="group-bar" style={{ inlineSize: `${(g.count / most) * 80}px` }} />
                <span className="num">{g.count}</span>
              </Flex>
            ),
          },
          { title: t("Total"), dataIndex: "total", align: "end", className: "num", render: money },
        ]}
      />
    </Card>
  );
}
