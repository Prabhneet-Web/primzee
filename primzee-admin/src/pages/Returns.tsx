import { CheckOutlined, InboxOutlined, StopOutlined, UndoOutlined } from "@ant-design/icons";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Alert,
  App,
  Badge,
  Breadcrumb,
  Button,
  Card,
  DatePicker,
  Descriptions,
  Flex,
  Form,
  Input,
  Modal,
  Radio,
  Table,
  Tabs,
  Tag,
  Typography,
} from "antd";
import dayjs from "dayjs";
import { useState, type ReactNode } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router";

import { client, unwrap, type Schemas } from "../api";
import { useCan } from "../auth";
import { day, money, PAYMENT_METHOD, Phone, RETURN_REASON, when } from "../format";
import { t } from "../i18n";
import { Loading } from "../loading";
import { SavedViews } from "../views";
import { ErrorState } from "../states";

type Return = Schemas["Return"];
type Refund = Schemas["Refund"];

const STEPS: Record<string, [string, string]> = {
  requested: [t("To review"), "warning"],
  approved: [t("Waiting for the boxes"), "processing"],
  received: [t("To refund"), "blue"],
  refunded: [t("Refunded"), "success"],
  rejected: [t("Rejected"), "default"],
  closed: [t("Closed"), "default"],
};
const CONDITIONS = [
  { value: "unopened", label: t("Unopened (back on the shelf)") },
  { value: "opened", label: t("Opened") },
  { value: "damaged", label: t("Damaged") },
];
const REFUND: Record<string, [string, string]> = {
  requested: [t("To send"), "warning"],
  processing: [t("Awaiting transfer"), "processing"],
  succeeded: [t("Refunded"), "success"],
  failed: [t("Failed"), "error"],
};

const Step = ({ status }: { status: string }) => {
  const [label, color] = STEPS[status] ?? [status, "default"];
  return <Tag color={color}>{label}</Tag>;
};

export function Returns() {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const status = params.get("status") ?? "requested";
  const page = Number(params.get("page") ?? 1);
  const query = { status: status === "all" ? undefined : status, q: params.get("q") || undefined, page };
  const rows = useQuery({
    queryKey: ["returns", query],
    queryFn: () => unwrap(client.GET("/api/v1/admin/returns", { params: { query } })),
    placeholderData: keepPreviousData,
  });
  const counts = useQuery({
    queryKey: ["returns", "counts"],
    queryFn: () => unwrap(client.GET("/api/v1/admin/returns/counts")),
  });
  return (
    <>
      <Typography.Title level={1} style={{ marginTop: 0 }}>
        {t("Returns")}
      </Typography.Title>
      <Typography.Paragraph type="secondary" className="intro">
        {t("Customers asking to send boxes back. Approve the request, record the boxes when they arrive, then refund.")}
      </Typography.Paragraph>
      <Tabs
        activeKey={status}
        onChange={(s) => setParams({ status: s })}
        items={[
          ...["requested", "approved", "received", "refunded", "rejected"].map((s) => ({
            key: s,
            label: (
              <Flex gap={6} align="center">
                {STEPS[s][0]}
                <Badge count={counts.data?.[s] ?? 0} showZero color={counts.data?.[s] ? "#5A2D4E" : "#C9C6C8"} />
              </Flex>
            ),
          })),
          { key: "all", label: t("All") },
        ]}
      />
      <search>
        <Flex wrap gap={8} align="flex-start">
          <Input.Search
            aria-label={t("Search returns")}
            placeholder={t("Return or order number, phone")}
            allowClear
            key={params.get("q") ?? ""}
            defaultValue={params.get("q") ?? ""}
            onSearch={(q) => setParams({ status, ...(q.trim() ? { q: q.trim() } : {}) })}
            style={{ width: 300, maxWidth: "100%", marginBottom: 12 }}
          />
          <SavedViews />
        </Flex>
      </search>
      {rows.error ? (
        <ErrorState error={rows.error} retry={() => rows.refetch()} />
      ) : (
        <Table<Schemas["ReturnRow"]>
          rowKey="return_number"
          loading={rows.isFetching}
          dataSource={rows.data?.results}
          scroll={{ x: 720 }}
          locale={{ emptyText: t("Nothing here.") }}
          onRow={(r) => ({ onClick: () => navigate(`/returns/${r.return_number}`) })}
          pagination={{
            current: page,
            pageSize: 25,
            total: rows.data?.count ?? 0,
            showSizeChanger: false,
            onChange: (p) => setParams({ status, page: String(p) }),
          }}
          columns={[
            {
              title: t("Return"),
              render: (_, r) => (
                <Link to={`/returns/${r.return_number}`} onClick={(e) => e.stopPropagation()}>
                  {r.return_number}
                </Link>
              ),
            },
            { title: t("Order"), dataIndex: "order_number" },
            { title: t("Boxes"), dataIndex: "boxes", align: "right", className: "num" },
            {
              title: t("Reason"),
              ellipsis: true,
              render: (_, r) =>
                [RETURN_REASON[r.reason_code] ?? r.reason_code, r.return_reason].filter(Boolean).join(": "),
            },
            { title: t("Asked"), dataIndex: "requested_at", render: when },
            { title: t("Status"), render: (_, r) => <Step status={r.return_status} /> },
          ]}
        />
      )}
    </>
  );
}

