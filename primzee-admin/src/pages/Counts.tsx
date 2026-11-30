import { CheckOutlined, EyeInvisibleOutlined, EyeOutlined, PlusOutlined } from "@ant-design/icons";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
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
  Select,
  Switch,
  Table,
  Tag,
  Typography,
} from "antd";
import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router";

import { client, unwrap, type Schemas } from "../api";
import { useCan } from "../auth";
import { day, money, power, useUnsaved, when } from "../format";
import { t } from "../i18n";
import { Loading } from "../loading";
import { ErrorState } from "../states";
import { WarehouseSelect, shelfName } from "../warehouse";

type Count = Schemas["Count"];
type Line = Schemas["CountLine"];

const STATUS: Record<string, [string, string]> = {
  counting: [t("Counting"), "processing"],
  applied: [t("Applied"), "success"],
  cancelled: [t("Cancelled"), "default"],
};

const signed = (n: number) => (n > 0 ? `+${n}` : String(n));

/** Stock › Counts: counts so far, and starting one for some products. */
export function StockCounts() {
  const can = useCan();
  const navigate = useNavigate();
  const [starting, setStarting] = useState(false);
  const list = useQuery({
    queryKey: ["stock-counts"],
    queryFn: () => unwrap(client.GET("/api/v1/admin/stock-counts")),
    placeholderData: keepPreviousData,
  });
  if (list.error) return <ErrorState error={list.error} retry={() => list.refetch()} />;
  return (
    <Flex vertical gap={12}>
      <Flex wrap gap={12} align="center" justify="space-between">
        <Typography.Paragraph type="secondary" style={{ margin: 0, flex: "1 1 320px" }}>
          {t(
            "Count the boxes on the shelf batch by batch. Save as you go; applying the count corrects stock to what you counted, allowing for anything packed or received while you counted.",
          )}
        </Typography.Paragraph>
        {can("inventory.update") && (
          <Button type="primary" icon={<PlusOutlined aria-hidden />} onClick={() => setStarting(true)}>
            {t("Start a count")}
          </Button>
        )}
      </Flex>
      <Table
        rowKey="id"
        size="small"
        loading={list.isPending}
        dataSource={list.data?.results}
        pagination={false}
        scroll={{ x: 640 }}
        onRow={(c) => ({ onClick: () => navigate(`/inventory/counts/${c.id}`), style: { cursor: "pointer" } })}
        locale={{ emptyText: t("No counts yet. Count a product's boxes now and then: it keeps stock true.") }}
        columns={[
          {
            title: t("Count"),
            render: (_, c) => (
              <Link to={`/inventory/counts/${c.id}`} onClick={(e) => e.stopPropagation()}>
                {c.number}
              </Link>
            ),
          },
          {
            title: t("What"),
            render: (_, c) =>
              [c.warehouse_name, c.aisle && t("aisle {aisle}", { aisle: c.aisle }), c.note]
                .filter(Boolean)
                .join(" · ") || "—",
          },
          {
            title: t("Status"),
            render: (_, c) => {
              const [label, color] = STATUS[c.count_status] ?? [c.count_status, "default"];
              return <Tag color={color}>{label}</Tag>;
            },
          },
          {
            title: t("Counted"),
            render: (_, c) => t("{done} of {all} batches", { done: c.lines_counted, all: c.lines_total }),
          },
          { title: t("Started"), dataIndex: "created_at", render: when },
          { title: t("Applied"), dataIndex: "applied_at", render: when },
        ]}
      />
      {starting && <StartDialog onClose={() => setStarting(false)} />}
    </Flex>
  );
}

