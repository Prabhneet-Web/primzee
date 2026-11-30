import { EditOutlined, PlusOutlined, PrinterOutlined, SwapOutlined } from "@ant-design/icons";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Alert,
  App,
  Breadcrumb,
  Button,
  Card,
  Flex,
  Form,
  Input,
  InputNumber,
  Modal,
  Progress,
  Switch,
  Table,
  Tabs,
  Tag,
  Typography,
} from "antd";
import { useEffect, useMemo, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router";

import { client, unwrap, type Schemas } from "../api";
import { useCan } from "../auth";
import { day, power } from "../format";
import { t } from "../i18n";
import { Loading } from "../loading";
import { ErrorState } from "../states";
import { ShelfSelect, useWarehouses, type Warehouse } from "../warehouse";

type Detail = Schemas["WarehouseDetail"];
type Place = Schemas["LotPlace"];
type Shelf = Schemas["Shelf"];

const boxes = (n: number) => (n === 1 ? t("1 box") : t("{n} boxes", { n }));
const item = (l: Place) => `${l.product_name} · ${l.variant_name} · ${power(l.attributes.lens_power)}`;

/** Products and stock › Warehouses: every warehouse, how full it is, and boxes still to put away. */
export function Warehouses() {
  const can = useCan();
  const list = useWarehouses();
  const [editing, setEditing] = useState<Warehouse | "new" | null>(null);
  if (list.error) return <ErrorState page error={list.error} retry={() => list.refetch()} />;
  return (
    <>
      <Flex justify="space-between" align="center" wrap gap={12} style={{ marginBottom: 4 }}>
        <Typography.Title level={1} style={{ margin: 0 }}>
          {t("Warehouses")}
        </Typography.Title>
        <Flex gap={8} wrap>
          <Link to="/inventory/transfers">
            <Button icon={<SwapOutlined aria-hidden />}>{t("Transfers")}</Button>
          </Link>
          {can("inventory.update") && (
            <Button type="primary" icon={<PlusOutlined aria-hidden />} onClick={() => setEditing("new")}>
              {t("Add warehouse")}
            </Button>
          )}
        </Flex>
      </Flex>
      <Typography.Paragraph type="secondary" className="intro">
        {t("Where your stock is kept. Open a warehouse to see every shelf and what's on it.")}
      </Typography.Paragraph>
      {list.isPending ? (
        <Loading shape="detail" />
      ) : (
        <div className="warehouse-cards">
          {list.data.map((w) => (
            <Card
              key={w.id}
              size="small"
              title={
                <Typography.Title level={2} style={{ fontSize: 16, margin: 0 }}>
                  <Link to={`/inventory/warehouses/${w.id}`}>{w.warehouse_name}</Link>
                </Typography.Title>
              }
              extra={!w.is_active && <Tag>{t("Switched off")}</Tag>}
            >
              <Typography.Paragraph type="secondary" style={{ marginBottom: 12 }}>
                {[w.warehouse_code, w.city, w.address].filter(Boolean).join(" · ")}
              </Typography.Paragraph>
              <dl className="facts">
                <div>
                  <dt>{t("Boxes")}</dt>
                  <dd className="num">{w.boxes}</dd>
                </div>
                <div>
                  <dt>{t("Shelves in use")}</dt>
                  <dd className="num">{t("{used} of {all}", { used: w.shelves_used, all: w.shelves_total })}</dd>
                </div>
                <div>
                  <dt>{t("No shelf yet")}</dt>
                  <dd className="num">{w.unshelved ? <Tag color="warning">{boxes(w.unshelved)}</Tag> : 0}</dd>
                </div>
                <div>
                  <dt>{t("On the way here")}</dt>
                  <dd className="num">{w.on_the_way_in}</dd>
                </div>
              </dl>
            </Card>
          ))}
        </div>
      )}
      {editing && <WarehouseDialog warehouse={editing === "new" ? null : editing} onClose={() => setEditing(null)} />}
    </>
  );
}

function WarehouseDialog({ warehouse, onClose }: { warehouse: Warehouse | null; onClose: () => void }) {
  const queryClient = useQueryClient();
  const { message } = App.useApp();
  const [form] = Form.useForm<Schemas["WarehouseRequest"]>();
  const save = useMutation({
    mutationFn: (body: Schemas["WarehouseRequest"]) =>
      warehouse
        ? unwrap(
            client.PUT("/api/v1/admin/warehouses/{warehouse_id}", {
              params: { path: { warehouse_id: warehouse.id } },
              body,
            }),
          )
        : unwrap(client.POST("/api/v1/admin/warehouses", { body })),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["warehouses"] });
      void queryClient.invalidateQueries({ queryKey: ["warehouse"] });
      void message.success(warehouse ? t("Warehouse saved.") : t("Warehouse added."));
      onClose();
    },
    // The fields the API names get their own message (e.g. a code another warehouse has).
    onError: (error) =>
      form.setFields(Object.entries(error.fields).map(([name, text]) => ({ name: name as never, errors: [text] }))),
  });
  return (
    <Modal
      open
      title={warehouse ? t("Edit {name}", { name: warehouse.warehouse_name }) : t("Add warehouse")}
      okText={t("Save")}
      okButtonProps={{ loading: save.isPending }}
      onOk={() => form.submit()}
      onCancel={onClose}
    >
      {save.error && (
        <Alert type="error" showIcon role="alert" title={save.error.message} style={{ marginBottom: 12 }} />
      )}
      <Form
        form={form}
        layout="vertical"
        requiredMark={false}
        initialValues={warehouse ?? { is_active: true, city: "", address: "" }}
        onFinish={(v) => save.mutate({ ...v, warehouse_code: v.warehouse_code.toUpperCase() })}
      >
        <Form.Item name="warehouse_name" label={t("Name")} rules={[{ required: true, message: t("Give it a name.") }]}>
          <Input maxLength={80} placeholder={t("e.g. Al Wakrah warehouse")} />
        </Form.Item>
        <Form.Item
          name="warehouse_code"
          label={t("Short code")}
          extra={t("Capital letters, numbers and dashes, e.g. WAK-01.")}
          rules={[
            { required: true, pattern: /^[A-Za-z0-9-]{2,20}$/, message: t("2 to 20 letters, numbers or dashes.") },
          ]}
        >
          <Input maxLength={20} style={{ textTransform: "uppercase" }} />
        </Form.Item>
        <Form.Item name="city" label={t("City")}>
          <Input maxLength={80} />
        </Form.Item>
        <Form.Item name="address" label={t("Address")} extra={t("For the people who bring or collect stock.")}>
          <Input maxLength={255} />
        </Form.Item>
        {warehouse && (
          <Form.Item
            name="is_active"
            label={t("In use")}
            valuePropName="checked"
            extra={t("You can switch it off once it has no boxes and nothing on the way.")}
          >
            <Switch />
          </Form.Item>
        )}
      </Form>
    </Modal>
  );
}