export function ReturnDetail() {
  const { number = "" } = useParams();
  const can = useCan();
  const queryClient = useQueryClient();
  const { message, modal } = App.useApp();
  const [receiving, setReceiving] = useState(false);
  const [rejecting, setRejecting] = useState(false);
  const [rejectForm] = Form.useForm<{ reason: string }>();
  const ret = useQuery({
    queryKey: ["return", number],
    queryFn: () =>
      unwrap(client.GET("/api/v1/admin/returns/{return_number}", { params: { path: { return_number: number } } })),
  });
  const act = useMutation({
    mutationFn: ({
      step,
      body,
    }: {
      step: "approve" | "reject" | "receive" | "refund" | "collect-on";
      body?: object;
      done: string;
    }) =>
      unwrap(
        client.POST(`/api/v1/admin/returns/{return_number}/${step}` as "/api/v1/admin/returns/{return_number}/reject", {
          params: { path: { return_number: number } },
          body: body as Schemas["RejectInputRequest"],
        }),
      ),
    onSuccess: (data, { done }) => {
      queryClient.setQueryData(["return", number], data);
      void queryClient.invalidateQueries({ queryKey: ["returns"] });
      void message.success(done);
      setReceiving(false);
      setRejecting(false);
    },
    onError: (error) => void message.error(error.message),
  });
  const crumbs = (
    <Breadcrumb
      style={{ marginBottom: 12 }}
      items={[{ title: <Link to="/returns">{t("Returns")}</Link> }, { title: number }]}
    />
  );
  if (ret.error)
    return (
      <>
        {crumbs}
        <ErrorState page error={ret.error} />
      </>
    );
  if (!ret.data)
    return (
      <>
        {crumbs}
        <Loading shape="detail" />
      </>
    );
  const r: Return = ret.data;
  const manage = can("returns.update");

  return (
    <>
      {crumbs}
      <Flex justify="space-between" align="flex-start" wrap gap={12} style={{ marginBottom: 16 }}>
        <Flex vertical gap={6}>
          <Typography.Title level={1} style={{ margin: 0 }}>
            {t("Return {number}", { number: r.return_number })}
          </Typography.Title>
          <Flex gap={8} align="center" wrap>
            <Step status={r.return_status} />
            <Typography.Text type="secondary">
              {t("Order")} <Link to={`/orders/${r.order_number}`}>{r.order_number}</Link> ·{" "}
              {t("asked {date}", { date: when(r.requested_at) })}
            </Typography.Text>
          </Flex>
        </Flex>
        <Flex gap={8} wrap>
          {manage && r.return_status === "requested" && (
            <>
              <Button
                type="primary"
                icon={<CheckOutlined aria-hidden />}
                loading={act.isPending}
                onClick={() =>
                  modal.confirm({
                    title: t("Approve this return?"),
                    content: t(
                      "A message asks the customer to send the unopened boxes back, by WhatsApp or email where we have them.",
                    ),
                    okText: t("Approve"),
                    onOk: () =>
                      act.mutateAsync({
                        step: "approve",
                        done: t("Return approved. A message goes to the customer where we can reach them."),
                      }),
                  })
                }
              >
                {t("Approve")}
              </Button>
              <Button
                danger
                icon={<StopOutlined aria-hidden />}
                onClick={() => setRejecting(true)}
                style={{ marginInlineStart: 16 }}
              >
                {t("Reject")}
              </Button>
            </>
          )}
          {manage && r.return_status === "approved" && (
            <Button type="primary" icon={<InboxOutlined aria-hidden />} onClick={() => setReceiving(true)}>
              {t("Boxes arrived")}
            </Button>
          )}
          {can("orders.refund") && r.return_status === "received" && (
            <Button
              type="primary"
              icon={<UndoOutlined aria-hidden />}
              loading={act.isPending}
              onClick={() =>
                modal.confirm({
                  title: t("Refund the returned boxes?"),
                  content: t(
                    t("Card payments go back to the card at once. Cash on delivery waits for your bank transfer."),
                  ),
                  okText: t("Refund"),
                  onOk: () => act.mutateAsync({ step: "refund", done: t("Refund created.") }),
                })
              }
            >
              {t("Refund")}
            </Button>
          )}
        </Flex>
      </Flex>
      <Card style={{ marginBottom: 16 }}>
        <Descriptions
          size="small"
          column={1}
          items={[
            { label: t("Reason"), children: RETURN_REASON[r.reason_code] ?? r.reason_code },
            ...(r.return_reason ? [{ label: t("In their words"), children: r.return_reason }] : []),
            { label: t("Customer phone"), children: <Phone number={r.customer_phone} /> },
            ...(r.return_status === "approved" || r.collect_on
              ? [
                  {
                    // The shopper sees this day on their order.
                    label: t("We collect on"),
                    children:
                      manage && r.return_status === "approved" ? (
                        <DatePicker
                          aria-label={t("We collect on")}
                          value={r.collect_on ? dayjs(r.collect_on) : null}
                          disabledDate={(d) => d.isBefore(dayjs(), "day")}
                          onChange={(d) =>
                            act.mutate({
                              step: "collect-on",
                              body: { collect_on: d ? d.format("YYYY-MM-DD") : null },
                              done: t("Collection day saved. The customer sees it on their order."),
                            })
                          }
                        />
                      ) : (
                        r.collect_on && day(r.collect_on)
                      ),
                  },
                ]
              : []),
            ...(r.refund_iban
              ? [
                  {
                    label: t("Refund by bank transfer to"),
                    children: (
                      <span>
                        {r.refund_account_name} · <span className="num">{r.refund_iban}</span>
                      </span>
                    ),
                  },
                ]
              : []),
          ]}
        />
      </Card>
      <Card
        title={
          <Typography.Title level={2} style={{ fontSize: 15, margin: 0 }}>
            {t("Boxes")}
          </Typography.Title>
        }
        style={{ marginBottom: 16 }}
      >
        <Table
          rowKey="id"
          size="small"
          pagination={false}
          dataSource={r.items}
          columns={[
            { title: t("Product"), render: (_, i) => `${i.product_name} · ${i.variant_name}` },
            { title: t("Item code"), dataIndex: "sku_code" },
            { title: t("Boxes"), dataIndex: "quantity", align: "right", className: "num" },
            {
              title: t("Condition"),
              render: (_, i) =>
                i.item_condition ? (
                  <Tag color={i.item_condition === "unopened" ? "success" : "warning"}>
                    {CONDITIONS.find((c) => c.value === i.item_condition)?.label ?? i.item_condition}
                  </Tag>
                ) : (
                  "—"
                ),
            },
          ]}
        />
      </Card>
      {r.refunds.length > 0 && <RefundTable refunds={r.refunds} />}
      {receiving && (
        <ReceiveModal
          ret={r}
          busy={act.isPending}
          onClose={() => setReceiving(false)}
          onSave={(items) =>
            act.mutate({
              step: "receive",
              body: { items },
              done: t("Boxes recorded. Unopened ones are back in stock."),
            })
          }
        />
      )}
      <Modal
        open={rejecting}
        title={t("Reject this return?")}
        okText={t("Reject")}
        okButtonProps={{ danger: true }}
        confirmLoading={act.isPending}
        onCancel={() => setRejecting(false)}
        onOk={() => rejectForm.submit()}
        destroyOnHidden
      >
        <Form
          form={rejectForm}
          layout="vertical"
          preserve={false}
          onFinish={(v: { reason: string }) =>
            act.mutate({
              step: "reject",
              body: v,
              done: t("Return rejected. A message goes to the customer where we can reach them."),
            })
          }
        >
          <Form.Item
            name="reason"
            label={t("Why (kept in the history)")}
            rules={[{ required: true, message: t("Say why.") }]}
          >
            <Input.TextArea maxLength={255} showCount rows={3} />
          </Form.Item>
        </Form>
      </Modal>
    </>
  );
}

