import { MailOutlined, PhoneOutlined, WhatsAppOutlined } from "@ant-design/icons";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Alert,
  App,
  Button,
  Checkbox,
  Descriptions,
  Drawer,
  Flex,
  Input,
  Pagination,
  Result,
  Select,
  Table,
  Tabs,
  Typography,
} from "antd";
import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router";

import { client, unwrap, type Schemas } from "../api";
import { MESSAGE_STATUS, money, StatusTag, when } from "../format";
import { t } from "../i18n";
import { Loading } from "../loading";
import { SavedViews } from "../views";

type Row = Schemas["MessageRow"];
type Message = Schemas["Message"];

const whatsapp = (phone: string) => `https://wa.me/${phone.replace(/\D/g, "")}`;

/** Customers › Messages: what shoppers sent from the contact form, oldest new one first, with who's on it. */
export function Messages() {
  const [params, setParams] = useSearchParams();
  const status = params.get("status") ?? "new";
  const page = Number(params.get("page") ?? 1);
  const set = (changes: Record<string, string | undefined>) => {
    const next = new URLSearchParams(window.location.search); // the address as it is now
    for (const [k, v] of Object.entries(changes)) {
      if (v) next.set(k, v);
      else next.delete(k);
    }
    if (!("page" in changes)) next.delete("page");
    setParams(next, { replace: true });
  };
  const query = {
    status: status === "all" ? undefined : (status as never),
    q: params.get("q") || undefined,
    mine: (params.get("mine") || undefined) as never,
    page,
  };
  const list = useQuery({
    queryKey: ["messages", query],
    queryFn: () => unwrap(client.GET("/api/v1/admin/messages", { params: { query } })),
    placeholderData: keepPreviousData,
  });
  const counts = list.data?.counts ?? {};
  const open = Number(params.get("open")) || null;
  return (
    <>
      <Typography.Title level={1} style={{ fontSize: 26, marginTop: 0 }}>
        {t("Messages")}
      </Typography.Title>
      <Typography.Paragraph type="secondary" className="intro">
        {t(
          "What customers send from the contact page, with their account and order when we can match them. Opening one puts your name on it; note what you did, then mark it done.",
        )}
      </Typography.Paragraph>
      <Tabs
        activeKey={status}
        onChange={(key) => set({ status: key === "new" ? undefined : key })}
        items={[
          ...Object.entries(MESSAGE_STATUS).map(([key, { label }]) => ({
            key,
            label: counts[key] ? `${label} (${counts[key]})` : label,
          })),
          { key: "all", label: t("All") },
        ]}
      />
      <search>
        <Flex wrap gap={8} align="center" style={{ marginBottom: 12 }}>
          <Input.Search
            aria-label={t("Search messages")}
            placeholder={t("Name, phone, email, order or words")}
            allowClear
            key={params.get("q") ?? ""}
            defaultValue={params.get("q") ?? ""}
            onSearch={(q) => set({ q: q.trim() || undefined })}
            style={{ width: 320, maxWidth: "100%" }}
          />
          <Checkbox
            checked={params.get("mine") === "1"}
            onChange={(e) => set({ mine: e.target.checked ? "1" : undefined })}
          >
            {t("Only mine")}
          </Checkbox>
          <SavedViews />
        </Flex>
      </search>
      {list.error ? (
        <Result
          status="error"
          title={list.error.message}
          extra={<Button onClick={() => list.refetch()}>{t("Retry")}</Button>}
        />
      ) : (
        <>
          <Table<Row>
            rowKey="id"
            loading={list.isPending}
            dataSource={list.data?.results}
            pagination={false}
            scroll={{ x: 860 }}
            onRow={(m) => ({
              onClick: () => set({ open: String(m.id), page: String(page) }),
              style: { cursor: "pointer" },
            })}
            locale={{
              emptyText:
                status === "new" ? t("No new messages. Everything has been looked at.") : t("No messages here."),
            }}
            columns={[
              {
                title: t("From"),
                render: (_, m) => (
                  <Flex vertical>
                    <Button
                      type="link"
                      style={{ padding: 0, height: "auto", textAlign: "start" }}
                      onClick={(e) => {
                        e.stopPropagation();
                        set({ open: String(m.id), page: String(page) });
                      }}
                    >
                      {m.name || t("(erased)")}
                    </Button>
                    <span style={{ fontSize: 12 }}>{[m.phone_number, m.email].filter(Boolean).join(" · ")}</span>
                  </Flex>
                ),
              },
              { title: t("About"), dataIndex: "topic_label" },
              {
                title: t("Message"),
                render: (_, m) => (
                  <span dir="auto" style={{ whiteSpace: "normal" }}>
                    {m.excerpt}
                  </span>
                ),
              },
              { title: t("Order"), dataIndex: "order_number", render: (v: string) => v || "—" },
              {
                title: t("Status"),
                render: (_, m) => (
                  <Flex vertical gap={2} align="start">
                    <StatusTag status={m.message_status} of={MESSAGE_STATUS} />
                    {m.assigned_to && <span style={{ fontSize: 12 }}>{m.assigned_to}</span>}
                  </Flex>
                ),
              },
              { title: t("Received"), dataIndex: "created_at", render: when },
            ]}
          />
          <Pagination
            style={{ marginTop: 12 }}
            current={page}
            pageSize={25}
            total={list.data?.count ?? 0}
            hideOnSinglePage
            showSizeChanger={false}
            onChange={(p) => set({ page: String(p) })}
          />
        </>
      )}
      {open && <MessageDrawer id={open} onClose={() => set({ open: undefined, page: String(page) })} />}
    </>
  );
}

