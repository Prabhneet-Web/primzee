import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Button, Checkbox, Flex, Pagination, Result, Segmented, Table, Typography } from "antd";
import { Link, useSearchParams } from "react-router";

import { client, unwrap, type Schemas } from "../api";
import { DueTag, useTick } from "../notes";
import { t } from "../i18n";

type Note = Schemas["RecordNote"];

const KIND: Record<string, string> = {
  order: t("Order"),
  customer: t("Customer"),
  purchase_order: t("Purchase order"),
};
const href = (n: Note) =>
  ({ order: `/orders/${n.record_key}`, customer: `/customers/${n.record_key}` })[n.record_type] ??
  `/purchase-orders/${n.record_key}`;

/** Follow-ups: what someone said they'd do by a date, on an order, customer or purchase order, soonest first. */
export function FollowUps() {
  const [params, setParams] = useSearchParams();
  const who = params.get("who") ?? "mine";
  const state = params.get("state") ?? "open";
  const page = Number(params.get("page") ?? 1);
  const set = (changes: Record<string, string | undefined>) => {
    const next = new URLSearchParams(window.location.search);
    for (const [k, v] of Object.entries(changes)) {
      if (v) next.set(k, v);
      else next.delete(k);
    }
    if (!("page" in changes)) next.delete("page");
    setParams(next, { replace: true });
  };
  const query = { who: who as "mine" | "all", state: state as "open" | "due" | "done", page };
  const list = useQuery({
    queryKey: ["follow-ups", query],
    queryFn: () => unwrap(client.GET("/api/v1/admin/follow-ups", { params: { query } })),
    placeholderData: keepPreviousData,
  });
  const tick = useTick();
  return (
    <>
      <Typography.Title level={1} style={{ fontSize: 26, marginTop: 0 }}>
        {t("Follow-ups")}
      </Typography.Title>
      <Typography.Paragraph type="secondary" className="intro">
        {t(
          "Things to do by a date, noted on an order, a customer or a purchase order. Add them in a record's Notes; tick them off here or there.",
        )}
      </Typography.Paragraph>
      <Flex wrap gap={8} style={{ marginBottom: 12 }}>
        <Segmented
          aria-label={t("Whose")}
          value={who}
          onChange={(v) => set({ who: v === "mine" ? undefined : String(v) })}
          options={[
            { value: "mine", label: t("Mine") },
            { value: "all", label: t("Everyone's") },
          ]}
        />
        <Segmented
          aria-label={t("Show")}
          value={state}
          onChange={(v) => set({ state: v === "open" ? undefined : String(v) })}
          options={[
            { value: "open", label: t("To do") },
            { value: "due", label: t("Due now") },
            { value: "done", label: t("Done") },
          ]}
        />
      </Flex>
      {list.error ? (
        <Result
          status="error"
          title={list.error.message}
          extra={<Button onClick={() => list.refetch()}>{t("Retry")}</Button>}
        />
      ) : (
        <>
          <Table<Note>
            rowKey="id"
            loading={list.isPending}
            dataSource={list.data?.results}
            pagination={false}
            scroll={{ x: 720 }}
            locale={{
              emptyText:
                state === "done"
                  ? t("Nothing ticked off yet.")
                  : t("Nothing to follow up. Add one in a record's Notes."),
            }}
            columns={[
              { title: t("When"), render: (_, n) => <DueTag note={n} /> },
              {
                title: t("Record"),
                render: (_, n) => (
                  <Flex vertical>
                    <Link to={href(n)}>{n.record_label}</Link>
                    <span style={{ fontSize: 12 }}>{KIND[n.record_type]}</span>
                  </Flex>
                ),
              },
              {
                title: t("What"),
                render: (_, n) => (
                  <span dir="auto" style={{ whiteSpace: "pre-wrap" }}>
                    {n.body}
                  </span>
                ),
              },
              { title: t("Who"), render: (_, n) => n.assigned_to ?? n.author ?? "—" },
              {
                title: t("Done"),
                render: (_, n) => (
                  <Checkbox
                    aria-label={t("Done: {what}", { what: n.body.slice(0, 40) })}
                    checked={!!n.done_at}
                    onChange={(e) => tick.mutate({ id: n.id, done: e.target.checked })}
                  />
                ),
              },
            ]}
          />
          <Pagination
            style={{ marginTop: 12, textAlign: "end" }}
            current={page}
            pageSize={25}
            total={list.data?.count ?? 0}
            hideOnSinglePage
            showSizeChanger={false}
            onChange={(p) => set({ page: String(p) })}
          />
        </>
      )}
    </>
  );
}