function StartDialog({ onClose }: { onClose: () => void }) {
  const navigate = useNavigate();
  const [products, setProducts] = useState<number[]>([]);
  const [note, setNote] = useState("");
  const [warehouse, setWarehouse] = useState<number | undefined>();
  const [aisle, setAisle] = useState("");
  const options = useQuery({
    queryKey: ["supplier-prices"],
    queryFn: () => unwrap(client.GET("/api/v1/admin/supplier-prices")),
  });
  const start = useMutation({
    mutationFn: () =>
      unwrap(
        client.POST("/api/v1/admin/stock-counts", {
          body: { product_ids: products, note, warehouse_id: warehouse ?? null, aisle: warehouse ? aisle : "" },
        }),
      ),
    onSuccess: (c) => navigate(`/inventory/counts/${c.id}`),
  });
  return (
    <Modal
      open
      title={t("Start a count")}
      okText={t("Start")}
      okButtonProps={{ disabled: !products.length && !warehouse, loading: start.isPending }}
      onOk={() => start.mutate()}
      onCancel={onClose}
    >
      {start.error && (
        <Alert type="error" showIcon role="alert" title={start.error.message} style={{ marginBottom: 12 }} />
      )}
      <Form layout="vertical" requiredMark={false}>
        <Flex gap={12} wrap>
          <Form.Item
            label={t("Warehouse")}
            htmlFor="count-warehouse"
            extra={t("Count shelf by shelf, in walking order.")}
          >
            <WarehouseSelect id="count-warehouse" all value={warehouse} onChange={setWarehouse} />
          </Form.Item>
          {warehouse && (
            <Form.Item label={t("Only aisle (optional)")} htmlFor="count-aisle">
              <Input
                id="count-aisle"
                value={aisle}
                maxLength={2}
                placeholder="A"
                onChange={(e) => setAisle(e.target.value.replace(/[^a-z]/gi, "").toUpperCase())}
                style={{ width: 80 }}
              />
            </Form.Item>
          )}
        </Flex>
        <Form.Item
          label={warehouse ? t("Only these products (optional)") : t("Products to count")}
          htmlFor="count-products"
          extra={t("Every batch of their shades and powers with boxes on the shelf is listed.")}
        >
          <Select
            id="count-products"
            mode="multiple"
            showSearch
            optionFilterProp="label"
            loading={options.isPending}
            value={products}
            onChange={setProducts}
            options={(options.data?.products ?? []).map((p) => ({ value: p.id, label: p.name }))}
          />
        </Form.Item>
        <Form.Item label={t("Note (optional)")} htmlFor="count-note">
          <Input
            id="count-note"
            value={note}
            maxLength={255}
            placeholder={t("e.g. Shelf A, monthly count")}
            onChange={(e) => setNote(e.target.value)}
          />
        </Form.Item>
      </Form>
    </Modal>
  );
}