/** One message: who, what, their account and orders, and staff's notes; take it, note it, close it. */
function MessageDrawer({ id, onClose }: { id: number; onClose: () => void }) {
  const queryClient = useQueryClient();
  const { message: toast } = App.useApp();
  const [note, setNote] = useState("");
  const msg = useQuery({
    queryKey: ["message", id],
    queryFn: () => unwrap(client.GET("/api/v1/admin/messages/{message_id}", { params: { path: { message_id: id } } })),
  });
  const done = (data: Message) => {
    queryClient.setQueryData(["message", id], data);
    void queryClient.invalidateQueries({ queryKey: ["messages"] });
    void queryClient.invalidateQueries({ queryKey: ["badges"] });
  };
  const loaded = msg.isSuccess;
  useEffect(() => {
    if (!loaded) return; // opening it marked it open and took it: the list and the badge change
    void queryClient.invalidateQueries({ queryKey: ["messages"] });
    void queryClient.invalidateQueries({ queryKey: ["badges"] });
  }, [loaded, queryClient]);
  const update = useMutation({
    mutationFn: (body: Schemas["PatchedMessageUpdateRequest"]) =>
      unwrap(client.PATCH("/api/v1/admin/messages/{message_id}", { params: { path: { message_id: id } }, body })),
    onSuccess: (data) => {
      done(data);
      void toast.success(data.message_status === "done" ? t("Marked done.") : t("Saved."));
    },
    onError: (e) => void toast.error(e.message),
  });
  const addNote = useMutation({
    mutationFn: () =>
      unwrap(
        client.POST("/api/v1/admin/messages/{message_id}/notes", {
          params: { path: { message_id: id } },
          body: { body: note.trim() },
        }),
      ),
    onSuccess: (data) => {
      setNote("");
      done(data);
    },
  });
  const m = msg.data;
  return (
    <Drawer open onClose={onClose} size="large" title={m ? m.name || t("(erased)") : t("Message")} destroyOnHidden>
      {msg.error ? (
        <Result status="error" title={msg.error.message} />
      ) : !m ? (
        <Loading shape="detail" />
      ) : (
        <Flex vertical gap={16}>
          <Flex wrap gap={8}>
            {m.phone_number && (
              <>
                <Button href={`tel:${m.phone_number}`} icon={<PhoneOutlined aria-hidden />}>
                  {t("Call")}
                </Button>
                <Button
                  href={whatsapp(m.phone_number)}
                  target="_blank"
                  rel="noreferrer"
                  icon={<WhatsAppOutlined aria-hidden />}
                >
                  {t("WhatsApp")}
                </Button>
              </>
            )}
            {m.email && !m.email.endsWith("@primzee.invalid") && (
              <Button href={`mailto:${m.email}`} icon={<MailOutlined aria-hidden />}>
                {t("Email")}
              </Button>
            )}
          </Flex>
          <div>
            <Typography.Text type="secondary">
              {m.topic_label} · {when(m.created_at)}
            </Typography.Text>
            <Typography.Paragraph dir="auto" style={{ whiteSpace: "pre-wrap", marginTop: 6 }}>
              {m.message || t("(erased)")}
            </Typography.Paragraph>
          </div>
          <Flex wrap gap={12} align="center">
            <Select
              aria-label={t("Status")}
              value={m.message_status}
              onChange={(message_status: string) => update.mutate({ message_status: message_status as never })}
              options={Object.entries(MESSAGE_STATUS).map(([value, { label }]) => ({ value, label }))}
              style={{ width: 180 }}
            />
            <Select
              aria-label={t("Who's answering")}
              placeholder={t("Nobody yet")}
              allowClear
              value={m.assigned_to_id ?? undefined}
              onChange={(assigned_to_id?: number) => update.mutate({ assigned_to_id: assigned_to_id ?? null })}
              options={m.assignees.map((a) => ({ value: a.id, label: a.name }))}
              style={{ width: 240, maxWidth: "100%" }}
            />
          </Flex>
          <Descriptions
            size="small"
            column={1}
            items={[
              {
                label: t("Customer"),
                children: m.user_id ? (
                  <Link to={`/customers/${m.user_id}`}>{m.customer_name || t("Their account")}</Link>
                ) : (
                  t("No account with this email or phone")
                ),
              },
              {
                label: t("Order"),
                children: m.order ? (
                  <Flex gap={8} wrap align="center">
                    <Link to={`/orders/${m.order.order_number}`}>{m.order.order_number}</Link>
                    <StatusTag status={m.order.order_status} />
                    <span className="num">{money(m.order.total_amount)}</span>
                  </Flex>
                ) : m.order_number ? (
                  t("{n} (no order with this number)", { n: m.order_number })
                ) : (
                  "—"
                ),
              },
            ]}
          />
          {m.customer_orders.length > 0 && (
            <div>
              <Typography.Title level={3} style={{ fontSize: 14, margin: "0 0 6px" }}>
                {t("Their latest orders")}
              </Typography.Title>
              <ul className="plain-list">
                {m.customer_orders.map((o) => (
                  <li key={o.order_number}>
                    <Flex justify="space-between" gap={8} wrap>
                      <Link to={`/orders/${o.order_number}`}>{o.order_number}</Link>
                      <StatusTag status={o.order_status} />
                      <span className="num">{money(o.total_amount)}</span>
                      <span>{when(o.placed_at)}</span>
                    </Flex>
                  </li>
                ))}
              </ul>
            </div>
          )}
          <div>
            <Typography.Title level={3} style={{ fontSize: 14, margin: "0 0 6px" }}>
              {t("Notes (only staff see these)")}
            </Typography.Title>
            {m.notes.length > 0 && (
              <ul className="plain-list" style={{ marginBottom: 12 }}>
                {m.notes.map((n) => (
                  <li key={n.id}>
                    <Typography.Paragraph dir="auto" style={{ whiteSpace: "pre-wrap", margin: 0 }}>
                      {n.body}
                    </Typography.Paragraph>
                    <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                      {[n.author, when(n.created_at)].filter(Boolean).join(" · ")}
                    </Typography.Text>
                  </li>
                ))}
              </ul>
            )}
            {addNote.error && <Alert type="error" showIcon title={addNote.error.message} style={{ marginBottom: 8 }} />}
            <Input.TextArea
              aria-label={t("Add a note")}
              placeholder={t("What you did: called back, sent the tracking link…")}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              maxLength={2000}
              rows={3}
            />
            <Flex gap={8} style={{ marginTop: 8 }} wrap>
              <Button onClick={() => addNote.mutate()} disabled={!note.trim()} loading={addNote.isPending}>
                {t("Add note")}
              </Button>
              {m.message_status !== "done" && (
                <Button
                  type="primary"
                  onClick={() => update.mutate({ message_status: "done" })}
                  loading={update.isPending}
                >
                  {t("Mark done")}
                </Button>
              )}
            </Flex>
          </div>
        </Flex>
      )}
    </Drawer>
  );
}
