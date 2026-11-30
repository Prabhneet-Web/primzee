import { CopyOutlined, DownloadOutlined, StopOutlined, TagOutlined, WhatsAppOutlined } from "@ant-design/icons";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Alert,
  App,
  Breadcrumb,
  Button,
  Card,
  Col,
  DatePicker,
  Descriptions,
  Flex,
  Form,
  Input,
  InputNumber,
  Modal,
  Row,
  Segmented,
  Statistic,
  Table,
  Tag,
  Typography,
} from "antd";
import dayjs, { type Dayjs } from "dayjs";
import { useState } from "react";
import { Link, useParams } from "react-router";

import { client, unwrap, type Schemas } from "../api";
import { useCan } from "../auth";
import { day, money, power, when } from "../format";
import { t } from "../i18n";
import { Loading } from "../loading";
import { ErrorState } from "../states";
import { shelfName } from "../warehouse";

type RadarRow = Schemas["RadarRow"];
type Trace = Schemas["TraceRow"];

const STAGES = ["delivered", "on_the_way", "packed", "returned"];

/** Where a batch's boxes are, in words; red and "repack" only once the batch is recalled. */
function stage(key: string, recalled: boolean): [string, string] {
  if (key === "delivered") return [t("With the customer"), recalled ? "error" : "default"];
  if (key === "on_the_way") return [t("On the way"), recalled ? "warning" : "default"];
  if (key === "packed")
    return recalled ? [t("Packed, not sent: repack"), "warning"] : [t("Packed, not sent"), "default"];
  if (key === "returned") return [t("Came back"), "default"];
  return [key, "default"];
}

const boxes = (n: number) => (n === 1 ? t("1 box") : t("{n} boxes", { n }));
const markDownLabel = (n: number) => (n === 1 ? t("Mark down 1 item") : t("Mark down {n} items", { n }));

/** wa.me wants the number in digits only. */
const whatsapp = (phone: string) => `https://wa.me/${phone.replace(/\D/g, "")}`;

// ------------------------------------------------------------------ Stock > Sell before expiry

