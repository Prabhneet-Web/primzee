import {
  CheckCircleFilled,
  CloseCircleFilled,
  ExclamationCircleFilled,
  InfoCircleFilled,
  LockOutlined,
  UnlockOutlined,
} from "@ant-design/icons";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Alert,
  App,
  Button,
  Card,
  Empty,
  Flex,
  Form,
  Input,
  Modal,
  Popconfirm,
  Select,
  Table,
  Tag,
  Typography,
} from "antd";
import dayjs from "dayjs";
import { useState, type ReactNode } from "react";

import { client, unwrap, type Schemas } from "../../api";
import { useCan } from "../../auth";
import { day, money, when } from "../../format";
import { t } from "../../i18n";
import { Failed } from "../Accounts";

const month = (d: string) => dayjs(d).format("MMMM YYYY");

const LEVEL: Record<string, { icon: ReactNode; color: string; label: string }> = {
  ok: { icon: <CheckCircleFilled aria-hidden />, color: "#1F7A4D", label: t("Done") },
  info: { icon: <InfoCircleFilled aria-hidden />, color: "#3B5B8C", label: t("Note") },
  warn: { icon: <ExclamationCircleFilled aria-hidden />, color: "#9A6700", label: t("Check") },
  error: { icon: <CloseCircleFilled aria-hidden />, color: "#B3261E", label: t("Must fix") },
};

/** Month end: check a month, close it so nothing in it can change, and (the owner) reopen it with a reason. */
export function MonthEnd({ go }: { go: (tab: string) => void }) {
  const can = useCan();
  const [through, setThrough] = useState<string | undefined>();
  const [reopening, setReopening] = useState(false);
  const queryClient = useQueryClient();
  const { message } = App.useApp();
  const q = useQuery({
    queryKey: ["month-end", through],
    queryFn: () =>
      unwrap(client.GET("/api/v1/admin/accounts/month-end", { params: { query: through ? { through } : {} } })),
  });
  const close = useMutation({
    mutationFn: (date: string) => unwrap(client.POST("/api/v1/admin/accounts/close", { body: { through: date } })),
    onSuccess: (_r, date) => {
      setThrough(undefined);
      for (const key of ["month-end", "accounts-overview", "accounts-lock"])
        void queryClient.invalidateQueries({ queryKey: [key] });
      void message.success(t("{month} is closed. Nothing dated in it can change now.", { month: month(date) }));
    },
    onError: (e) => void message.error(e.message),
  });
  if (q.error) return <Failed error={q.error} retry={() => q.refetch()} />;
  const m = q.data;
  if (!m) return <Card loading />;
  const next = m.through;
  const fix: Record<string, string> = {
    sales_without_cost: "stock",
    bank_statement: "bank",
    cod_with_couriers: "cash",
    gateway_balance: "cash",
  };
  return (
    <Flex vertical gap={16}>
      <Card size="small">
        <Flex justify="space-between" align="center" wrap gap={12}>
          <Flex gap={12} align="center">
            {m.locked_through ? (
              <LockOutlined style={{ fontSize: 24, color: "#5A2D4E" }} aria-hidden />
            ) : (
              <UnlockOutlined style={{ fontSize: 24, color: "#8C8C8C" }} aria-hidden />
            )}
            <div>
              <Typography.Text strong style={{ fontSize: 16 }}>
                {m.locked_through
                  ? t("Books closed through {date}", { date: day(m.locked_through) })
                  : t("No month is closed yet")}
              </Typography.Text>
              <div>
                <Typography.Text type="secondary">
                  {t("Nothing dated on or before the closing date can be added, changed or deleted.")}
                </Typography.Text>
              </div>
            </div>
          </Flex>
          {m.locked_through && can("accounts.reopen") && (
            <Button icon={<UnlockOutlined aria-hidden />} onClick={() => setReopening(true)}>
              {t("Reopen…")}
            </Button>
          )}
        </Flex>
      </Card>

      <Card
        size="small"
        title={next ? t("Close {month}", { month: month(next) }) : t("Close a month")}
        extra={
          m.closable.length > 1 && (
            <Select
              aria-label={t("Month to close")}
              value={next ?? undefined}
              onChange={setThrough}
              style={{ minWidth: 200 }}
              options={m.closable.map((d) => ({
                value: d,
                label: t("Through {month}", { month: month(d) }),
              }))}
            />
          )
        }
      >
        {!next ? (
          <Empty
            description={t("Nothing to close yet: {month} ends on {date}.", {
              month: dayjs().format("MMMM"),
              date: day(dayjs().endOf("month").format("YYYY-MM-DD")),
            })}
          />
        ) : (
          <Flex vertical gap={12}>
            <Typography.Paragraph type="secondary" style={{ margin: 0 }}>
              {t("Go through the list. Anything marked Must fix stops the close; the rest is for you to judge.")}
            </Typography.Paragraph>
            <ul style={{ listStyle: "none", margin: 0, padding: 0 }}>
              {m.checks.map((c) => (
                <li key={c.code} style={{ padding: "10px 0", borderTop: "1px solid #EFECEC" }}>
                  <Flex gap={12} align="start" justify="space-between" wrap>
                    <Flex gap={10} align="start" style={{ flex: 1, minWidth: 240 }}>
                      <span style={{ color: LEVEL[c.level].color, fontSize: 18, lineHeight: "22px" }}>
                        {LEVEL[c.level].icon}
                      </span>
                      <div>
                        <span className="sr-only">{LEVEL[c.level].label}: </span>
                        <Typography.Text strong>{c.title}</Typography.Text>
                        {c.amount !== null && <span className="num"> · {money(c.amount)}</span>}
                        {c.detail && (
                          <div>
                            <Typography.Text type="secondary" style={{ fontSize: 13 }}>
                              {c.detail}
                            </Typography.Text>
                          </div>
                        )}
                      </div>
                    </Flex>
                    {c.level !== "ok" && fix[c.code] && (
                      <Button size="small" onClick={() => go(fix[c.code])}>
                        {t("Look")}
                      </Button>
                    )}
                  </Flex>
                </li>
              ))}
            </ul>
            {m.blocked && (
              <Alert type="error" showIcon title={t("Fix the items marked Must fix before closing.")} role="alert" />
            )}
            {can("accounts.manage") && (
              <Popconfirm
                title={t("Close {month}?", { month: month(next) })}
                description={t(
                  "Nothing dated on or before {date} can be added, changed or deleted afterwards. Only the owner can reopen it.",
                  { date: day(next) },
                )}
                okText={t("Close the month")}
                onConfirm={() => close.mutate(next)}
              >
                <Button
                  type="primary"
                  icon={<LockOutlined aria-hidden />}
                  disabled={m.blocked}
                  loading={close.isPending}
                  style={{ alignSelf: "flex-start" }}
                >
                  {t("Close {month}", { month: month(next) })}
                </Button>
              </Popconfirm>
            )}
          </Flex>
        )}
      </Card>

      <Card size="small" title={t("History")}>
        <Table<Schemas["HistoryRow"]>
          size="small"
          rowKey={(r) => r.at}
          pagination={{ pageSize: 10, hideOnSinglePage: true }}
          dataSource={m.history}
          scroll={{ x: 560 }}
          locale={{ emptyText: t("No month has been closed yet.") }}
          columns={[
            { title: t("When"), render: (_, r) => when(r.at) },
            {
              title: t("What"),
              render: (_, r) =>
                r.action === "close" ? (
                  <Tag icon={<LockOutlined aria-hidden />}>
                    {t("Closed through {date}", { date: r.closed_through ? day(r.closed_through) : "—" })}
                  </Tag>
                ) : (
                  <Tag color="warning" icon={<UnlockOutlined aria-hidden />}>
                    {r.closed_through
                      ? t("Reopened: closed through {date}", { date: day(r.closed_through) })
                      : t("Reopened everything")}
                  </Tag>
                ),
            },
            { title: t("Why"), render: (_, r) => r.reason || "—" },
            { title: t("Who"), render: (_, r) => r.by ?? "—" },
          ]}
        />
      </Card>
      {reopening && m.locked_through && (
        <Reopen locked={m.locked_through} history={m.history} onClose={() => setReopening(false)} />
      )}
    </Flex>
  );
}

