import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Alert, App, Button, Checkbox, Drawer, Flex, Form, Input, Select, Table, Tag, Typography } from "antd";
import { useMemo, useState } from "react";
import { useSearchParams } from "react-router";

import { client, unwrap, type Schemas } from "../api";
import { ENTRIES, isImage, SECTIONS, textProblem, type TextEntry } from "../content";
import { when } from "../format";
import { ImageUpload } from "./Media";
import { t } from "../i18n";
import { ErrorState } from "../states";

type Edit = Schemas["SiteTextEdit"];
type Row = TextEntry & { edit?: Edit };

/** Every word and image slot on the shop, English and Arabic side by side; edits go live in seconds. */
export function SiteText() {
  const [params, setParams] = useSearchParams();
  const section = params.get("section") ?? "";
  const q = (params.get("q") ?? "").toLowerCase();
  const editedOnly = params.get("edited") === "1";
  const [open, setOpen] = useState<Row | null>(null);
  const edits = useQuery({
    queryKey: ["site-text"],
    queryFn: () => unwrap(client.GET("/api/v1/admin/site-text")),
  });

  const rows = useMemo(() => {
    const byKey = new Map((edits.data ?? []).map((e) => [e.text_key, e]));
    return ENTRIES.map((entry): Row => ({ ...entry, edit: byKey.get(entry.key) })).filter(
      (r) =>
        (!section || r.section === section) &&
        (!editedOnly || r.edit) &&
        (!q ||
          [r.key, r.en, r.ar, r.edit?.value, r.edit?.value_ar].some((s) => s && plain(s).toLowerCase().includes(q))),
    );
  }, [edits.data, section, q, editedOnly]);

  const set = (key: string, value?: string) => {
    // From the address as it is now: `params` can be a render behind, and a quick second change would undo the first.
    const next = new URLSearchParams(window.location.search);
    if (value) next.set(key, value);
    else next.delete(key);
    setParams(next, { replace: true });
  };

  return (
    <>
      <Typography.Title level={1} style={{ marginTop: 0 }}>
        {t("Website text")}
      </Typography.Title>
      <Typography.Paragraph type="secondary">
        {t(
          "Every word on the website, in English and Arabic. Your edit replaces the original on the site within seconds; Reset brings the original back.",
        )}
      </Typography.Paragraph>
      <search>
        <Flex wrap gap={8} style={{ marginBottom: 12 }}>
          <Select
            aria-label={t("Where on the site")}
            value={section}
            onChange={(v: string) => set("section", v)}
            style={{ width: 260 }}
            options={[
              { value: "", label: t("Everywhere") },
              ...Object.entries(SECTIONS).map(([value, label]) => ({ value, label })),
            ]}
          />
          <Input.Search
            aria-label={t("Search text")}
            placeholder={t("Find a word or phrase")}
            allowClear
            key={params.get("q") ?? ""}
            defaultValue={params.get("q") ?? ""}
            onSearch={(v) => set("q", v.trim())}
            style={{ width: 280, maxWidth: "100%" }}
          />
          <Checkbox checked={editedOnly} onChange={(e) => set("edited", e.target.checked ? "1" : undefined)}>
            {t("Edited only")}
          </Checkbox>
        </Flex>
      </search>
      {edits.error ? (
        <ErrorState error={edits.error} retry={() => edits.refetch()} />
      ) : (
        <Table<Row>
          rowKey="key"
          size="small"
          loading={edits.isPending}
          dataSource={rows}
          scroll={{ x: 900 }}
          pagination={{ pageSize: 50, showSizeChanger: false, showTotal: (n) => t("{n} texts", { n }) }}
          onRow={(r) => ({ onClick: () => setOpen(r) })}
          columns={[
            {
              title: t("Where"),
              width: 220,
              render: (_, r) => (
                <Flex vertical>
                  <Button
                    type="link"
                    onClick={() => setOpen(r)}
                    style={{ padding: 0, height: "auto", justifyContent: "flex-start" }}
                  >
                    {SECTIONS[r.section] ?? r.section}
                  </Button>
                  <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                    {r.key}
                  </Typography.Text>
                </Flex>
              ),
            },
            { title: t("English"), render: (_, r) => <Preview id={r.key} text={r.edit?.value || r.en} /> },
            {
              title: t("Arabic"),
              render: (_, r) => (
                <div lang="ar" dir="rtl">
                  <Preview id={r.key} text={r.edit?.value_ar || r.ar} />
                </div>
              ),
            },
            {
              title: t("Status"),
              width: 130,
              render: (_, r) => (r.edit ? <Tag color="purple">{t("Edited")}</Tag> : <Tag>{t("Original")}</Tag>),
            },
          ]}
        />
      )}
      {open && <TextDrawer row={open} onClose={() => setOpen(null)} />}
    </>
  );
}

/** What visitors read: the accent and bold markers removed. */
const plain = (text: string) => text.replace(/<\/?(em|b)>/g, "");

function Preview({ id, text }: { id: string; text: string }) {
  if (isImage(id))
    return text ? <img src={imageSrc(text)} alt="" style={{ height: 40, borderRadius: 4 }} loading="lazy" /> : null;
  return <Typography.Text ellipsis={{ tooltip: plain(text) }}>{plain(text)}</Typography.Text>;
}