/** Batches reaching their sell-by date soon: how many boxes will be left at today's pace, and markdowns to move them. */
export function ExpiryRadar() {
  const can = useCan();
  const [days, setDays] = useState(90);
  const [picked, setPicked] = useState<RadarRow[]>([]);
  const [open, setOpen] = useState(false);
  const radar = useQuery({
    queryKey: ["expiry-radar", days],
    queryFn: () => unwrap(client.GET("/api/v1/admin/inventory/expiry-radar", { params: { query: { days } } })),
  });
  const pricing = can("catalog.update");
  if (radar.error) return <ErrorState error={radar.error} retry={() => radar.refetch()} />;
  const r = radar.data;
  return (
    <Flex vertical gap={12}>
      <Typography.Paragraph type="secondary" style={{ margin: 0 }}>
        {t(
          "A box is sold until its sell-by date (its expiry minus the minimum shelf life). At each item's selling pace over the last 60 days, these batches will still have boxes left then. Mark them down to sell them in time; the oldest batch is packed first.",
        )}
      </Typography.Paragraph>
      <Flex wrap gap={12} align="center" justify="space-between">
        <Segmented
          aria-label={t("Sell-by dates within")}
          value={days}
          onChange={(v) => {
            setDays(Number(v));
            setPicked([]);
          }}
          options={[30, 60, 90, 180].map((n) => ({ value: n, label: t("{n} days", { n }) }))}
        />
        {pricing && (
          <Button
            type="primary"
            icon={<TagOutlined aria-hidden />}
            disabled={!picked.length}
            onClick={() => setOpen(true)}
          >
            {picked.length ? markDownLabel(new Set(picked.map((p) => p.sku_id)).size) : t("Mark down")}
          </Button>
        )}
      </Flex>
      {r && (
        <Row gutter={[12, 12]}>
          <Col xs={12} md={6}>
            <Card size="small">
              <Statistic title={t("Boxes left over at the sell-by date")} value={r.at_risk} className="fig" />
            </Card>
          </Col>
          <Col xs={12} md={6}>
            <Card size="small">
              <Statistic title={t("What they cost")} value={money(r.at_risk_cost)} className="fig" />
            </Card>
          </Col>
        </Row>
      )}
      <Table<RadarRow>
        rowKey="lot_id"
        size="small"
        loading={radar.isPending}
        dataSource={r?.rows}
        pagination={{ pageSize: 50, hideOnSinglePage: true }}
        scroll={{ x: 980 }}
        rowSelection={
          pricing
            ? { selectedRowKeys: picked.map((p) => p.lot_id), onChange: (_keys, rows) => setPicked(rows) }
            : undefined
        }
        locale={{ emptyText: t("Nothing reaches its sell-by date in this time. Good.") }}
        columns={[
          {
            title: t("Item"),
            render: (_, row) => (
              <Flex vertical>
                <span>
                  {row.product_name} · {row.variant_name} · {power(row.power ?? undefined)}
                </span>
                <span style={{ fontSize: 12 }}>{row.sku_code}</span>
              </Flex>
            ),
          },
          {
            title: t("Batch"),
            render: (_, row) => <Link to={`/inventory/batches/${row.lot_id}`}>{row.lot_number}</Link>,
          },
          { title: t("Boxes"), dataIndex: "boxes", align: "end", className: "num" },
          {
            title: t("Sell by"),
            render: (_, row) => (
              <Flex vertical>
                <span>{day(row.sell_by)}</span>
                <span style={{ fontSize: 12 }}>
                  {row.days_left === 1 ? t("tomorrow") : t("in {n} days", { n: row.days_left })}
                </span>
              </Flex>
            ),
          },
          {
            title: t("Sells a day"),
            dataIndex: "per_day",
            align: "end",
            className: "num",
            render: (v: string) => Number(v).toLocaleString(undefined, { maximumFractionDigits: 2 }),
          },
          {
            title: t("Left over"),
            align: "end",
            render: (_, row) =>
              row.at_risk > 0 ? (
                <Tag color="warning" style={{ marginInlineEnd: 0 }}>
                  {boxes(row.at_risk)}
                </Tag>
              ) : (
                <Tag color="success" style={{ marginInlineEnd: 0 }}>
                  {t("Sells in time")}
                </Tag>
              ),
          },
          {
            title: t("Cost left over"),
            align: "end",
            className: "num",
            render: (_, row) => (row.at_risk_cost === null ? "—" : money(row.at_risk_cost)),
          },
          {
            title: t("Price"),
            align: "end",
            render: (_, row) => (
              <Flex vertical align="end">
                <span className="num">{money(row.price)}</span>
                {row.markdown && (
                  <Tag color="purple" style={{ marginInlineEnd: 0 }}>
                    {t("{n}% off until {date}", { n: row.markdown.percent_off, date: day(row.markdown.ends_on) })}
                  </Tag>
                )}
              </Flex>
            ),
          },
        ]}
      />
      <LiveMarkdowns pricing={pricing} />
      {open && (
        <MarkdownDialog
          rows={picked}
          onClose={(done) => {
            setOpen(false);
            if (done) setPicked([]);
          }}
        />
      )}
    </Flex>
  );
}

