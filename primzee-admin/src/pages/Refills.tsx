import { CheckOutlined, WhatsAppOutlined } from "@ant-design/icons";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { App, Button, Flex, Segmented, Table, Tag, Typography } from "antd";
import { useState } from "react";
import { Link } from "react-router";

import { client, unwrap, type Schemas } from "../api";
import { day } from "../format";
import { t } from "../i18n";
import { ErrorState } from "../states";

type Row = Schemas["RefillRow"];

function RunsOut({ days }: { days: number }) {
  if (days < 0)
    return <Tag color="error">{days === -1 ? t("Ran out yesterday") : t("Ran out {n} days ago", { n: -days })}</Tag>;
  if (days === 0) return <Tag color="warning">{t("Runs out today")}</Tag>;
  return <Tag>{days === 1 ? t("Runs out tomorrow") : t("Runs out in {n} days", { n: days })}</Tag>;
}

/**
 * Customers > Refills due: whose lenses run out about now, from their last delivered order. Message them on WhatsApp
 * in one tap (the words are in Settings > Orders and stock), then mark them contacted.
 */
export function Refills() {
  const queryClient = useQueryClient();
  const { message } = App.useApp();
  const [days, setDays] = useState(7);
  const list = useQuery({
    queryKey: ["refills", days],
    queryFn: () => unwrap(client.GET("/api/v1/admin/refills", { params: { query: { days } } })),
    placeholderData: keepPreviousData,
  });
  const contacted = useMutation({
    mutationFn: (order: string) =>
      unwrap(
        client.POST("/api/v1/admin/refills/{order_number}/contacted", { params: { path: { order_number: order } } }),
      ),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["refills"] });
      void message.success(t("Marked contacted. They're off the list until their next order."));
    },
    onError: (e) => void message.error(e.message),
  });
  return (
    <>
      <Typography.Title level={1} style={{ marginTop: 0 }}>
        {t("Refills due")}
      </Typography.Title>
      <Typography.Paragraph type="secondary" className="intro">
        {t(
          "Customers whose lenses should be running out about now, from their last delivery (worn every day, both eyes). Message them on WhatsApp, then mark them contacted.",
        )}
      </Typography.Paragraph>
      <Segmented
        aria-label={t("Running out within this many days either side of today")}
        value={days}
        onChange={(v) => setDays(Number(v))}
        options={[7, 14, 30].map((n) => ({ value: n, label: t("{n} days", { n }) }))}
        style={{ marginBottom: 12 }}
      />
      {list.error ? (
        <ErrorState error={list.error} retry={() => list.refetch()} />
      ) : (
        <Table<Row>
          rowKey="order_number"
          loading={list.isPending}
          dataSource={list.data?.rows}
          pagination={{ pageSize: 50, hideOnSinglePage: true }}
          scroll={{ x: 820 }}
          locale={{ emptyText: t("Nobody runs out in this time.") }}
          columns={[
            {
              title: t("Customer"),
              render: (_, r) => (
                <Flex vertical>
                  {r.user_id ? <Link to={`/customers/${r.user_id}`}>{r.customer}</Link> : <span>{r.customer}</span>}
                  <span className="num" style={{ fontSize: 12 }}>
                    {r.phone_number}
                  </span>
                </Flex>
              ),
            },
            {
              title: t("Last bought"),
              render: (_, r) => (
                <Flex vertical>
                  <span>{r.items}</span>
                  <Link to={`/orders/${r.order_number}`} style={{ fontSize: 12 }}>
                    {r.order_number} · {t("delivered {date}", { date: day(r.delivered_on) })}
                  </Link>
                </Flex>
              ),
            },
            { title: t("Lenses"), render: (_, r) => <RunsOut days={r.days_left} /> },
            {
              // PDPPL: if a refill message counts as marketing, message only those who agreed.
              title: t("WhatsApp offers"),
              render: (_, r) =>
                r.whatsapp_offers ? <Tag color="green">{t("Agreed")}</Tag> : <Tag>{t("Not asked for")}</Tag>,
            },
            {
              title: "",
              render: (_, r) => (
                <Flex gap={8} wrap justify="end">
                  <Button
                    href={r.whatsapp_url}
                    target="_blank"
                    rel="noreferrer"
                    icon={<WhatsAppOutlined aria-hidden />}
                    aria-label={t("WhatsApp {name}", { name: r.customer })}
                  >
                    {t("WhatsApp")}
                  </Button>
                  <Button
                    icon={<CheckOutlined aria-hidden />}
                    loading={contacted.isPending && contacted.variables === r.order_number}
                    onClick={() => contacted.mutate(r.order_number)}
                  >
                    {t("Contacted")}
                  </Button>
                </Flex>
              ),
            },
          ]}
        />
      )}
    </>
  );
}