function ReceiveModal({
  ret,
  busy,
  onClose,
  onSave,
}: {
  ret: Return;
  busy: boolean;
  onClose: () => void;
  onSave: (items: { id: number; item_condition: "unopened" | "opened" | "damaged" }[]) => void;
}) {
  const [conditions, setConditions] = useState<Record<number, "unopened" | "opened" | "damaged">>(
    Object.fromEntries(ret.items.map((i) => [i.id, "unopened"])),
  );
  return (
    <Modal
      open
      title={t("What came back?")}
      okText={t("Save")}
      confirmLoading={busy}
      onCancel={onClose}
      onOk={() => onSave(ret.items.map((i) => ({ id: i.id, item_condition: conditions[i.id] })))}
    >
      <Typography.Paragraph type="secondary">
        {t("Unopened, sealed boxes go back on the shelf, into the batch they were shipped from.")}
      </Typography.Paragraph>
      {ret.items.map((i) => (
        <Flex key={i.id} vertical gap={4} style={{ marginBottom: 12 }}>
          <Typography.Text strong id={`cond-${i.id}`}>
            {i.quantity} × {i.product_name} · {i.variant_name}
          </Typography.Text>
          <Radio.Group
            aria-labelledby={`cond-${i.id}`}
            value={conditions[i.id]}
            onChange={(e) => setConditions((c) => ({ ...c, [i.id]: e.target.value }))}
            options={CONDITIONS}
          />
        </Flex>
      ))}
    </Modal>
  );
}