/** Mark the picked items down: one percentage, until a date (the earliest sell-by of the picked batches). */
function MarkdownDialog({ rows, onClose }: { rows: RadarRow[]; onClose: (done: boolean) => void }) {
  const queryClient = useQueryClient();
  const { message } = App.useApp();
  const items = [...new Map(rows.map((r) => [r.sku_id, r])).values()];
  const earliest = rows.map((r) => r.sell_by).sort()[0];
  const [percent, setPercent] = useState(20);
  const [until, setUntil] = useState<Dayjs>(
    dayjs(earliest).isAfter(dayjs()) ? dayjs(earliest) : dayjs().add(14, "day"),
  );
  const save = useMutation({
    mutationFn: () =>
      unwrap(
        client.POST("/api/v1/admin/inventory/markdowns", {
          body: { sku_ids: items.map((r) => r.sku_id), percent_off: percent, ends_on: until.format("YYYY-MM-DD") },
        }),
      ),
    onSuccess: (made) => {
      void queryClient.invalidateQueries({ queryKey: ["expiry-radar"] });
      void queryClient.invalidateQueries({ queryKey: ["markdowns"] });
      void message.success(
        made.length === 1
          ? t("1 item marked down. The website shows the new price in a minute.")
          : t("{n} items marked down. The website shows the new prices in a minute.", { n: made.length }),
      );
      onClose(true);
    },
  });
  const sale = (price: string) => {
    const regular = Number(price);
    return Math.min(Math.round((regular * (100 - percent)) / 100), regular - 1);
  };
  return (
    <Modal
      open
      title={markDownLabel(items.length)}
      okText={t("Mark down")}
      okButtonProps={{ loading: save.isPending }}
      onOk={() => save.mutate()}
      onCancel={() => onClose(false)}
    >
      <Typography.Paragraph type="secondary">
        {t(
          "Their price drops until the end date, with today's price shown crossed out on the website. On that date the regular price comes back by itself.",
        )}
      </Typography.Paragraph>
      {save.error && (
        <Alert type="error" showIcon title={save.error.message} role="alert" style={{ marginBottom: 12 }} />
      )}
      <Form layout="vertical" requiredMark={false}>
        <Flex gap={12} wrap>
          <Form.Item label={t("Percent off")} htmlFor="markdown-percent" style={{ flex: "1 1 140px" }}>
            <InputNumber
              id="markdown-percent"
              min={1}
              max={90}
              value={percent}
              onChange={(v) => setPercent(Number(v) || 1)}
              suffix="%"
              style={{ width: "100%" }}
            />
          </Form.Item>
          <Form.Item label={t("Until")} htmlFor="markdown-until" style={{ flex: "1 1 160px" }}>
            <DatePicker
              id="markdown-until"
              value={until}
              allowClear={false}
              format="D MMM YYYY"
              disabledDate={(d) => !d.isAfter(dayjs(), "day")}
              onChange={(d) => d && setUntil(d)}
              style={{ width: "100%" }}
            />
          </Form.Item>
        </Flex>
      </Form>
      <ul className="plain-list" aria-label={t("New prices")}>
        {items.map((r) => (
          <li key={r.sku_id}>
            <Flex justify="space-between" gap={8}>
              <span>
                {r.variant_name} · {power(r.power ?? undefined)}
              </span>
              <span className="num">
                <s>{money(r.price)}</s> → <b>{money(sale(r.price))}</b>
              </span>
            </Flex>
          </li>
        ))}
      </ul>
    </Modal>
  );
}

function LiveMarkdowns({ pricing }: { pricing: boolean }) {
  const queryClient = useQueryClient();
  const { message } = App.useApp();
  const live = useQuery({
    queryKey: ["markdowns"],
    queryFn: () => unwrap(client.GET("/api/v1/admin/inventory/markdowns")),
  });
  const end = useMutation({
    mutationFn: (id: number) =>
      unwrap(
        client.DELETE("/api/v1/admin/inventory/markdowns/{markdown_id}", { params: { path: { markdown_id: id } } }),
      ),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["markdowns"] });
      void queryClient.invalidateQueries({ queryKey: ["expiry-radar"] });
      void message.success(t("Markdown ended. The regular price is back."));
    },
    onError: (e) => void message.error(e.message),
  });
  if (!live.data?.length) return null;
  return (
    <Card size="small" title={t("Marked down now")}>
      <Table
        rowKey="id"
        size="small"
        pagination={false}
        dataSource={live.data}
        scroll={{ x: 560 }}
        columns={[
          { title: t("Item code"), dataIndex: "sku_code" },
          {
            title: t("Price"),
            render: (_, m) => (
              <span className="num">
                <s>{money(m.regular_price)}</s> {money(m.sale_price)}
              </span>
            ),
          },
          { title: t("Off"), render: (_, m) => `${m.percent_off}%` },
          { title: t("Until"), dataIndex: "ends_on", render: day },
          {
            title: "",
            render: (_, m) =>
              pricing && (
                <Button size="small" onClick={() => end.mutate(m.id)} loading={end.isPending && end.variables === m.id}>
                  {t("End now")}
                </Button>
              ),
          },
        ]}
      />
    </Card>
  );
}

