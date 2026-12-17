import { PlusOutlined, SendOutlined, StopOutlined } from "@ant-design/icons";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  App,
  Button,
  Card,
  Descriptions,
  Drawer,
  Flex,
  Form,
  Input,
  InputNumber,
  Pagination,
  Select,
  Statistic,
  Table,
  Tag,
  Typography,
} from "antd";
import { useState } from "react";
import { Link, useSearchParams } from "react-router";

import { client, unwrap, type Schemas } from "../api";
import { useCan } from "../auth";
import { money, when } from "../format";
import { RowDrawer } from "./Settings";
import { t } from "../i18n";
import { ErrorState } from "../states";

const GIFT_CARD_ENTRY: Record<string, string> = {
  issued: t("Bought"),
  redeemed: t("Spent on an order"),
  refunded: t("Given back"),
  voided: t("Cancelled"),
  to_wallet: t("Moved to the customer's wallet"),
};

type Tier = Schemas["AdminRewardTier"];
type Card_ = Schemas["GiftCardRow"];

/** Rewards levels: reached by 12-month spend on delivered orders, they multiply the points earned. */
export function RewardTiers() {
  const tiers = useQuery({
    queryKey: ["reward-tiers"],
    queryFn: () => unwrap(client.GET("/api/v1/admin/reward-tiers")),
  });
  const [editing, setEditing] = useState<Tier | "new" | null>(null);
  return (
    <>
      <Flex justify="space-between" align="center" wrap gap={12} style={{ marginBottom: 12 }}>
        <Typography.Title level={1} style={{ margin: 0 }}>
          {t("Rewards")}
        </Typography.Title>
        <Button type="primary" icon={<PlusOutlined aria-hidden />} onClick={() => setEditing("new")}>
          {t("Add level")}
        </Button>
      </Flex>
      <Typography.Paragraph type="secondary" style={{ maxWidth: 720 }}>
        {t(
          "Customers earn points on delivered orders and spend them at checkout. Levels give bigger spenders more points.",
        )}{" "}
        {t("Points per QAR, what a point is worth and gift card amounts are in")}{" "}
        <Link to="/settings">{t("Settings › Rewards")}</Link>.{" "}
        {t("What a referred friend gets is the promotion marked “Referral offer” in")}{" "}
        <Link to="/marketing/promotions">{t("Promotions")}</Link>.
      </Typography.Paragraph>
      {tiers.error ? (
        <ErrorState error={tiers.error} retry={() => tiers.refetch()} />
      ) : (
        <Table<Tier>
          rowKey="id"
          loading={tiers.isPending}
          dataSource={tiers.data}
          pagination={false}
          locale={{ emptyText: t("No levels: everyone earns the same points.") }}
          onRow={(t) => ({ onClick: () => setEditing(t) })}
          columns={[
            {
              title: t("Level"),
              render: (_, tier) => (
                <Button type="link" style={{ padding: 0, height: "auto" }} onClick={() => setEditing(tier)}>
                  {tier.tier_name}
                </Button>
              ),
            },
            {
              title: t("From (12-month spend)"),
              align: "right",
              className: "num",
              render: (_, tier) => (Number(tier.min_spend_12m) ? money(tier.min_spend_12m) : t("Everyone")),
            },
            { title: t("Points"), className: "num", render: (_, tier) => `× ${Number(tier.earn_multiplier)}` },
            {
              title: t("Benefits"),
              render: (_, tier) => (tier.benefits || "").split("\n").filter(Boolean).join(" · ") || "—",
            },
          ]}
        />
      )}
      {editing && (
        <RowDrawer<Tier>
          title={editing === "new" ? t("New level") : editing.tier_name}
          row={editing === "new" ? null : editing}
          initial={{ min_spend_12m: "0", earn_multiplier: "1" }}
          queryKey="reward-tiers"
          save={(body, id) =>
            id
              ? unwrap(client.PUT("/api/v1/admin/reward-tiers/{row_id}", { params: { path: { row_id: id } }, body }))
              : unwrap(client.POST("/api/v1/admin/reward-tiers", { body }))
          }
          remove={(id) =>
            unwrap(client.DELETE("/api/v1/admin/reward-tiers/{row_id}", { params: { path: { row_id: id } } }))
          }
          onClose={() => setEditing(null)}
        >
          <Form.Item
            name="tier_name"
            label={t("Name (English)")}
            rules={[{ required: true, message: t("Name the level, e.g. Gold.") }]}
          >
            <Input maxLength={60} />
          </Form.Item>
          <Form.Item name="tier_name_ar" label={t("Name (Arabic)")}>
            <Input maxLength={60} dir="rtl" lang="ar" />
          </Form.Item>
          <Form.Item
            name="min_spend_12m"
            label={t("Reached at (spend in the last 12 months)")}
            extra={t("On delivered orders, after discounts. 0 for the starting level.")}
            rules={[{ required: true }]}
          >
            <InputNumber min={0} max={1_000_000} precision={0} suffix="QAR" stringMode />
          </Form.Item>
          <Form.Item
            name="earn_multiplier"
            label={t("Points boost")}
            extra={t("1 = normal points, 1.5 = half as many again, 2 = double.")}
          >
            <InputNumber min={1} max={10} step={0.25} precision={2} stringMode />
          </Form.Item>
          <Form.Item
            name="benefits"
            label={t("Benefits (English)")}
            extra={t("One per line. Customers see them in their account.")}
          >
            <Input.TextArea autoSize={{ minRows: 3 }} />
          </Form.Item>
          <Form.Item name="benefits_ar" label={t("Benefits (Arabic)")}>
            <Input.TextArea autoSize={{ minRows: 3 }} dir="rtl" lang="ar" />
          </Form.Item>
        </RowDrawer>
      )}
    </>
  );
}