function RefundTable({ refunds, actions }: { refunds: Refund[]; actions?: (r: Refund) => ReactNode }) {
  return (
    <Card
      title={
        <Typography.Title level={2} style={{ fontSize: 15, margin: 0 }}>
          {t("Refunds")}
        </Typography.Title>
      }
    >
      <Table
        rowKey="id"
        size="small"
        pagination={false}
        dataSource={refunds}
        scroll={{ x: 640 }}
        columns={[
          {
            title: t("Order"),
            render: (_, r) =>
              r.order_number ? <Link to={`/orders/${r.order_number}`}>{r.order_number}</Link> : t("Wallet top-up"),
          },
          {
            title: t("For"),
            render: (_, r) =>
              r.return_number ? (
                <Link to={`/returns/${r.return_number}`}>{r.return_number}</Link>
              ) : r.paid_back ? (
                t("Wallet credit paid back")
              ) : (
                r.refund_reason
              ),
          },
          { title: t("Paid by"), render: (_, r) => PAYMENT_METHOD[r.payment_method] ?? r.payment_method },
          {
            title: t("Back to"),
            render: (_, r) =>
              r.refund_to === "wallet" ? (
                <Tag color="purple">{t("Customer's wallet")}</Tag>
              ) : r.bank ? (
                <span>
                  {t("Bank transfer")}: {r.bank.name} · <span className="num">{r.bank.iban}</span>
                </span>
              ) : (
                t("How they paid")
              ),
          },
          { title: t("Amount"), dataIndex: "refund_amount", align: "right", className: "num", render: money },
          {
            title: t("Status"),
            render: (_, r) => {
              const [l, c] = REFUND[r.refund_status] ?? [r.refund_status, "default"];
              return <Tag color={c}>{l}</Tag>;
            },
          },
          { title: t("Reference"), dataIndex: "provider_refund_reference", render: (v) => v || "—" },
          ...(actions ? [{ title: "", render: (_: unknown, r: Refund) => actions(r) }] : []),
        ]}
      />
    </Card>
  );
}

