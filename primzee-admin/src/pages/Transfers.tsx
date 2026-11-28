import { ArrowRightOutlined, DeleteOutlined, PlusOutlined, PrinterOutlined, ScanOutlined } from "@ant-design/icons";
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
  Table,
  Tabs,
  Tag,
  Typography,
} from "antd";
import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router";

import { client, unwrap, type Schemas } from "../api";
import { useCan } from "../auth";
import { day, power, when } from "../format";
import { t } from "../i18n";
import { Loading } from "../loading";
import { ErrorState } from "../states";
import { ShelfSelect, WarehouseSelect, shelfName, useHomeWarehouse } from "../warehouse";

type Row = Schemas["StockTransferRow"];
type Transfer = Schemas["StockTransfer"];

const STATUS: Record<string, [string, string]> = {
  on_the_way: [t("On the way"), "processing"],
  received: [t("Received"), "success"],
  cancelled: [t("Cancelled"), "default"],
};

function Status({ status }: { status: string }) {
  const [label, color] = STATUS[status] ?? [status, "default"];
  return <Tag color={color}>{label}</Tag>;
}

/** Products and stock › Transfers: boxes moving between warehouses. */
export function Transfers() {
  const can = useCan();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const status = params.get("status") ?? "on_the_way";
  const page = Number(params.get("page") ?? 1);
  const rows = useQuery({
    queryKey: ["transfers", status, page],
    queryFn: () =>
      unwrap(client.GET("/api/v1/admin/transfers", { params: { query: { status: status as "on_the_way", page } } })),
    placeholderData: keepPreviousData,
  });
  return (
    <>
      <Flex justify="space-between" align="center" wrap gap={12} style={{ marginBottom: 4 }}>
        <Typography.Title level={1} style={{ margin: 0 }}>
          {t("Transfers")}
        </Typography.Title>
        {can("inventory.update") && (
          <Link to="/inventory/transfers/new">
            <Button type="primary" icon={<PlusOutlined aria-hidden />}>
              {t("New transfer")}
            </Button>
          </Link>
        )}
      </Flex>
      <Typography.Paragraph type="secondary" className="intro">
        {t(
          "Boxes sent from one warehouse to another. They leave the shelves when sent, and count as on the way until the other warehouse receives them.",
        )}
      </Typography.Paragraph>
      <Tabs
        activeKey={status}
        onChange={(key) => setParams({ status: key })}
        items={Object.entries(STATUS).map(([key, [label]]) => ({ key, label }))}
      />
      {rows.error ? (
        <ErrorState error={rows.error} retry={() => rows.refetch()} />
      ) : (
        <Table<Row>
          rowKey="id"
          size="small"
          loading={rows.isFetching}
          dataSource={rows.data?.results}
          scroll={{ x: 720 }}
          onRow={(r) => ({ onClick: () => navigate(`/inventory/transfers/${r.id}`), style: { cursor: "pointer" } })}
          locale={{ emptyText: status === "on_the_way" ? t("Nothing on the way.") : t("No transfers here yet.") }}
          pagination={{
            current: page,
            pageSize: 50,
            total: rows.data?.count ?? 0,
            hideOnSinglePage: true,
            onChange: (p) => setParams({ status, page: String(p) }),
          }}
          columns={[
            {
              title: t("Transfer"),
              render: (_, r) => (
                <Link to={`/inventory/transfers/${r.id}`} onClick={(e) => e.stopPropagation()}>
                  {r.number}
                </Link>
              ),
            },
            {
              title: t("From → to"),
              render: (_, r) => (
                <span>
                  {r.from_warehouse} <ArrowRightOutlined aria-label={t("to")} className="flip" /> {r.to_warehouse}
                </span>
              ),
            },
            { title: t("Boxes"), dataIndex: "boxes", align: "right", className: "num" },
            { title: t("Sent"), dataIndex: "sent_at", render: when },
            { title: t("By"), dataIndex: "sent_by", render: (v: string | null) => v ?? "—" },
            { title: t("Status"), render: (_, r) => <Status status={r.transfer_status} /> },
          ]}
        />
      )}
    </>
  );
}

type Line = {
  lot_id: number;
  label: string;
  sku_code: string;
  lot_number: string;
  expiry_date: string;
  shelf: string | null;
  here: number;
  quantity: number;
};