const CARD_STATUS: Record<string, [string, string]> = {
  pending_payment: [t("Awaiting payment"), "default"],
  active: [t("Active"), "success"],
  void: [t("Cancelled"), "error"],
  used_up: [t("Used up"), "default"], // active with nothing left
};

/** Gift cards sold: what's left on each, who it's for, when it was emailed; resend or cancel one. */
export function GiftCards() {
  const [params, setParams] = useSearchParams();
  const page = Number(params.get("page") ?? 1);
  const query = { q: params.get("q") || undefined, status: (params.get("status") || undefined) as never, page };
  const cards = useQuery({
    queryKey: ["gift-cards", query],
    queryFn: () => unwrap(client.GET("/api/v1/admin/gift-cards", { params: { query } })),
    placeholderData: keepPreviousData,
  });
  const [open, setOpen] = useState<number | null>(null);
  const update = (next: Record<string, string | undefined>) => {
    const p = new URLSearchParams(window.location.search);
    for (const [k, v] of Object.entries(next)) {
      if (v) p.set(k, v);
      else p.delete(k);
    }
    p.delete("page");
    setParams(p);
  };
  return (
    <>
      <Flex justify="space-between" align="center" wrap gap={12} style={{ marginBottom: 12 }}>
        <Typography.Title level={1} style={{ margin: 0 }}>
          {t("Gift cards")}
        </Typography.Title>
        {cards.data && <Statistic title={t("Unspent on active cards")} value={money(cards.data.outstanding)} />}
      </Flex>
      <Typography.Paragraph type="secondary" className="intro">
        {t("Gift cards customers bought: who they're for, what's left on them, and the email with the code.")}
      </Typography.Paragraph>
      <search>
        <Flex wrap gap={8} style={{ marginBottom: 12 }}>
          <Input.Search
            aria-label={t("Search gift cards")}
            placeholder={t("Code or email")}
            allowClear
            key={params.get("q") ?? ""}
            defaultValue={params.get("q") ?? ""}
            onSearch={(q) => update({ q: q.trim() || undefined })}
            style={{ width: 300, maxWidth: "100%" }}
          />
          <Select
            aria-label={t("Status")}
            placeholder={t("Any status")}
            allowClear
            value={params.get("status") || undefined}
            onChange={(status?: string) => update({ status })}
            options={Object.entries(CARD_STATUS).map(([value, [label]]) => ({ value, label }))}
            style={{ width: 200 }}
          />
        </Flex>
      </search>
      {cards.error ? (
        <ErrorState error={cards.error} retry={() => cards.refetch()} />
      ) : (
        <>
          <Table<Card_>
            rowKey="id"
            loading={cards.isPending}
            dataSource={cards.data?.results}
            pagination={false}
            scroll={{ x: 900 }}
            locale={{ emptyText: t("No gift cards sold yet.") }}
            onRow={(c) => ({ onClick: () => setOpen(c.id) })}
            columns={[
              {
                title: t("Card"),
                render: (_, c) => (
                  <Button type="link" style={{ padding: 0, height: "auto" }} onClick={() => setOpen(c.id)}>
                    <span className="num">…{c.code.slice(-4)}</span>
                  </Button>
                ),
              },
              { title: t("For"), render: (_, c) => [c.recipient_name, c.recipient_email].filter(Boolean).join(" · ") },
              { title: t("From"), render: (_, c) => c.purchaser_name },
              { title: t("Value"), align: "right", className: "num", render: (_, c) => money(c.initial_amount) },
              { title: t("Left"), align: "right", className: "num", render: (_, c) => money(c.balance_amount) },
              {
                title: t("Status"),
                render: (_, c) => {
                  const status =
                    c.card_status === "active" && Number(c.balance_amount) === 0 ? "used_up" : c.card_status;
                  const [label, color] = CARD_STATUS[status ?? ""] ?? [c.card_status, "default"];
                  return <Tag color={color}>{label}</Tag>;
                },
              },
              {
                title: t("Emailed"),
                render: (_, c) => (c.sent_at ? when(c.sent_at) : t("On {date}", { date: c.send_on })),
              },
            ]}
          />
          <Pagination
            style={{ marginTop: 12 }}
            current={page}
            pageSize={25}
            total={cards.data?.count ?? 0}
            hideOnSinglePage
            showSizeChanger={false}
            onChange={(p) => {
              const next = new URLSearchParams(window.location.search);
              next.set("page", String(p));
              setParams(next);
            }}
          />
        </>
      )}
      {open !== null && <GiftCardDrawer id={open} onClose={() => setOpen(null)} />}
    </>
  );
}