/** Built-in images live on the website ("/demo/…"); uploads are full addresses. */
const SHOP = import.meta.env.VITE_SHOP_URL ?? "http://localhost:3000";
const imageSrc = (url: string) => (url.startsWith("/") ? `${SHOP}${url}` : url);

function TextDrawer({ row, onClose }: { row: Row; onClose: () => void }) {
  const [form] = Form.useForm<{ en: string; ar: string }>();
  const { message, modal } = App.useApp();
  const queryClient = useQueryClient();
  const image = isImage(row.key);
  const done = (text: string) => {
    void queryClient.invalidateQueries({ queryKey: ["site-text"] });
    void message.success(text);
    onClose();
  };
  const save = useMutation({
    // A language left as the original is stored blank, so it keeps following the website's own copy.
    mutationFn: ({ en = row.en, ar = row.ar }: { en?: string; ar?: string }) =>
      en === row.en && ar === row.ar
        ? row.edit
          ? unwrap(client.DELETE("/api/v1/admin/site-text/{text_key}", { params: { path: { text_key: row.key } } }))
          : Promise.resolve(undefined) // nothing changed, nothing to store
        : unwrap(
            client.PUT("/api/v1/admin/site-text/{text_key}", {
              params: { path: { text_key: row.key } },
              body: { value: en === row.en ? "" : en, value_ar: ar === row.ar ? "" : ar },
            }),
          ),
    onSuccess: () => done(t("Saved. The website shows it now.")),
  });
  const reset = useMutation({
    mutationFn: () =>
      unwrap(client.DELETE("/api/v1/admin/site-text/{text_key}", { params: { path: { text_key: row.key } } })),
    onSuccess: () => done(t("Back to the original text.")),
  });
  const check = (original: string) => ({
    validator: (_: unknown, value: string) => {
      const problem = textProblem(original, value ?? "");
      return problem ? Promise.reject(new Error(problem)) : Promise.resolve();
    },
  });

  return (
    <Drawer
      open
      size="large"
      title={SECTIONS[row.section] ?? row.section}
      onClose={onClose}
      footer={
        <Flex justify="space-between" gap={8}>
          <Button
            danger
            disabled={!row.edit}
            loading={reset.isPending}
            onClick={() =>
              modal.confirm({
                title: t("Go back to the original?"),
                content: t("Your edit in both languages is removed."),
                okText: t("Reset"),
                okButtonProps: { danger: true },
                onOk: () => reset.mutateAsync(),
              })
            }
          >
            {t("Reset to original")}
          </Button>
          <Flex gap={8}>
            <Button type="primary" loading={save.isPending} onClick={() => form.submit()}>
              {t("Save")}
            </Button>
          </Flex>
        </Flex>
      }
    >
      <Typography.Paragraph type="secondary" style={{ fontSize: 12 }}>
        {row.key}
        {row.edit?.updated_by &&
          t(" · edited by {updated_by}, {date}", { updated_by: row.edit.updated_by, date: when(row.edit.updated_at) })}
      </Typography.Paragraph>
      {(save.error || reset.error) && (
        <Alert
          type="error"
          showIcon
          title={(save.error ?? reset.error)?.message}
          style={{ marginBottom: 12 }}
          role="alert"
        />
      )}
      <Form
        form={form}
        layout="vertical"
        initialValues={{ en: row.edit?.value || row.en, ar: row.edit?.value_ar || row.ar }}
        onFinish={(values) => save.mutate(values)}
      >
        {/* A number form only Arabic has ("common.styles.few") has no English to write. */}
        {(["en", "ar"] as const)
          .filter((lang) => image || row[lang])
          .map((lang) => (
            <Form.Item
              key={lang}
              name={lang}
              label={lang === "en" ? t("English") : t("Arabic")}
              rules={[
                { required: true, message: t("Can't be empty. Use Reset to go back to the original.") },
                check(row[lang]),
              ]}
              extra={
                <span>
                  Original: <span dir={lang === "ar" ? "rtl" : undefined}>{row[lang] || "—"}</span>
                </span>
              }
            >
              {image ? (
                <Input dir="ltr" placeholder={t("Image address")} />
              ) : (
                <Input.TextArea
                  autoSize={{ minRows: 2, maxRows: 10 }}
                  dir={lang === "ar" ? "rtl" : "ltr"}
                  lang={lang}
                />
              )}
            </Form.Item>
          ))}
        {image && (
          <Form.Item noStyle shouldUpdate>
            {() => (
              <Flex vertical gap={8}>
                <img
                  src={imageSrc(form.getFieldValue("en"))}
                  alt=""
                  style={{ maxWidth: "100%", maxHeight: 240, objectFit: "contain" }}
                />
                <ImageUpload
                  label={t("Upload a new image (both languages)")}
                  onUploaded={(url) => form.setFieldsValue({ en: url, ar: url })}
                />
              </Flex>
            )}
          </Form.Item>
        )}
        {!image && (
          <Typography.Paragraph type="secondary" style={{ fontSize: 12 }}>
            {t(
              "Wrap words in <em>…</em> for PRIMZEE's accent style, or <b>…</b> for bold. Keep anything in {curly brackets}: the website fills it in.",
            )}
          </Typography.Paragraph>
        )}
      </Form>
    </Drawer>
  );
}