/** One count: type what's on the shelf for each batch (the system's number stays hidden unless shown), then apply. */
export function StockCountPage() {
  const { id = "" } = useParams();
  const can = useCan();
  const queryClient = useQueryClient();
  const { message, modal } = App.useApp();
  const path = { params: { path: { count_id: Number(id) } } };
  const [typed, setTyped] = useState<Record<number, number | null>>({});
  const [reveal, setReveal] = useState(false);
  const [find, setFind] = useState("");
  const [todo, setTodo] = useState(false);
  const [dirty, setDirty] = useUnsaved();
  const count = useQuery({
    queryKey: ["stock-count", id],
    queryFn: () => unwrap(client.GET("/api/v1/admin/stock-counts/{count_id}", path)),
  });
  const done = (data: Count, text?: string) => {
    queryClient.setQueryData(["stock-count", id], data);
    setTyped({});
    setDirty(false);
    for (const key of [["stock-counts"], ["stock"], ["alerts"]]) void queryClient.invalidateQueries({ queryKey: key });
    if (text) void message.success(text);
  };
  const save = useMutation({
    mutationFn: () =>
      unwrap(
        client.PATCH("/api/v1/admin/stock-counts/{count_id}", {
          ...path,
          body: { lines: Object.entries(typed).map(([line_id, counted]) => ({ line_id: Number(line_id), counted })) },
        }),
      ),
    onSuccess: (data) => done(data, t("Saved.")),
  });
  const addBatch = useMutation({
    mutationFn: (lotId: number) =>
      unwrap(client.POST("/api/v1/admin/stock-counts/{count_id}/batches", { ...path, body: { lot_id: lotId } })),
    onSuccess: (data) => queryClient.setQueryData(["stock-count", id], data),
    onError: (e) => void message.error(e.message),
  });
  const apply = useMutation({
    mutationFn: () => unwrap(client.POST("/api/v1/admin/stock-counts/{count_id}/apply", path)),
    onSuccess: (data) => done(data, t("Count applied. Stock now matches what you counted.")),
    onError: (e) => void message.error(e.message),
  });
  const cancel = useMutation({
    mutationFn: () => unwrap(client.DELETE("/api/v1/admin/stock-counts/{count_id}", path)),
    onSuccess: (data) => done(data, t("Count cancelled. Stock is as it was.")),
    onError: (e) => void message.error(e.message),
  });
  useEffect(() => setDirty(false), [setDirty]);
  const crumbs = (
    <Breadcrumb
      style={{ marginBottom: 12 }}
      items={[{ title: <Link to="/inventory?tab=counts">{t("Stock counts")}</Link> }, { title: t("Count") }]}
    />
  );
  if (count.error)
    return (
      <>
        {crumbs}
        <ErrorState page error={count.error} />
      </>
    );
  if (!count.data)
    return (
      <>
        {crumbs}
        <Loading shape="detail" />
      </>
    );
  const c = count.data;
  const open = c.count_status === "counting" && can("inventory.update");
  const showNumbers = reveal || c.count_status !== "counting";
  const changed = c.lines.filter((l) => (l.difference ?? 0) !== 0);
  const boxes = changed.reduce((n, l) => n + (l.difference ?? 0), 0);
  const value = changed.reduce((n, l) => n + (l.difference ?? 0) * Number(l.unit_cost ?? 0), 0);
  const [label, color] = STATUS[c.count_status] ?? [c.count_status, "default"];
  const words = find.trim().toLowerCase();
  const shown = c.lines.filter(
    (l) =>
      (!todo || (l.id in typed ? typed[l.id] : l.counted) == null) &&
      (!words ||
        [l.product_name, l.variant_name, l.lens_power, l.sku_code, l.lot_number, l.shelf_code ?? ""]
          .join(" ")
          .toLowerCase()
          .includes(words)),
  );
  return (
    <>
      {crumbs}
      <Flex justify="space-between" align="center" wrap gap={12}>
        <Flex align="center" gap={8} wrap>
          <Typography.Title level={1} style={{ margin: 0 }}>
            {c.number}
          </Typography.Title>
          <Tag color={color}>{label}</Tag>
        </Flex>
        {open && (
          <Flex gap={8} wrap>
            <Button
              danger
              loading={cancel.isPending}
              onClick={() =>
                modal.confirm({
                  title: t("Cancel this count?"),
                  content: t("Nothing is changed in stock. What was typed is kept for reference."),
                  okText: t("Cancel count"),
                  okButtonProps: { danger: true },
                  cancelText: t("Keep counting"),
                  onOk: () => cancel.mutateAsync(),
                })
              }
            >
              {t("Cancel count")}
            </Button>
            <Button onClick={() => save.mutate()} loading={save.isPending} disabled={!dirty}>
              {t("Save")}
            </Button>
            <Button
              type="primary"
              icon={<CheckOutlined aria-hidden />}
              disabled={dirty || !c.lines_counted}
              loading={apply.isPending}
              onClick={() =>
                modal.confirm({
                  title: t("Apply {number}?", { number: c.number }),
                  content:
                    changed.length === 0
                      ? t("Everything counted matches: nothing changes.")
                      : t(
                          "{n} batches change by {boxes} boxes ({value} at cost). Batches not counted stay as they are.",
                          {
                            n: changed.length,
                            boxes: signed(boxes),
                            value: money(value),
                          },
                        ),
                  okText: t("Apply"),
                  onOk: () => apply.mutateAsync(),
                })
              }
            >
              {t("Apply count")}
            </Button>
          </Flex>
        )}
      </Flex>
      <Typography.Paragraph type="secondary" className="intro">
        {c.note ? `${c.note} · ` : ""}
        {t("Started {when}", { when: when(c.created_at) })}
        {c.created_by ? ` · ${c.created_by}` : ""}
      </Typography.Paragraph>
      {save.error && (
        <Alert type="error" showIcon role="alert" title={save.error.message} style={{ marginBottom: 12 }} />
      )}
      <Card style={{ marginBottom: 16 }}>
        <Flex wrap gap={24} align="center" justify="space-between">
          <Flex vertical style={{ minWidth: 220, flex: "1 1 220px" }}>
            <span>{t("{done} of {all} batches counted", { done: c.lines_counted, all: c.lines_total })}</span>
            <Progress
              percent={Math.round((c.lines_counted / Math.max(1, c.lines_total)) * 100)}
              showInfo={false}
              aria-label={t("Counted so far")}
            />
          </Flex>
          {changed.length > 0 && (
            <span>
              {t("Differences so far: {boxes} boxes, {value}", { boxes: signed(boxes), value: money(value) })}
            </span>
          )}
          {c.count_status === "counting" && (
            <label style={{ display: "inline-flex", gap: 8, alignItems: "center" }}>
              <Switch checked={reveal} onChange={setReveal} />
              {reveal ? <EyeOutlined aria-hidden /> : <EyeInvisibleOutlined aria-hidden />}
              {t("Show the system's numbers")}
            </label>
          )}
        </Flex>
        {c.count_status === "counting" && !reveal && (
          <Typography.Paragraph type="secondary" style={{ margin: "8px 0 0" }}>
            {t("Counting blind is more accurate: count what you see, then compare.")}
          </Typography.Paragraph>
        )}
      </Card>
      <Flex wrap gap={12} align="center" style={{ marginBottom: 12 }}>
        <Input.Search
          aria-label={t("Find a batch")}
          placeholder={t("Shade, power, item code or batch")}
          allowClear
          value={find}
          onChange={(e) => setFind(e.target.value)}
          style={{ width: 300, maxWidth: "100%" }}
        />
        {c.count_status === "counting" && (
          <label style={{ display: "inline-flex", gap: 8, alignItems: "center" }}>
            <Switch checked={todo} onChange={setTodo} />
            {t("Only batches not counted yet")}
          </label>
        )}
      </Flex>
      {open && c.empty_batches.length > 0 && (
        <Flex wrap gap={8} align="center" style={{ marginBottom: 12 }}>
          <Select
            aria-label={t("Add a batch the system shows as empty")}
            placeholder={t("Found boxes of a batch not listed? Add it")}
            showSearch
            optionFilterProp="label"
            value={null}
            loading={addBatch.isPending}
            onChange={(lotId: number | null) => lotId && addBatch.mutate(lotId)}
            options={c.empty_batches.map((b) => ({
              value: b.id,
              label: `${b.lot_number} · ${b.sku_code} · ${shelfName(b.shelf_code)} · ${t("expires {date}", { date: day(b.expiry_date) })}`,
            }))}
            style={{ width: 360, maxWidth: "100%" }}
          />
          <Typography.Text type="secondary" style={{ fontSize: 13 }}>
            {t("A batch never received? Use Receive stock.")}
          </Typography.Text>
        </Flex>
      )}
      {/* Item, batch and expiry share one cell so the box to type in stays on screen on a phone. */}
      <Table<Line>
        rowKey="id"
        size="small"
        pagination={false}
        dataSource={shown}
        scroll={showNumbers ? { x: 560 } : undefined}
        locale={{ emptyText: t("No batches match.") }}
        columns={[
          {
            title: t("Item and batch"),
            render: (_, l) => (
              <Flex vertical>
                <span>
                  {l.product_name} · {l.variant_name} · {power(l.lens_power || undefined)}
                </span>
                <span style={{ fontSize: 12 }}>
                  <Link to={`/inventory/batches/${l.lot_id}`} style={{ textDecoration: "underline" }}>
                    {l.lot_number}
                  </Link>{" "}
                  · {t("expires {date}", { date: day(l.expiry_date) })} · {l.sku_code}
                </span>
                <span style={{ fontSize: 12 }}>
                  <strong className="num">{shelfName(l.shelf_code)}</strong> · {l.warehouse_name}
                </span>
              </Flex>
            ),
          },
          ...(showNumbers
            ? [{ title: t("System"), dataIndex: "expected", align: "end" as const, className: "num" }]
            : []),
          {
            title: t("Counted"),
            align: "end",
            render: (_, l) =>
              open ? (
                <InputNumber
                  aria-label={t("Boxes of {code}, batch {lot}", { code: l.sku_code, lot: l.lot_number })}
                  min={0}
                  max={100000}
                  precision={0}
                  value={l.id in typed ? typed[l.id] : l.counted}
                  onChange={(v) => {
                    setTyped((all) => ({ ...all, [l.id]: v === null ? null : Number(v) }));
                    setDirty(true);
                  }}
                  style={{ width: 100 }}
                />
              ) : (
                <span className="num">{l.counted ?? "—"}</span>
              ),
          },
          ...(showNumbers
            ? [
                {
                  title: t("Difference"),
                  align: "end" as const,
                  render: (_: unknown, l: Line) =>
                    l.difference === null ? (
                      "—"
                    ) : l.difference === 0 ? (
                      <Tag color="success">{t("Matches")}</Tag>
                    ) : (
                      <Tag color="warning" className="num">
                        {signed(l.difference)}
                      </Tag>
                    ),
                },
              ]
            : []),
        ]}
      />
      {dirty && (
        <Typography.Paragraph type="secondary" style={{ marginTop: 8 }}>
          {t("Save before applying. Saving keeps your place if you stop for a break.")}
        </Typography.Paragraph>
      )}
    </>
  );
}