/** New transfer: pick the warehouses, scan or type each item, then how many boxes go from which shelf. */
export function NewTransfer() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [params] = useSearchParams();
  const [home] = useHomeWarehouse();
  const [from, setFrom] = useState<number | undefined>(Number(params.get("from")) || undefined);
  const [to, setTo] = useState<number | undefined>(Number(params.get("to")) || undefined);
  const [lines, setLines] = useState<Line[]>([]);
  const [scan, setScan] = useState("");
  const [scanError, setScanError] = useState("");
  const [note, setNote] = useState("");
  const scanInput = useRef<HTMLInputElement>(null);
  const source = from ?? home;

  const lookup = useMutation({
    mutationFn: async (code: string) => {
      const page = await unwrap(client.GET("/api/v1/admin/inventory", { params: { query: { code } } }));
      const sku = page.results[0];
      if (!sku) throw new Error(t("Nothing has the code {code}. Check the label.", { code }));
      return unwrap(client.GET("/api/v1/admin/inventory/{sku_code}", { params: { path: { sku_code: sku.sku_code } } }));
    },
    onSuccess: (sku) => {
      const here = sku.lots.filter((l) => l.warehouse_id === source && !l.recalled);
      if (!here.length)
        return setScanError(t("There are no boxes of {code} in this warehouse.", { code: sku.sku_code }));
      setScanError("");
      const label = `${sku.product_name} · ${sku.variant_name} · ${power(sku.attributes.lens_power)}`;
      setLines((all) => [
        ...all,
        ...here
          .filter((l) => !all.some((x) => x.lot_id === l.id))
          .map((l) => ({
            lot_id: l.id,
            label,
            sku_code: sku.sku_code,
            lot_number: l.lot_number,
            expiry_date: l.expiry_date,
            shelf: l.shelf_code ?? null,
            here: l.quantity_on_hand,
            quantity: 0,
          })),
      ]);
    },
    onError: (error) => setScanError(error.message),
  });
  // Opened from an order that can't be packed here: start with that item listed.
  const prefill = params.get("sku");
  const { mutate: find } = lookup;
  useEffect(() => {
    if (prefill && source) find(prefill);
  }, [prefill, source, find]);

  const send = useMutation({
    mutationFn: () =>
      unwrap(
        client.POST("/api/v1/admin/transfers", {
          body: {
            from_warehouse_id: source ?? 0,
            to_warehouse_id: to ?? 0,
            note,
            lines: lines.filter((l) => l.quantity > 0).map((l) => ({ lot_id: l.lot_id, quantity: l.quantity })),
          },
        }),
      ),
    onSuccess: (r) => {
      for (const key of ["transfers", "warehouses", "warehouse", "stock", "badges"])
        void queryClient.invalidateQueries({ queryKey: [key] });
      navigate(`/inventory/transfers/${r.id}`);
    },
  });
  const boxes = lines.reduce((n, l) => n + l.quantity, 0);
  return (
    <>
      <Breadcrumb
        style={{ marginBottom: 8 }}
        items={[{ title: <Link to="/inventory/transfers">{t("Transfers")}</Link> }, { title: t("New transfer") }]}
      />
      <Typography.Title level={1} style={{ marginTop: 0 }}>
        {t("New transfer")}
      </Typography.Title>
      <Typography.Paragraph type="secondary" className="intro">
        {t("Scan each item you're sending, then enter how many boxes go from each shelf.")}
      </Typography.Paragraph>
      <Card style={{ marginBottom: 16 }}>
        <Form layout="vertical" component="div">
          <Flex wrap gap={12} align="flex-end">
            <Form.Item label={t("From")} htmlFor="transfer-from" style={{ marginBottom: 0 }}>
              <WarehouseSelect
                id="transfer-from"
                value={source}
                onChange={(v) => {
                  setFrom(v);
                  setLines([]);
                }}
              />
            </Form.Item>
            <Form.Item label={t("To")} htmlFor="transfer-to" style={{ marginBottom: 0 }}>
              <WarehouseSelect id="transfer-to" value={to} onChange={setTo} />
            </Form.Item>
            <Form.Item
              label={t("Scan the barcode or type the item code")}
              htmlFor="transfer-scan"
              validateStatus={scanError ? "error" : undefined}
              help={scanError || t("Its batches on this warehouse's shelves are listed below.")}
              style={{ marginBottom: 0, flex: 1, minWidth: 260 }}
            >
              <Input
                ref={(el) => {
                  scanInput.current = el?.input ?? null;
                }}
                id="transfer-scan"
                value={scan}
                onChange={(e) => setScan(e.target.value)}
                onPressEnter={() => {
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
      {source && to && source === to && (
        <Alert type="warning" showIcon title={t("Pick two different warehouses.")} style={{ marginBottom: 12 }} />
      )}
      {send.error && (
        <Alert type="error" showIcon role="alert" title={send.error.message} style={{ marginBottom: 12 }} />
      )}
      <Table<Line>
        rowKey="lot_id"
        size="small"
        pagination={false}
        scroll={{ x: 720 }}
        dataSource={lines}
        locale={{ emptyText: t("Scan the first item to start.") }}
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
          { title: t("Shelf"), render: (_, l) => shelfName(l.shelf) },
          { title: t("Batch"), dataIndex: "lot_number" },
          { title: t("Expires"), dataIndex: "expiry_date", render: day },
          { title: t("There"), dataIndex: "here", align: "right", className: "num" },
          {
            title: t("Boxes to send"),
            render: (_, l) => (
              <InputNumber
                aria-label={t("Boxes to send of batch {number}", { number: l.lot_number })}
                min={0}
                max={l.here}
                value={l.quantity}
                onChange={(n) =>
                  setLines((all) => all.map((x) => (x.lot_id === l.lot_id ? { ...x, quantity: n ?? 0 } : x)))
                }
              />
            ),
          },
          {
            title: "",
            render: (_, l) => (
              <Button
                aria-label={t("Remove batch {number}", { number: l.lot_number })}
                icon={<DeleteOutlined aria-hidden />}
                onClick={() => setLines((all) => all.filter((x) => x.lot_id !== l.lot_id))}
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
              htmlFor="transfer-note"
              style={{ marginBottom: 0, flex: 1, minWidth: 240 }}
            >
              <Input
                id="transfer-note"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder={t("e.g. driver's name, van number")}
                maxLength={255}
              />
            </Form.Item>
            <Button
              type="primary"
              size="large"
              loading={send.isPending}
              disabled={!boxes || !to || source === to}
              onClick={() => send.mutate()}
            >
              {boxes === 1 ? t("Send 1 box") : t("Send {n} boxes", { n: boxes })}
            </Button>
          </Flex>
        </Form>
      )}
    </>
  );
}

/** One transfer: what was sent, and receiving it (what arrived, onto which shelf) or cancelling it. */
export function TransferPage() {
  const id = Number(useParams().id);
  const can = useCan();
  const { message, modal } = App.useApp();
  const queryClient = useQueryClient();
  const [arrived, setArrived] = useState<Record<number, { boxes: number; shelf: number | null }>>({});
  const transfer = useQuery({
    queryKey: ["transfer", id],
    queryFn: () =>
      unwrap(client.GET("/api/v1/admin/transfers/{transfer_id}", { params: { path: { transfer_id: id } } })),
  });
  const done = (data: Transfer, text: string) => {
    queryClient.setQueryData(["transfer", id], data);
    for (const key of ["transfers", "warehouses", "warehouse", "stock", "stock-sku", "badges"])
      void queryClient.invalidateQueries({ queryKey: [key] });
    void message.success(text);
  };
  const receive = useMutation({
    mutationFn: (lines: Schemas["ArrivedLineRequest"][]) =>
      unwrap(
        client.POST("/api/v1/admin/transfers/{transfer_id}/receive", {
          params: { path: { transfer_id: id } },
          body: { lines },
        }),
      ),
    onSuccess: (data) => done(data, t("Received. The boxes are on the shelves you chose.")),
  });
  const cancel = useMutation({
    mutationFn: () =>
      unwrap(client.POST("/api/v1/admin/transfers/{transfer_id}/cancel", { params: { path: { transfer_id: id } } })),
    onSuccess: (data) => done(data, t("Cancelled. The boxes are back on the shelves they left.")),
    onError: (error) => void message.error(error.message),
  });
  const d = transfer.data;
  if (transfer.error) return <ErrorState page error={transfer.error} retry={() => transfer.refetch()} />;
  if (!d) return <Loading shape="detail" />;
  const open = d.transfer_status === "on_the_way" && can("inventory.update");
  const got = (l: Transfer["lines"][number]) => arrived[l.id] ?? { boxes: l.quantity, shelf: l.suggested_shelf_id };
  const missing = open ? d.lines.reduce((n, l) => n + l.quantity - got(l).boxes, 0) : 0;
  return (
    <>
      <Breadcrumb
        className="no-print"
        style={{ marginBottom: 8 }}
        items={[{ title: <Link to="/inventory/transfers">{t("Transfers")}</Link> }, { title: d.number }]}
      />
      <Flex justify="space-between" align="center" wrap gap={12}>
        <Typography.Title level={1} style={{ margin: 0 }}>
          {t("Transfer {number}", { number: d.number })} <Status status={d.transfer_status} />
        </Typography.Title>
        <Button className="no-print" icon={<PrinterOutlined aria-hidden />} onClick={() => window.print()}>
          {t("Print for the driver")}
        </Button>
      </Flex>
      <dl className="facts" style={{ margin: "12px 0 16px" }}>
        <div>
          <dt>{t("From")}</dt>
          <dd>{d.from_warehouse}</dd>
        </div>
        <div>
          <dt>{t("To")}</dt>
          <dd>{d.to_warehouse}</dd>
        </div>
        <div>
          <dt>{t("Sent")}</dt>
          <dd>
            {when(d.sent_at)}
            {d.sent_by && ` · ${d.sent_by}`}
          </dd>
        </div>
        {d.closed_at && (
          <div>
            <dt>{d.transfer_status === "received" ? t("Received") : t("Cancelled")}</dt>
            <dd>
              {when(d.closed_at)}
              {d.closed_by && ` · ${d.closed_by}`}
            </dd>
          </div>
        )}
      </dl>
      {d.note && <Typography.Paragraph>{d.note}</Typography.Paragraph>}
      {receive.error && (
        <Alert type="error" showIcon role="alert" title={receive.error.message} style={{ marginBottom: 12 }} />
      )}
      <Table
        rowKey="id"
        size="small"
        pagination={false}
        scroll={{ x: 760 }}
        dataSource={d.lines}
        columns={[
          {
            title: t("Item"),
            render: (_, l) => (
              <Flex vertical>
                <span>
                  {l.product_name} · {l.variant_name}
                </span>
                <span style={{ fontSize: 12 }}>{l.sku_code}</span>
              </Flex>
            ),
          },
          { title: t("Batch"), dataIndex: "lot_number" },
          { title: t("Expires"), dataIndex: "expiry_date", render: day },
          { title: t("From shelf"), render: (_, l) => shelfName(l.from_shelf) },
          { title: t("Sent"), dataIndex: "quantity", align: "right", className: "num" },
          open
            ? {
                title: t("Arrived"),
                render: (_, l) => (
                  <InputNumber
                    aria-label={t("Boxes that arrived of batch {number}", { number: l.lot_number })}
                    min={0}
                    max={l.quantity}
                    value={got(l).boxes}
                    status={got(l).boxes < l.quantity ? "warning" : undefined}
                    onChange={(n) => setArrived({ ...arrived, [l.id]: { ...got(l), boxes: n ?? 0 } })}
                  />
                ),
              }
            : {
                title: t("Arrived"),
                align: "right" as const,
                className: "num",
                render: (_, l) =>
                  l.received_quantity === null ? (
                    "—"
                  ) : l.received_quantity < l.quantity ? (
                    <Tag color="error">{t("{n} missing", { n: l.quantity - l.received_quantity })}</Tag>
                  ) : (
                    l.received_quantity
                  ),
              },
          open
            ? {
                title: t("Onto shelf"),
                render: (_, l) => (
                  <ShelfSelect
                    ariaLabel={t("Shelf for batch {number}", { number: l.lot_number })}
                    warehouseId={d.to_warehouse_id}
                    value={got(l).shelf}
                    onChange={(shelf) => setArrived({ ...arrived, [l.id]: { ...got(l), shelf } })}
                  />
                ),
              }
            : {
                title: t("Onto shelf"),
                render: (_, l) => (l.received_quantity === null ? "—" : shelfName(l.to_shelf)),
              },
        ]}
      />
      {open && (
        <Flex className="no-print" wrap gap={12} align="center" justify="space-between" style={{ marginTop: 16 }}>
          <output>
            <Typography.Text type={missing ? "warning" : "secondary"}>
              {missing
                ? missing === 1
                  ? t("1 box didn't arrive. It'll be booked as missing from stock.")
                  : t("{n} boxes didn't arrive. They'll be booked as missing from stock.", { n: missing })
                : t("Check each box against the batch, then confirm.")}
            </Typography.Text>
          </output>
          <Flex gap={8} wrap>
            <Button
              danger
              loading={cancel.isPending}
              onClick={() =>
                modal.confirm({
                  title: t("Cancel {number}?", { number: d.number }),
                  content: t("Only if it was sent by mistake: the boxes go back to the shelves they left."),
                  okText: t("Cancel transfer"),
                  okButtonProps: { danger: true },
                  cancelText: t("Keep it"),
                  onOk: () => cancel.mutateAsync(),
                })
              }
            >
              {t("Cancel transfer")}
            </Button>
            <Button
              type="primary"
              loading={receive.isPending}
              onClick={() =>
                receive.mutate(
                  d.lines.map((l) => ({ line_id: l.id, received_quantity: got(l).boxes, shelf_id: got(l).shelf })),
                )
              }
            >
              {t("Confirm what arrived")}
            </Button>
          </Flex>
        </Flex>
      )}
    </>
  );
}