function Reopen({
  locked,
  history,
  onClose,
}: {
  locked: string;
  history: Schemas["HistoryRow"][];
  onClose: () => void;
}) {
  const [form] = Form.useForm();
  const queryClient = useQueryClient();
  const { message } = App.useApp();
  // Earlier closes the books can go back to, newest first; or reopen everything.
  const earlier = [
    ...new Set(
      history
        .filter((h) => h.action === "close" && h.closed_through && h.closed_through < locked)
        .map((h) => h.closed_through as string),
    ),
  ]
    .sort()
    .reverse();
  const save = useMutation({
    mutationFn: (v: { through: string; reason: string }) =>
      unwrap(
        client.POST("/api/v1/admin/accounts/reopen", {
          body: { through: v.through === "none" ? null : v.through, reason: v.reason },
        }),
      ),
    onSuccess: () => {
      for (const key of ["month-end", "accounts-overview", "accounts-lock"])
        void queryClient.invalidateQueries({ queryKey: [key] });
      void message.success(t("Reopened."));
      onClose();
    },
    onError: (e) => form.setFields(Object.entries(e.fields).map(([name, text]) => ({ name, errors: [text] }))),
  });
  return (
    <Modal
      open
      title={t("Reopen closed months")}
      okText={t("Reopen")}
      okButtonProps={{ danger: true, loading: save.isPending }}
      onOk={() => form.submit()}
      onCancel={onClose}
    >
      <Typography.Paragraph type="secondary">
        {t(
          "Reopened months can change again. If you've already given them to your accountant, tell them, and close the months again when you're done.",
        )}
      </Typography.Paragraph>
      {save.error && !Object.keys(save.error.fields).length && (
        <Alert type="error" showIcon title={save.error.message} style={{ marginBottom: 12 }} role="alert" />
      )}
      <Form
        form={form}
        layout="vertical"
        initialValues={{ through: earlier[0] ?? "none" }}
        onFinish={(v) => save.mutate(v)}
      >
        <Form.Item name="through" label={t("Keep closed")}>
          <Select
            options={[
              ...earlier.map((d) => ({ value: d, label: t("Through {date}", { date: day(d) }) })),
              { value: "none", label: t("Nothing: reopen every month") },
            ]}
          />
        </Form.Item>
        <Form.Item
          name="reason"
          label={t("Why")}
          rules={[{ required: true, min: 5, message: t("Say why, in a few words.") }]}
        >
          <Input.TextArea rows={2} maxLength={255} placeholder={t("e.g. October rent was entered twice")} />
        </Form.Item>
      </Form>
    </Modal>
  );
}