/** One warehouse: every shelf in walking order and what's on it, boxes to put away, and finding things. */
export function WarehousePage() {
  const id = Number(useParams().id);
  const can = useCan();
  const [params, setParams] = useSearchParams();
  const [find, setFind] = useState("");
  const [showEmpty, setShowEmpty] = useState(false);
  const [editing, setEditing] = useState(false);
  const [adding, setAdding] = useState(false);
  const [moving, setMoving] = useState<Place | null>(null);
  const [ticked, setTicked] = useState<number[]>([]);
  const [shelving, setShelving] = useState(false);
  const detail = useQuery({
    queryKey: ["warehouse", id],
    queryFn: () =>
      unwrap(client.GET("/api/v1/admin/warehouses/{warehouse_id}", { params: { path: { warehouse_id: id } } })),
  });
  const d = detail.data;
  const { byShelf, unshelved } = useMemo(() => {
    const words = find.trim().toLowerCase();
    const shelfCode = new Map((d?.shelves ?? []).map((s) => [s.id, s.code.toLowerCase()]));
    const hit = (l: Place) =>
      !words ||
      [item(l), l.sku_code, l.lot_number, l.shelf_id ? shelfCode.get(l.shelf_id) : ""]
        .join(" ")
        .toLowerCase()
        .includes(words);
    const byShelf = new Map<number, Place[]>();
    const unshelved: Place[] = [];
    for (const l of d?.lots ?? []) {
      if (!hit(l)) continue;
      if (l.shelf_id === null) unshelved.push(l);
      else byShelf.set(l.shelf_id, [...(byShelf.get(l.shelf_id) ?? []), l]);
    }
    return { byShelf, unshelved };
  }, [d, find]);

  if (detail.error) return <ErrorState page error={detail.error} retry={() => detail.refetch()} />;
  if (!d) return <Loading shape="detail" />;
  const finding = find.trim().length > 0;
  const shelves = d.shelves.filter((s) => byShelf.has(s.id) || (!finding && showEmpty)); // switched off = empty
  const aisles = [...new Set(shelves.map((s) => s.aisle))];
  const tab = params.get("tab") ?? (d.unshelved && !d.shelves.length ? "unshelved" : "shelves");
  const chosen = unshelved.filter((l) => ticked.includes(l.lot_id)); // only what Find still shows
  return (
    <>
      <Breadcrumb
        style={{ marginBottom: 8 }}
        items={[{ title: <Link to="/inventory/warehouses">{t("Warehouses")}</Link> }, { title: d.warehouse_name }]}
      />
      <Flex justify="space-between" align="center" wrap gap={12}>
        <Typography.Title level={1} style={{ margin: 0 }}>
          {d.warehouse_name} {!d.is_active && <Tag>{t("Switched off")}</Tag>}
        </Typography.Title>
        <Flex gap={8} wrap>
          {can("inventory.update") && (
            <>
              <Button icon={<EditOutlined aria-hidden />} onClick={() => setEditing(true)}>
                {t("Edit")}
              </Button>
              <Button icon={<PlusOutlined aria-hidden />} onClick={() => setAdding(true)}>
                {t("Add shelves")}
              </Button>
            </>
          )}
          {d.shelves.length > 0 && (
            <Link to={`/inventory/warehouses/${id}/labels`}>
              <Button icon={<PrinterOutlined aria-hidden />}>{t("Print shelf labels")}</Button>
            </Link>
          )}
        </Flex>
      </Flex>
      <Typography.Paragraph type="secondary" className="intro">
        {[d.warehouse_code, d.city, d.address].filter(Boolean).join(" · ")}
      </Typography.Paragraph>
      <dl className="facts" style={{ marginBottom: 16 }}>
        <div>
          <dt>{t("Boxes")}</dt>
          <dd className="num">{d.boxes}</dd>
        </div>
        <div>
          <dt>{t("Shelves in use")}</dt>
          <dd className="num">{t("{used} of {all}", { used: d.shelves_used, all: d.shelves_total })}</dd>
        </div>
        <div>
          <dt>{t("No shelf yet")}</dt>
          <dd className="num">{d.unshelved}</dd>
        </div>
        <div>
          <dt>{t("On the way here")}</dt>
          <dd className="num">{d.on_the_way_in}</dd>
        </div>
      </dl>
      <search>
        <Input.Search
          aria-label={t("Find in this warehouse")}
          placeholder={t("Find a product, item code, batch or shelf")}
          allowClear
          value={find}
          onChange={(e) => setFind(e.target.value)}
          style={{ width: 360, maxWidth: "100%", marginBottom: 12 }}
        />
      </search>
      <Tabs
        activeKey={tab}
        onChange={(key) => setParams({ tab: key })}
        items={[
          {
            key: "shelves",
            label: t("Shelves"),
            children: (
              <Flex vertical gap={12}>
                <Flex gap={8} align="center">
                  <Switch id="show-empty" size="small" checked={showEmpty} onChange={setShowEmpty} disabled={finding} />
                  <label htmlFor="show-empty">{t("Show empty and switched-off shelves")}</label>
                </Flex>
                {!d.shelves.length ? (
                  <Alert
                    type="info"
                    showIcon
                    title={t("This warehouse has no shelves yet.")}
                    description={t(
                      "Add them in blocks (aisles × racks × shelves), print a label for each, then put boxes on them.",
                    )}
                  />
                ) : !aisles.length ? (
                  <Typography.Text type="secondary">
                    {finding ? t("Nothing on the shelves matches that.") : t("Every shelf is empty.")}
                  </Typography.Text>
                ) : (
                  aisles.map((aisle) => (
                    <Card
                      key={aisle}
                      size="small"
                      title={
                        <Typography.Title level={2} style={{ fontSize: 15, margin: 0 }}>
                          {t("Aisle {aisle}", { aisle })}
                        </Typography.Title>
                      }
                    >
                      <Table<Shelf>
                        size="small"
                        rowKey="id"
                        pagination={false}
                        dataSource={shelves.filter((s) => s.aisle === aisle)}
                        columns={[
                          {
                            title: t("Shelf"),
                            width: 96,
                            onCell: () => ({ style: { verticalAlign: "top" } }), // a long shelf's code stays in view
                            render: (_, s) => (
                              <Flex vertical>
                                <strong className="num">{s.code}</strong>
                                {!s.is_active && <Tag style={{ width: "fit-content" }}>{t("Switched off")}</Tag>}
                              </Flex>
                            ),
                          },
                          {
                            title: t("What's on it"),
                            render: (_, s) => {
                              const lots = byShelf.get(s.id) ?? [];
                              return lots.length ? (
                                <Flex vertical gap={4}>
                                  {lots.map((l) => (
                                    <Flex key={l.lot_id} justify="space-between" gap={12} wrap>
                                      <span>
                                        {item(l)}
                                        <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                                          {" · "}
                                          <Link to={`/inventory/batches/${l.lot_id}`}>
                                            {t("batch {number}", { number: l.lot_number })}
                                          </Link>
                                          {` · ${t("expires {date}", { date: day(l.expiry_date) })}`}
                                        </Typography.Text>
                                        {l.recalled && (
                                          <Tag color="error" style={{ marginInlineStart: 6 }}>
                                            {t("Recalled")}
                                          </Tag>
                                        )}
                                      </span>
                                      <Flex gap={8} align="center">
                                        <span className="num">{boxes(l.boxes)}</span>
                                        {can("inventory.update") && !l.recalled && (
                                          <Button size="small" onClick={() => setMoving(l)}>
                                            {t("Move")}
                                          </Button>
                                        )}
                                      </Flex>
                                    </Flex>
                                  ))}
                                </Flex>
                              ) : (
                                <Typography.Text type="secondary">{t("Empty")}</Typography.Text>
                              );
                            },
                          },
                          ...(can("inventory.update")
                            ? [
                                {
                                  title: "",
                                  width: 120,
                                  render: (_: unknown, s: Shelf) =>
                                    !byShelf.has(s.id) && <ShelfSwitch shelf={s} warehouseId={id} />,
                                },
                              ]
                            : []),
                        ]}
                      />
                    </Card>
                  ))
                )}
              </Flex>
            ),
          },
          {
            key: "unshelved",
            label: t("No shelf yet ({n})", { n: d.unshelved }),
            children: (
              <Flex vertical gap={12}>
                {can("inventory.update") && unshelved.length > 0 && (
                  <Flex gap={12} align="center" wrap>
                    <Typography.Text type="secondary">
                      {chosen.length === 0
                        ? t(
                            "Tick batches to put them on one shelf together. Find narrows the list, for example to one product.",
                          )
                        : chosen.length === 1
                          ? t("1 batch ticked")
                          : t("{n} batches ticked", { n: chosen.length })}
                    </Typography.Text>
                    {chosen.length > 0 && (
                      <Button type="primary" onClick={() => setShelving(true)}>
                        {t("Put them on one shelf")}
                      </Button>
                    )}
                  </Flex>
                )}
                <Table<Place>
                  size="small"
                  rowKey="lot_id"
                  pagination={{ pageSize: 50, hideOnSinglePage: true }}
                  scroll={{ x: 640 }}
                  dataSource={unshelved}
                  rowSelection={
                    can("inventory.update")
                      ? {
                          selectedRowKeys: ticked,
                          onChange: (keys) => setTicked(keys as number[]),
                          selections: [Table.SELECTION_ALL, Table.SELECTION_NONE],
                          getCheckboxProps: (l) => ({ disabled: l.recalled, "aria-label": item(l) }),
                        }
                      : undefined
                  }
                  locale={{ emptyText: t("Every box here is on a shelf.") }}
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
                    {
                      title: t("Batch"),
                      render: (_, l) => <Link to={`/inventory/batches/${l.lot_id}`}>{l.lot_number}</Link>,
                    },
                    { title: t("Expires"), dataIndex: "expiry_date", render: day },
                    { title: t("Boxes"), dataIndex: "boxes", align: "right", className: "num" },
                    ...(can("inventory.update")
                      ? [
                          {
                            title: "",
                            render: (_: unknown, l: Place) =>
                              !l.recalled && (
                                <Button type="primary" size="small" onClick={() => setMoving(l)}>
                                  {t("Put away")}
                                </Button>
                              ),
                          },
                        ]
                      : []),
                  ]}
                />
              </Flex>
            ),
          },
        ]}
      />
      {shelving && (
        <PutAwayDialog
          lots={chosen}
          warehouseId={id}
          onClose={(done) => {
            setShelving(false);
            if (done) setTicked([]);
          }}
        />
      )}
      {editing && <WarehouseDialog warehouse={d} onClose={() => setEditing(false)} />}
      {adding && <ShelfBlockDialog warehouse={d} onClose={() => setAdding(false)} />}
      {moving && (
        <MoveDialog
          lot={{
            id: moving.lot_id,
            label: item(moving),
            lot_number: moving.lot_number,
            boxes: moving.boxes,
            shelf_id: moving.shelf_id,
          }}
          warehouseId={id}
          onClose={() => setMoving(null)}
        />
      )}
    </>
  );
}