function GiftCardDrawer({ id, onClose }: { id: number; onClose: () => void }) {
  const can = useCan();
  const { message, modal } = App.useApp();
  const queryClient = useQueryClient();
  const card = useQuery({
    queryKey: ["gift-card", id],
    queryFn: () => unwrap(client.GET("/api/v1/admin/gift-cards/{card_id}", { params: { path: { card_id: id } } })),
  });
  const act = useMutation({
    mutationFn: (action: "resend" | "void") =>
      action === "resend"
        ? unwrap(client.POST("/api/v1/admin/gift-cards/{card_id}/resend", { params: { path: { card_id: id } } }))
        : unwrap(client.POST("/api/v1/admin/gift-cards/{card_id}/void", { params: { path: { card_id: id } } })),
    onSuccess: (c, action) => {
      queryClient.setQueryData(["gift-card", id], c);
      void queryClient.invalidateQueries({ queryKey: ["gift-cards"] });
      void message.success(
        action === "resend"
          ? t("Emailed again to {recipient_email}.", { recipient_email: c.recipient_email })
          : t("Cancelled. It can't be spent any more."),
      );
    },
    onError: (e) => void message.error(e.message),
  });
  const c = card.data;
  return (
    <Drawer
      open
      size="large"
      title={c ? t("Gift card …{value}", { value: c.code.slice(-4) }) : t("Gift card")}
      onClose={onClose}
    >
      {card.error ? (
        <ErrorState error={card.error} />
      ) : !c ? null : (
        <Flex vertical gap={16}>
          <Descriptions
            size="small"
            column={1}
            items={[
              { label: t("Code"), children: <span className="num">{c.code}</span> },
              { label: t("Value"), children: money(c.initial_amount) },
              { label: t("Left"), children: money(c.balance_amount) },
              { label: t("For"), children: [c.recipient_name, c.recipient_email].filter(Boolean).join(" · ") },
              { label: t("From"), children: [c.purchaser_name, c.purchaser_email].filter(Boolean).join(" · ") },
              { label: t("Message"), children: c.gift_message || "—" },
              {
                label: t("Emailed"),
                children: !c.recipient_email
                  ? t("Not emailed: the buyer has the code in their account and passes it on")
                  : c.sent_at
                    ? when(c.sent_at)
                    : t("Scheduled for {send_on}", { send_on: c.send_on }),
              },
              { label: t("Valid until"), children: c.expires_on ?? t("Set when paid") },
              { label: t("Bought"), children: when(c.created_at) },
            ]}
          />
          <Card size="small" title={t("Activity")}>
            <Table
              rowKey={(_, i) => String(i)}
              size="small"
              pagination={false}
              dataSource={c.transactions}
              locale={{ emptyText: t("Nothing yet.") }}
              columns={[
                { title: t("When"), render: (_, e) => when(e.created_at) },
                { title: t("What"), dataIndex: "entry_type", render: (v: string) => GIFT_CARD_ENTRY[v] ?? v },
                {
                  title: t("Order"),
                  render: (_, e) =>
                    e.order_number ? <Link to={`/orders/${e.order_number}`}>{e.order_number}</Link> : "—",
                },
                { title: t("Amount"), align: "right", className: "num", render: (_, e) => money(e.amount) },
              ]}
            />
          </Card>
          <Flex gap={8} wrap>
            {c.card_status === "active" && c.recipient_email && can("marketing.update") && (
              <Button icon={<SendOutlined aria-hidden />} loading={act.isPending} onClick={() => act.mutate("resend")}>
                {t("Email again")}
              </Button>
            )}
            {c.card_status !== "void" && can("orders.refund") && (
              <Button
                danger
                icon={<StopOutlined aria-hidden />}
                loading={act.isPending}
                onClick={() =>
                  modal.confirm({
                    title: t("Cancel this gift card?"),
                    content: t(
                      "{amount} left on it can no longer be spent. Refund the buyer's payment in the payment provider's dashboard if needed. This can't be undone.",
                      { amount: money(c.balance_amount) },
                    ),
                    okText: t("Cancel card"),
                    okButtonProps: { danger: true },
                    cancelText: t("Keep it"),
                    onOk: () => act.mutateAsync("void"),
                  })
                }
              >
                {t("Cancel card")}
              </Button>
            )}
          </Flex>
        </Flex>
      )}
    </Drawer>
  );
}