/** Finance's queue: send card refunds, confirm bank transfers for cash-on-delivery ones. */
export function Refunds() {
  const queryClient = useQueryClient();
  const { message } = App.useApp();
  const [confirming, setConfirming] = useState<Refund | null>(null);
  const [form] = Form.useForm<{ provider_refund_reference: string }>();
  const refunds = useQuery({ queryKey: ["refunds"], queryFn: () => unwrap(client.GET("/api/v1/admin/refunds")) });
  const done = (text: string) => {
    void queryClient.invalidateQueries({ queryKey: ["refunds"] });
    void message.success(text);
  };
  const issue = useMutation({
    mutationFn: (id: number) =>
      unwrap(client.POST("/api/v1/admin/refunds/{refund_id}/issue", { params: { path: { refund_id: id } } })),
    onSuccess: (r) =>
      done(r.refund_status === "succeeded" ? t("Refunded to the card.") : t("Marked as awaiting your bank transfer.")),
    onError: (error) => void message.error(error.message),
  });
  const confirm = useMutation({
    mutationFn: ({ id, ref }: { id: number; ref: string }) =>
      unwrap(
        client.POST("/api/v1/admin/refunds/{refund_id}/confirm", {
          params: { path: { refund_id: id } },
          body: { provider_refund_reference: ref },
        }),
      ),
    onSuccess: () => {
      setConfirming(null);
      done(t("Refund recorded as done."));
    },
  });
  if (refunds.error) return <ErrorState error={refunds.error} retry={() => refunds.refetch()} />;
  return (
    <>
      <Typography.Title level={1} style={{ marginTop: 0 }}>
        {t("Refunds")}
      </Typography.Title>
      <Typography.Paragraph type="secondary">
        {t(
          "Money to give back for cancelled orders and returns. Card refunds go back to the card automatically; for cash-on-delivery orders you send a bank transfer and confirm it here.",
        )}
      </Typography.Paragraph>
      {refunds.isPending ? (
        <Loading shape="table" />
      ) : (
        <RefundTable
          refunds={refunds.data ?? []}
          actions={(r) =>
            r.refund_status === "requested" ? (
              <Button
                size="small"
                type="primary"
                loading={issue.isPending && issue.variables === r.id}
                onClick={() => issue.mutate(r.id)}
              >
                {t("Send refund")}
              </Button>
            ) : r.refund_status === "processing" ? (
              <Button size="small" onClick={() => setConfirming(r)}>
                {t("Transfer done")}
              </Button>
            ) : null
          }
        />
      )}
      <Modal
        open={!!confirming}
        title={t("Confirm the {amount} refund", { amount: money(confirming?.refund_amount) })}
        okText={t("Mark refunded")}
        confirmLoading={confirm.isPending}
        onCancel={() => setConfirming(null)}
        onOk={() => form.submit()}
        destroyOnHidden
      >
        {confirm.error && (
          <Alert type="error" showIcon title={confirm.error.message} style={{ marginBottom: 12 }} role="alert" />
        )}
        <Form
          form={form}
          layout="vertical"
          preserve={false}
          onFinish={(v) => confirming && confirm.mutate({ id: confirming.id, ref: v.provider_refund_reference })}
        >
          <Form.Item
            name="provider_refund_reference"
            label={t("Bank transfer reference")}
            rules={[{ required: true, message: t("Enter the transfer reference from your bank.") }]}
          >
            <Input maxLength={100} />
          </Form.Item>
        </Form>
      </Modal>
    </>
  );
}