function ShelfSwitch({ shelf, warehouseId }: { shelf: Shelf; warehouseId: number }) {
  const queryClient = useQueryClient();
  const { message } = App.useApp();
  const toggle = useMutation({
    mutationFn: () =>
      unwrap(
        client.PUT("/api/v1/admin/shelves/{shelf_id}", {
          params: { path: { shelf_id: shelf.id } },
          body: { is_active: !shelf.is_active },
        }),
      ),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["warehouse", warehouseId] });
      void queryClient.invalidateQueries({ queryKey: ["shelves", warehouseId] });
    },
    onError: (error) => void message.error(error.message),
  });
  return (
    <Button size="small" type="text" loading={toggle.isPending} onClick={() => toggle.mutate()}>
      {shelf.is_active ? t("Switch off") : t("Switch on")}
    </Button>
  );
}

/** Rack and shelf codes as the API writes them: A-03-2. */
const code = (aisle: string, rack: number, level: number) => `${aisle}-${String(rack).padStart(2, "0")}-${level}`;

function aisleRange(from: string, to: string): string[] {
  const letters = "ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("");
  const names = from.length === 1 ? letters : letters.flatMap((a) => letters.map((b) => a + b));
  const [i, j] = [names.indexOf(from), names.indexOf(to)];
  return from.length === to.length && i >= 0 && j >= i ? names.slice(i, j + 1) : [];
}