// ------------------------------------------------------------------ one batch: where it went, and recalling it

/** One batch: every order and customer its boxes reached, what's still on the shelf, and the recall. */
export function BatchPage() {
  const { id = "" } = useParams();
  const can = useCan();
  const queryClient = useQueryClient();
  const { message, modal } = App.useApp();
  const [recalling, setRecalling] = useState(false);
  const batch = useQuery({
    queryKey: ["batch", id],
    queryFn: () =>
      unwrap(client.GET("/api/v1/admin/inventory/lots/{lot_id}", { params: { path: { lot_id: Number(id) } } })),
  });
  const after = (data: Schemas["Batch"], text: string) => {
    queryClient.setQueryData(["batch", id], data);
    for (const key of [["lots"], ["expiry-radar"], ["stock"]]) void queryClient.invalidateQueries({ queryKey: key });
    void message.success(text);
  };
  const lift = useMutation({
    mutationFn: () =>
      unwrap(
        client.DELETE("/api/v1/admin/inventory/lots/{lot_id}/recall", { params: { path: { lot_id: Number(id) } } }),
      ),
    onSuccess: (data) => after(data, t("Recall lifted. The boxes are back on sale.")),
    onError: (e) => void message.error(e.message),
  });
  const crumbs = (
    <Breadcrumb
      style={{ marginBottom: 12 }}
      items={[{ title: <Link to="/inventory?tab=lots">{t("Stock")}</Link> }, { title: t("Batch") }]}
    />
  );
  if (batch.error)
    return (
      <>
        {crumbs}
        <ErrorState page error={batch.error} />
      </>
    );
  if (!batch.data)
    return (
      <>
        {crumbs}
        <Loading shape="detail" />
      </>
    );
  const b = batch.data;
  const people = can("customers.view");
  const reached = b.orders.filter((o) => o.stage === "delivered" || o.stage === "on_the_way");
  const notify = !!b.recalled_at && people && reached.length > 0; // the copyable notice sits beside the details
  const notice = t(
    "Important from PRIMZEE: batch {lot} of {product} {shade} is being recalled. Please stop wearing these lenses and reply to this message: we'll replace them free of charge.",
    { lot: b.lot_number, product: b.product_name, shade: b.variant_name },
  );
  return (
    <>
      {crumbs}
      <Flex justify="space-between" align="center" wrap gap={12}>
        <Typography.Title level={1} style={{ margin: 0 }}>
          {t("Batch {lot}", { lot: b.lot_number })}
        </Typography.Title>
        {can("inventory.update") &&
          (b.recalled_at ? (
            <Button
              loading={lift.isPending}
              onClick={() =>
                modal.confirm({
                  title: t("Lift the recall?"),
                  content:
                    b.recalled_quantity === 1
                      ? t("The box taken off goes back on sale.")
                      : t("The {n} boxes taken off go back on sale.", { n: b.recalled_quantity }),
                  okText: t("Lift recall"),
                  onOk: () => lift.mutateAsync(),
                })
              }
            >
              {t("Lift recall")}
            </Button>
          ) : (
            <Button danger icon={<StopOutlined aria-hidden />} onClick={() => setRecalling(true)}>
              {t("Recall this batch")}
            </Button>
          ))}
      </Flex>
      <Typography.Paragraph type="secondary" className="intro">
        {b.product_name} · {b.variant_name} · {b.sku_code}
      </Typography.Paragraph>
      {b.recalled_at && (
        <Alert
          type="error"
          showIcon
          style={{ marginBottom: 16 }}
          title={t("Recalled on {date}: off sale, and nothing can be packed or received into it.", {
            date: when(b.recalled_at),
          })}
          description={b.recall_note}
        />
      )}
      <Row gutter={16}>
        <Col xs={24} lg={notify ? 12 : 24}>
          <Card style={{ marginBottom: 16 }} title={t("The batch")}>
            <Descriptions
              size="small"
              column={notify ? 1 : { xs: 1, md: 2, xl: 3 }}
              items={[
                { label: t("Expires"), children: day(b.expiry_date) },
                { label: t("Sold until"), children: day(b.sell_by) },
                { label: t("On the shelf"), children: <span className="num">{b.quantity_on_hand}</span> },
                { label: t("Received"), children: <span className="num">{b.received}</span> },
                { label: t("First received"), children: when(b.received_first) },
                { label: t("Supplier"), children: b.supplier ?? "—" },
                { label: t("Box cost"), children: b.unit_cost === null ? "—" : money(b.unit_cost) },
                ...(b.recalled_at
                  ? [
                      {
                        label: t("Taken off for the recall"),
                        children: <span className="num">{b.recalled_quantity}</span>,
                      },
                    ]
                  : []),
              ]}
            />
            {b.places.length > 0 && (
              <Table
                size="small"
                rowKey="id"
                pagination={false}
                style={{ marginTop: 12 }}
                dataSource={b.places}
                title={() => t("Where its boxes are now")}
                columns={[
                  { title: t("Warehouse"), dataIndex: "warehouse_name" },
                  { title: t("Shelf"), render: (_, l) => <strong className="num">{shelfName(l.shelf_code)}</strong> },
                  { title: t("Boxes"), dataIndex: "quantity_on_hand", align: "right", className: "num" },
                ]}
              />
            )}
          </Card>
        </Col>
        {notify && (
          <Col xs={24} lg={12}>
            <Card style={{ marginBottom: 16 }} title={t("Message for these customers")}>
              <Typography.Paragraph>{notice}</Typography.Paragraph>
              <Button
                icon={<CopyOutlined aria-hidden />}
                onClick={() =>
                  void navigator.clipboard
                    .writeText(notice)
                    .then(() => message.success(t("Copied. Paste it into WhatsApp.")))
                }
              >
                {t("Copy message")}
              </Button>
            </Card>
          </Col>
        )}
      </Row>
      <Card
        title={t("Where its boxes went")}
        extra={
          people &&
          b.orders.length > 0 && (
            <Button
              size="small"
              icon={<DownloadOutlined aria-hidden />}
              onClick={() => void downloadTrace(b.id, b.lot_number).catch((e: Error) => message.error(e.message))}
            >
              {t("Download CSV")}
            </Button>
          )
        }
      >
        <Flex wrap gap={8} style={{ marginBottom: 12 }}>
          <Tag>
            {b.totals.customers === 1
              ? t("1 customer has them")
              : t("{n} customers have them", { n: b.totals.customers })}
          </Tag>
          {STAGES.map((key) => {
            const [label, color] = stage(key, !!b.recalled_at);
            return b.totals[key] ? (
              <Tag key={key} color={color}>
                {label}: {b.totals[key]}
              </Tag>
            ) : null;
          })}
        </Flex>
        <Table<Trace>
          rowKey="order_number"
          size="small"
          pagination={{ pageSize: 25, hideOnSinglePage: true }}
          dataSource={b.orders}
          scroll={{ x: 720 }}
          locale={{ emptyText: t("No boxes from this batch have gone to an order yet.") }}
          columns={[
            {
              title: t("Order"),
              render: (_, o) => <Link to={`/orders/${o.order_number}`}>{o.order_number}</Link>,
            },
            {
              title: t("Where"),
              render: (_, o) => {
                const [label, color] = stage(o.stage, !!b.recalled_at);
                return <Tag color={color}>{label}</Tag>;
              },
            },
            { title: t("Boxes"), dataIndex: "boxes", align: "end", className: "num" },
            ...(people
              ? [
                  {
                    title: t("Customer"),
                    render: (_: unknown, o: Trace) =>
                      o.user_id ? <Link to={`/customers/${o.user_id}`}>{o.customer ?? "—"}</Link> : (o.customer ?? "—"),
                  },
                  {
                    title: t("Contact"),
                    render: (_: unknown, o: Trace) =>
                      o.phone_number ? (
                        <Flex gap={4} wrap>
                          <a href={`tel:${o.phone_number}`}>{o.phone_number}</a>
                          <a
                            href={whatsapp(o.phone_number)}
                            target="_blank"
                            rel="noreferrer"
                            aria-label={t("WhatsApp {phone}", { phone: o.phone_number })}
                          >
                            <WhatsAppOutlined aria-hidden />
                          </a>
                        </Flex>
                      ) : (
                        "—"
                      ),
                  },
                ]
              : []),
            { title: t("Delivered"), dataIndex: "delivered_at", render: day },
          ]}
        />
      </Card>
      {recalling && (
        <RecallDialog id={Number(id)} lot={b.lot_number} onDone={after} onClose={() => setRecalling(false)} />
      )}
    </>
  );
}

