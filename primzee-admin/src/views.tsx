import { DeleteOutlined, StarOutlined } from "@ant-design/icons";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Alert, App, Button, Checkbox, Flex, Form, Input, Modal, Select, Typography } from "antd";
import { useState } from "react";
import { useLocation, useNavigate } from "react-router";

import { client, unwrap, type Schemas } from "./api";
import { t } from "./i18n";

type View = Schemas["SavedView"];

/** The list's filters as kept: never the page or an open drawer (the API strips them the same way). */
const filters = (search: string) =>
  search
    .replace(/^\?/, "")
    .split("&")
    .filter((p) => p && !/^(page|open)=/.test(p))
    .join("&");

/**
 * Saved views for the list on this screen: pick one to apply its filters, or save the current ones under a name,
 * for yourself or the whole team. Sits at the end of a list's filter bar.
 */
export function SavedViews() {
  const { pathname, search } = useLocation();
  const navigate = useNavigate();
  const [saving, setSaving] = useState(false);
  const views = useQuery({
    queryKey: ["saved-views", pathname],
    queryFn: () => unwrap(client.GET("/api/v1/admin/saved-views", { params: { query: { screen: pathname } } })),
    staleTime: 60_000,
  });
  const all = views.data ?? [];
  const now = filters(search);
  const current = all.find((v) => v.query === now);
  const group = (label: string, rows: View[]) =>
    rows.length ? [{ label, options: rows.map((v) => ({ value: v.id, label: v.view_name })) }] : [];
  return (
    <Flex gap={8} wrap>
      <Select
        aria-label={t("Saved views")}
        placeholder={t("Saved views")}
        value={current?.id}
        loading={views.isPending}
        notFoundContent={t("No saved views yet. Filter the list, then Save view.")}
        options={[
          ...group(
            t("Mine"),
            all.filter((v) => v.mine),
          ),
          ...group(
            t("Shared by the team"),
            all.filter((v) => !v.mine),
          ),
        ]}
        onChange={(id: number) => {
          const view = all.find((v) => v.id === id);
          if (view) navigate({ pathname, search: view.query ? `?${view.query}` : "" });
        }}
        style={{ width: 200 }}
      />
      <Button icon={<StarOutlined aria-hidden />} onClick={() => setSaving(true)}>
        {t("Save view")}
      </Button>
      {saving && (
        <SaveDialog screen={pathname} query={now} mine={all.filter((v) => v.mine)} onClose={() => setSaving(false)} />
      )}
    </Flex>
  );
}

function SaveDialog({
  screen,
  query,
  mine,
  onClose,
}: {
  screen: string;
  query: string;
  mine: View[];
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const { message } = App.useApp();
  const [name, setName] = useState("");
  const [shared, setShared] = useState(false);
  const refresh = () => void queryClient.invalidateQueries({ queryKey: ["saved-views", screen] });
  const save = useMutation({
    mutationFn: () =>
      unwrap(client.POST("/api/v1/admin/saved-views", { body: { screen, view_name: name.trim(), query, shared } })),
    onSuccess: () => {
      refresh();
      void message.success(t("View saved. Pick it from Saved views."));
      onClose();
    },
  });
  const remove = useMutation({
    mutationFn: (id: number) =>
      unwrap(client.DELETE("/api/v1/admin/saved-views/{view_id}", { params: { path: { view_id: id } } })),
    onSuccess: refresh,
    onError: (e) => void message.error(e.message),
  });
  return (
    <Modal
      open
      title={t("Save this view")}
      okText={t("Save")}
      okButtonProps={{ disabled: !name.trim(), loading: save.isPending }}
      onOk={() => save.mutate()}
      onCancel={onClose}
    >
      <Typography.Paragraph type="secondary">
        {query
          ? t("Keeps the list's filters, search and sorting as they are now.")
          : t("No filters are set: this view shows the whole list.")}
      </Typography.Paragraph>
      {save.error && (
        <Alert type="error" showIcon role="alert" title={save.error.message} style={{ marginBottom: 12 }} />
      )}
      <Form layout="vertical" requiredMark={false} onFinish={() => save.mutate()}>
        <Form.Item label={t("Name")} htmlFor="view-name">
          <Input id="view-name" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} />
        </Form.Item>
        <Checkbox checked={shared} onChange={(e) => setShared(e.target.checked)}>
          {t("Share with the team")}
        </Checkbox>
      </Form>
      {mine.length > 0 && (
        <>
          <Typography.Title level={3} style={{ fontSize: 14, margin: "20px 0 8px" }}>
            {t("Your views here")}
          </Typography.Title>
          <ul className="plain-list">
            {mine.map((v) => (
              <li key={v.id}>
                <Flex justify="space-between" align="center" gap={8}>
                  <span>
                    {v.view_name}
                    {v.shared && (
                      <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                        {" "}
                        · {t("shared")}
                      </Typography.Text>
                    )}
                  </span>
                  <Button
                    danger
                    size="small"
                    icon={<DeleteOutlined aria-hidden />}
                    aria-label={t("Delete “{name}”", { name: v.view_name })}
                    loading={remove.isPending && remove.variables === v.id}
                    onClick={() => remove.mutate(v.id)}
                  />
                </Flex>
              </li>
            ))}
          </ul>
        </>
      )}
    </Modal>
  );
}