function ShelfBlockDialog({ warehouse, onClose }: { warehouse: Detail; onClose: () => void }) {
  const queryClient = useQueryClient();
  const { message } = App.useApp();
  const [v, setV] = useState({ aisle_from: "A", aisle_to: "A", rack_from: 1, rack_to: 6, level_from: 1, level_to: 4 });
  const aisles = aisleRange(v.aisle_from, v.aisle_to);
  const total = aisles.length * Math.max(0, v.rack_to - v.rack_from + 1) * Math.max(0, v.level_to - v.level_from + 1);
  const add = useMutation({
    mutationFn: () =>
      unwrap(
        client.POST("/api/v1/admin/warehouses/{warehouse_id}/shelves", {
          params: { path: { warehouse_id: warehouse.id } },
          body: v,
        }),
      ),
    onSuccess: (r) => {
      void queryClient.invalidateQueries({ queryKey: ["warehouse", warehouse.id] });
      void queryClient.invalidateQueries({ queryKey: ["shelves", warehouse.id] });
      void queryClient.invalidateQueries({ queryKey: ["warehouses"] });
      void message.success(
        r.skipped
          ? t("{added} shelves added; {skipped} were there already.", { added: r.added, skipped: r.skipped })
          : t("{added} shelves added.", { added: r.added }),
      );
      onClose();
    },
  });
  const letter = (key: "aisle_from" | "aisle_to") => (
    <Input
      id={`shelves-${key}`}
      value={v[key]}
      maxLength={2}
      onChange={(e) => setV({ ...v, [key]: e.target.value.replace(/[^a-z]/gi, "").toUpperCase() })}
      style={{ width: 70 }}
    />
  );
  const number = (key: "rack_from" | "rack_to" | "level_from" | "level_to", max: number) => (
    <InputNumber
      id={`shelves-${key}`}
      min={1}
      max={max}
      value={v[key]}
      onChange={(n) => setV({ ...v, [key]: n ?? 1 })}
      style={{ width: 80 }}
    />
  );
  return (
    <Modal
      open
      title={t("Add shelves to {name}", { name: warehouse.warehouse_name })}
      okText={total === 1 ? t("Add 1 shelf") : t("Add {n} shelves", { n: total })}
      okButtonProps={{ disabled: !total || total > 1000, loading: add.isPending }}
      onOk={() => add.mutate()}
      onCancel={onClose}
    >
      <Typography.Paragraph type="secondary">
        {t(
          "Every shelf gets a code: aisle, rack, shelf. A-03-2 is aisle A, rack 3, the 2nd shelf from the floor. Shelves already there are skipped.",
        )}
      </Typography.Paragraph>
      {add.error && <Alert type="error" showIcon role="alert" title={add.error.message} style={{ marginBottom: 12 }} />}
      <Form layout="vertical" component="div">
        <Flex gap={12} wrap>
          <Form.Item label={t("Aisles from")} htmlFor="shelves-aisle_from">
            {letter("aisle_from")}
          </Form.Item>
          <Form.Item label={t("to")} htmlFor="shelves-aisle_to">
            {letter("aisle_to")}
          </Form.Item>
        </Flex>
        <Flex gap={12} wrap>
          <Form.Item label={t("Racks from")} htmlFor="shelves-rack_from">
            {number("rack_from", 99)}
          </Form.Item>
          <Form.Item label={t("to")} htmlFor="shelves-rack_to">
            {number("rack_to", 99)}
          </Form.Item>
        </Flex>
        <Flex gap={12} wrap>
          <Form.Item label={t("Shelves from")} htmlFor="shelves-level_from">
            {number("level_from", 20)}
          </Form.Item>
          <Form.Item label={t("to")} htmlFor="shelves-level_to">
            {number("level_to", 20)}
          </Form.Item>
        </Flex>
      </Form>
      <Alert
        type={total > 1000 || !total ? "warning" : "info"}
        title={
          !total
            ? t("Check the ranges: each goes from low to high, and aisles use the same number of letters.")
            : total > 1000
              ? t("That's {n} shelves. Add up to 1,000 at a time.", { n: total })
              : t("Adds up to {n} shelves: {first} … {last}", {
                  n: total,
                  first: code(aisles[0], v.rack_from, v.level_from),
                  last: code(aisles[aisles.length - 1], v.rack_to, v.level_to),
                })
        }
      />
    </Modal>
  );
}