async function downloadTrace(id: number, lot: string) {
  const { data, error } = await client.GET("/api/v1/admin/inventory/lots/{lot_id}", {
    params: { path: { lot_id: id }, query: { export: "csv" } },
    parseAs: "blob",
  });
  if (error || !data) throw new Error(t("The list couldn't be downloaded. Try again."));
  const url = URL.createObjectURL(data as Blob);
  Object.assign(document.createElement("a"), { href: url, download: `primzee-batch-${lot}.csv` }).click();
  URL.revokeObjectURL(url);
}

function RecallDialog({
  id,
  lot,
  onDone,
  onClose,
}: {
  id: number;
  lot: string;
  onDone: (data: Schemas["Batch"], text: string) => void;
  onClose: () => void;
}) {
  const [note, setNote] = useState("");
  const save = useMutation({
    mutationFn: () =>
      unwrap(
        client.POST("/api/v1/admin/inventory/lots/{lot_id}/recall", {
          params: { path: { lot_id: id } },
          body: { note },
        }),
      ),
    onSuccess: (data) => {
      onDone(data, t("Batch {lot} recalled: off sale now.", { lot }));
      onClose();
    },
  });
  return (
    <Modal
      open
      title={t("Recall batch {lot}?", { lot })}
      okText={t("Recall")}
      okButtonProps={{ danger: true, disabled: !note.trim(), loading: save.isPending }}
      onOk={() => save.mutate()}
      onCancel={onClose}
    >
      <Typography.Paragraph>
        {t(
          "Its boxes come off sale at once (booked as written off), and none can be packed, received into it or put back on the shelf. Orders already packed from it are listed to repack. You can lift the recall if it was a mistake.",
        )}
      </Typography.Paragraph>
      {save.error && (
        <Alert type="error" showIcon title={save.error.message} role="alert" style={{ marginBottom: 12 }} />
      )}
      <Form layout="vertical" requiredMark={false}>
        <Form.Item
          label={t("Why")}
          htmlFor="recall-note"
          extra={t("The supplier's notice or the ministry's reference.")}
        >
          <Input.TextArea
            id="recall-note"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            maxLength={255}
            rows={2}
          />
        </Form.Item>
      </Form>
    </Modal>
  );
}
