import { DeleteOutlined } from "@ant-design/icons";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Alert, App, Button, Card, Checkbox, DatePicker, Flex, Form, Input, Select, Tag, Typography } from "antd";
import dayjs, { type Dayjs } from "dayjs";
import { useState } from "react";

import { client, unwrap, type Schemas } from "./api";
import { day, when } from "./format";
import { t } from "./i18n";

type Note = Schemas["RecordNote"];
type RecordType = "order" | "customer" | "purchase_order";

/** When a follow-up is due, in words and colour: late, today or a date (never colour alone). */
export function DueTag({ note }: { note: Note }) {
  if (!note.due_on) return null;
  if (note.done_at) return <Tag color="success">{t("Done by {who}", { who: note.done_by ?? "—" })}</Tag>;
  const days = dayjs(note.due_on).diff(dayjs().startOf("day"), "day");
  if (days < 0) return <Tag color="error">{t("Overdue since {date}", { date: day(note.due_on) })}</Tag>;
  if (days === 0) return <Tag color="warning">{t("Due today")}</Tag>;
  return <Tag>{t("Due {date}", { date: day(note.due_on) })}</Tag>;
}

/** Tick a follow-up off or back on; the list and the badge follow. */
export function useTick(onDone?: () => void) {
  const queryClient = useQueryClient();
  const { message } = App.useApp();
  return useMutation({
    mutationFn: ({ id, done }: { id: number; done: boolean }) =>
      unwrap(client.PATCH("/api/v1/admin/notes/{note_id}", { params: { path: { note_id: id } }, body: { done } })),
    onSuccess: () => {
      for (const key of [["notes"], ["follow-ups"], ["badges"], ["alerts"]])
        void queryClient.invalidateQueries({ queryKey: key });
      onDone?.();
    },
    onError: (e) => void message.error(e.message),
  });
}

/**
 * Staff notes on one order, customer or purchase order, newest first. A note with a date becomes a follow-up for
 * the person picked (or its writer), shown on their Follow-ups list and badge until ticked off.
 */
export function RecordNotes({ type, recordKey }: { type: RecordType; recordKey: string }) {
  const queryClient = useQueryClient();
  const { message } = App.useApp();
  const record = { record_type: type, record_key: recordKey };
  const [body, setBody] = useState("");
  const [due, setDue] = useState<Dayjs | null>(null);
  const [who, setWho] = useState<number | undefined>();
  const notes = useQuery({
    queryKey: ["notes", type, recordKey],
    queryFn: () => unwrap(client.GET("/api/v1/admin/notes", { params: { query: record } })),
  });
  const refresh = () => {
    for (const key of [["notes", type, recordKey], ["follow-ups"], ["badges"]])
      void queryClient.invalidateQueries({ queryKey: key });
  };
  const add = useMutation({
    mutationFn: () =>
      unwrap(
        client.POST("/api/v1/admin/notes", {
          body: {
            ...record,
            body: body.trim(),
            due_on: due?.format("YYYY-MM-DD") ?? null,
            assigned_to_id: due ? (who ?? null) : null,
          },
        }),
      ),
    onSuccess: () => {
      setBody("");
      setDue(null);
      setWho(undefined);
      refresh();
      void message.success(due ? t("Follow-up added.") : t("Note added."));
    },
  });
  const remove = useMutation({
    mutationFn: (id: number) =>
      unwrap(client.DELETE("/api/v1/admin/notes/{note_id}", { params: { path: { note_id: id } } })),
    onSuccess: refresh,
    onError: (e) => void message.error(e.message),
  });
  const tick = useTick();
  const list = notes.data?.notes ?? [];
  return (
    <Card
      className="no-print"
      style={{ marginBottom: 16 }}
      title={
        <Typography.Title level={2} style={{ fontSize: 15, margin: 0 }}>
          {t("Notes and follow-ups")}
        </Typography.Title>
      }
    >
      {notes.error && <Alert type="error" showIcon title={notes.error.message} style={{ marginBottom: 12 }} />}
      <Form layout="vertical" requiredMark={false} component="div">
        <Form.Item label={t("Add a note (only staff see notes)")} htmlFor={`note-${type}-${recordKey}`}>
          <Input.TextArea
            id={`note-${type}-${recordKey}`}
            value={body}
            maxLength={2000}
            rows={2}
            placeholder={t("What happened, or what needs doing")}
            onChange={(e) => setBody(e.target.value)}
          />
        </Form.Item>
        <Flex wrap gap={8} align="flex-end">
          <Form.Item
            label={t("Follow up by (optional)")}
            htmlFor={`due-${type}-${recordKey}`}
            style={{ marginBottom: 0 }}
          >
            <DatePicker
              id={`due-${type}-${recordKey}`}
              value={due}
              onChange={setDue}
              format="D MMM YYYY"
              disabledDate={(d) => d.isBefore(dayjs(), "day")}
            />
          </Form.Item>
          {due && (
            <Form.Item label={t("Who")} htmlFor={`who-${type}-${recordKey}`} style={{ marginBottom: 0 }}>
              <Select
                id={`who-${type}-${recordKey}`}
                showSearch
                optionFilterProp="label"
                allowClear
                placeholder={t("Me")}
                value={who}
                onChange={setWho}
                options={(notes.data?.assignees ?? []).map((a) => ({ value: a.id, label: a.name }))}
                style={{ width: 200 }}
              />
            </Form.Item>
          )}
          <Button onClick={() => add.mutate()} disabled={!body.trim()} loading={add.isPending}>
            {due ? t("Add follow-up") : t("Add note")}
          </Button>
        </Flex>
        {add.error && <Alert type="error" showIcon role="alert" title={add.error.message} style={{ marginTop: 8 }} />}
      </Form>
      {list.length > 0 && (
        <ul className="plain-list" style={{ marginTop: 16 }}>
          {list.map((n) => (
            <li key={n.id} className="note-row">
              <Flex justify="space-between" gap={8} align="flex-start">
                <Flex vertical gap={4} style={{ minWidth: 0 }}>
                  <Typography.Paragraph dir="auto" style={{ whiteSpace: "pre-wrap", margin: 0 }}>
                    {n.body}
                  </Typography.Paragraph>
                  <Flex wrap gap={6} align="center">
                    <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                      {[n.author, when(n.created_at)].filter(Boolean).join(" · ")}
                    </Typography.Text>
                    <DueTag note={n} />
                    {n.due_on && n.assigned_to && (
                      <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                        {t("for {who}", { who: n.assigned_to })}
                      </Typography.Text>
                    )}
                  </Flex>
                </Flex>
                <Flex gap={4} align="center" style={{ flexShrink: 0 }}>
                  {n.due_on && (
                    <Checkbox checked={!!n.done_at} onChange={(e) => tick.mutate({ id: n.id, done: e.target.checked })}>
                      {t("Done")}
                    </Checkbox>
                  )}
                  {n.mine && (
                    <Button
                      size="small"
                      type="text"
                      danger
                      icon={<DeleteOutlined aria-hidden />}
                      aria-label={t("Delete this note")}
                      loading={remove.isPending && remove.variables === n.id}
                      onClick={() => remove.mutate(n.id)}
                    />
                  )}
                </Flex>
              </Flex>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