/** Boxes of one batch to another shelf in the same warehouse (or onto a shelf for the first time). */
export function MoveDialog({
  lot,
  warehouseId,
  onClose,
}: {
  lot: { id: number; label: string; lot_number: string; boxes: number; shelf_id: number | null };
  warehouseId: number;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const { message } = App.useApp();
  const [shelf, setShelf] = useState<number | null>(null);
  const [count, setCount] = useState(lot.boxes);
  const move = useMutation({
    mutationFn: () =>
      unwrap(
        client.POST("/api/v1/admin/inventory/moves", {
          body: { lot_id: lot.id, quantity: count, shelf_id: shelf ?? 0 },
        }),
      ),
    onSuccess: (r) => {
      for (const key of ["warehouse", "warehouses", "stock", "stock-sku", "lots"])
        void queryClient.invalidateQueries({ queryKey: [key] });
      void message.success(
        count === 1
          ? t("1 box is on {shelf} now.", { shelf: r.shelf_code })
          : t("{n} boxes are on {shelf} now.", { n: count, shelf: r.shelf_code }),
      );
      onClose();
    },
  });
  return (
    <Modal
      open
      title={lot.shelf_id === null ? t("Put away") : t("Move to another shelf")}
      okText={count === 1 ? t("Move 1 box") : t("Move {n} boxes", { n: count })}
      okButtonProps={{ disabled: !shelf || count < 1, loading: move.isPending }}
      onOk={() => move.mutate()}
      onCancel={onClose}
    >
      <Typography.Paragraph>
        {lot.label} · {t("batch {number}", { number: lot.lot_number })}
      </Typography.Paragraph>
      {move.error && (
        <Alert type="error" showIcon role="alert" title={move.error.message} style={{ marginBottom: 12 }} />
      )}
      <Form layout="vertical" component="div">
        <Flex gap={12} wrap>
          <Form.Item label={t("To shelf")} htmlFor="move-shelf">
            <ShelfSelect
              id="move-shelf"
              warehouseId={warehouseId}
              value={shelf}
              onChange={setShelf}
              allowEmpty={false}
              exclude={lot.shelf_id}
            />
          </Form.Item>
          <Form.Item label={t("Boxes")} htmlFor="move-boxes" extra={t("{n} here", { n: lot.boxes })}>
            <InputNumber id="move-boxes" min={1} max={lot.boxes} value={count} onChange={(n) => setCount(n ?? 1)} />
          </Form.Item>
        </Flex>
      </Form>
    </Modal>
  );
}

/** Every box of the ticked batches onto one shelf: one move per batch, so a batch that can't go says why and the
 *  rest still move. ponytail: one request per batch; a bulk endpoint if hundreds are routinely put away at once. */
function PutAwayDialog({
  lots,
  warehouseId,
  onClose,
}: {
  lots: Place[];
  warehouseId: number;
  onClose: (done: boolean) => void;
}) {
  const queryClient = useQueryClient();
  const { message } = App.useApp();
  const [shelf, setShelf] = useState<number | null>(null);
  const [done, setDone] = useState(0);
  const [failed, setFailed] = useState<{ lot: Place; why: string }[]>([]);
  const [busy, setBusy] = useState(false);
  const boxes = lots.reduce((n, l) => n + l.boxes, 0);
  const run = async () => {
    setBusy(true);
    setDone(0);
    const misses: { lot: Place; why: string }[] = [];
    let code = "";
    for (const [n, l] of lots.entries()) {
      try {
        const body = { lot_id: l.lot_id, quantity: l.boxes, shelf_id: shelf ?? 0 };
        code = (await unwrap(client.POST("/api/v1/admin/inventory/moves", { body }))).shelf_code;
      } catch (e) {
        misses.push({ lot: l, why: (e as Error).message });
      }
      setDone(n + 1);
    }
    for (const key of ["warehouse", "warehouses", "stock", "stock-sku", "lots"])
      void queryClient.invalidateQueries({ queryKey: [key] });
    setBusy(false);
    setFailed(misses);
    const moved = lots.length - misses.length;
    if (moved)
      void message.success(
        moved === 1
          ? t("1 batch is on {shelf} now.", { shelf: code })
          : t("{n} batches are on {shelf} now.", { n: moved, shelf: code }),
      );
    if (!misses.length) onClose(true);
  };
  return (
    <Modal
      open
      title={lots.length === 1 ? t("Put 1 batch on a shelf") : t("Put {n} batches on one shelf", { n: lots.length })}
      okText={boxes === 1 ? t("Move 1 box") : t("Move {n} boxes", { n: boxes })}
      okButtonProps={{ disabled: !shelf || busy || failed.length > 0, loading: busy }}
      cancelButtonProps={{ disabled: busy }}
      cancelText={failed.length ? t("Close") : t("Cancel")}
      closable={!busy}
      maskClosable={!busy}
      onOk={() => void run()}
      onCancel={() => onClose(failed.length > 0)}
    >
      <Typography.Paragraph>{t("Every box of the ticked batches goes on the shelf you pick.")}</Typography.Paragraph>
      <Form layout="vertical" component="div">
        <Form.Item label={t("To shelf")} htmlFor="put-away-shelf">
          <ShelfSelect
            id="put-away-shelf"
            warehouseId={warehouseId}
            value={shelf}
            onChange={setShelf}
            allowEmpty={false}
          />
        </Form.Item>
      </Form>
      {(busy || done > 0) && (
        <Progress
          percent={Math.round((done / lots.length) * 100)}
          aria-label={t("{done} of {n} batches moved", { done, n: lots.length })}
        />
      )}
      {failed.length > 0 && (
        <Alert
          type="error"
          showIcon
          role="alert"
          title={failed.length === 1 ? t("1 batch didn't move:") : t("{n} batches didn't move:", { n: failed.length })}
          description={
            <ul style={{ margin: 0, paddingInlineStart: 18 }}>
              {failed.map((f) => (
                <li key={f.lot.lot_id}>
                  {item(f.lot)} · {t("batch {number}", { number: f.lot.lot_number })}: {f.why}
                </li>
              ))}
            </ul>
          }
        />
      )}
    </Modal>
  );
}

/** A4 sheet of shelf labels (3 × 7): the big code, what it means, and the warehouse. Opens the print dialog. */
export function ShelfLabels() {
  const id = Number(useParams().id);
  const detail = useQuery({
    queryKey: ["warehouse", id],
    queryFn: () =>
      unwrap(client.GET("/api/v1/admin/warehouses/{warehouse_id}", { params: { path: { warehouse_id: id } } })),
  });
  const shelves = (detail.data?.shelves ?? []).filter((s) => s.is_active);
  useEffect(() => {
    const before = document.title;
    document.title = "PRIMZEE";
    return () => {
      document.title = before;
    };
  }, []);
  useEffect(() => {
    if (shelves.length) setTimeout(() => window.print(), 300);
  }, [shelves.length]);
  if (detail.error) return <ErrorState page error={detail.error} retry={() => detail.refetch()} />;
  if (!detail.data) return <Loading shape="detail" />;
  return (
    <>
      <h1 className="sr-only">{t("Shelf labels")}</h1>
      <Flex className="no-print" gap={8} align="center" wrap style={{ marginBottom: 16 }}>
        <Button type="primary" icon={<PrinterOutlined aria-hidden />} onClick={() => window.print()}>
          {t("Print")}
        </Button>
        <Typography.Text type="secondary">
          {t("{n} labels for {name}, 21 to a sheet. Stick each on the front edge of its shelf.", {
            n: shelves.length,
            name: detail.data.warehouse_name,
          })}
        </Typography.Text>
      </Flex>
      <div className="labels">
        {shelves.map((s) => (
          <div key={s.id} className="label">
            <strong className="label__code">{s.code}</strong>
            <span>
              {t("Aisle {aisle} · Rack {rack} · Shelf {level}", { aisle: s.aisle, rack: s.rack, level: s.level })}
            </span>
            <span className="label__where">{detail.data.warehouse_name}</span>
          </div>
        ))}
      </div>
    </>
  );
}
