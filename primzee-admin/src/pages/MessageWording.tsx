import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { App, Button, Drawer, Flex, Form, Input, Table, Tag, Typography } from "antd";
import { useState } from "react";

import { client, unwrap, type Schemas } from "../api";
import { t } from "../i18n";
import { ErrorState } from "../states";

type Wording = Schemas["Wording"];
type Lang = "en" | "ar";

/** The words of every message shoppers get, English and Arabic. An edit replaces PRIMZEE's own wording; "Back to
 * ours" brings it back. Words in {braces} are filled in when the message is sent. */
export function MessageWording() {
  const [open, setOpen] = useState<Wording | null>(null);
  const rows = useQuery({
    queryKey: ["message-wording"],
    queryFn: () => unwrap(client.GET("/api/v1/admin/message-wording")),
  });
  const edited = (w: Wording, lang: Lang) =>
    w[lang].edited ? <Tag color="purple">{t("Edited")}</Tag> : <Tag>{t("Ours")}</Tag>;

  return (
    <>
      <Typography.Title level={1} style={{ marginTop: 0 }}>
        {t("Messages to customers")}
      </Typography.Title>
      <Typography.Paragraph type="secondary">
        {t(
          "What each message to a customer says, in English and Arabic. Your edit is used from the next message on. Words in {braces} are filled in for each customer.",
        )}
      </Typography.Paragraph>
      <Typography.Paragraph type="secondary">
        {t(
          "Each message goes by email, and by WhatsApp once WhatsApp is connected and the customer has a confirmed mobile. The wording here is the email. WhatsApp sends the template Meta approved under the name shown in each message, so a change there goes through Meta.",
        )}
      </Typography.Paragraph>
      {rows.error ? (
        <ErrorState error={rows.error} retry={() => void rows.refetch()} />
      ) : (
        <Table
          rowKey="code"
          size="small"
          loading={rows.isLoading}
          dataSource={rows.data}
          pagination={false}
          scroll={{ x: 640 }}
          onRow={(w) => ({ onClick: () => setOpen(w) })}
          columns={[
            {
              title: t("Message"),
              render: (_, w) => (
                <Button type="link" style={{ padding: 0, height: "auto" }} onClick={() => setOpen(w)}>
                  {w.name}
                </Button>
              ),
            },
            { title: t("Subject (English)"), render: (_, w) => w.en.subject },
            { title: t("English"), render: (_, w) => edited(w, "en") },
            { title: t("Arabic"), render: (_, w) => edited(w, "ar") },
          ]}
        />
      )}
      {open && <WordingDrawer wording={open} onClose={() => setOpen(null)} />}
    </>
  );
}

function WordingDrawer({ wording, onClose }: { wording: Wording; onClose: () => void }) {
  const queryClient = useQueryClient();
  const { message } = App.useApp();
  const [w, setW] = useState(wording);
  const [form] = Form.useForm<Record<Lang, { subject: string; body: string }>>();
  const done = (fresh: Wording, words: string) => {
    setW(fresh);
    form.setFieldsValue({ en: fresh.en, ar: fresh.ar });
    void queryClient.invalidateQueries({ queryKey: ["message-wording"] });
    void message.success(words);
  };
  const save = useMutation({
    mutationFn: (lang: Lang) =>
      unwrap(
        client.PUT("/api/v1/admin/message-wording/{code}", {
          params: { path: { code: w.code } },
          body: { language: lang, ...form.getFieldValue(lang) },
        }),
      ),
    onSuccess: (fresh) => done(fresh, t("Saved. The next message uses it.")),
    onError: (e) => void message.error(e.message),
  });
  const reset = useMutation({
    mutationFn: (lang: Lang) =>
      unwrap(
        client.DELETE("/api/v1/admin/message-wording/{code}", {
          params: { path: { code: w.code }, query: { language: lang } },
        }),
      ),
    onSuccess: (fresh) => done(fresh, t("Back to our wording.")),
    onError: (e) => void message.error(e.message),
  });

  return (
    <Drawer open size="large" title={w.name} onClose={onClose}>
      <Typography.Paragraph type="secondary">
        {w.placeholders.length
          ? t("Filled in for each customer: {names}", { names: w.placeholders.map((p) => `{${p}}`).join(" ") })
          : t("This message fills nothing in.")}
      </Typography.Paragraph>
      <Typography.Paragraph type="secondary">
        {t("WhatsApp template: {name}", { name: `primzee_${w.code.replaceAll(".", "_")}` })}
      </Typography.Paragraph>
      <Form form={form} layout="vertical" initialValues={{ en: w.en, ar: w.ar }}>
        {(["en", "ar"] as const).map((lang) => (
          <section key={lang} style={{ marginBottom: 24 }}>
            <Typography.Title level={2} style={{ fontSize: 15 }}>
              {lang === "en" ? t("English") : t("Arabic")} {w[lang].edited && <Tag color="purple">{t("Edited")}</Tag>}
            </Typography.Title>
            <Form.Item name={[lang, "subject"]} label={t("Subject")} rules={[{ required: true, max: 150 }]}>
              <Input dir={lang === "ar" ? "rtl" : undefined} lang={lang} />
            </Form.Item>
            <Form.Item name={[lang, "body"]} label={t("Text")} rules={[{ required: true, max: 4000 }]}>
              <Input.TextArea autoSize={{ minRows: 5 }} dir={lang === "ar" ? "rtl" : undefined} lang={lang} />
            </Form.Item>
            <Flex gap={8} wrap>
              <Button
                type="primary"
                loading={save.isPending && save.variables === lang}
                onClick={() =>
                  void form
                    .validateFields([
                      [lang, "subject"],
                      [lang, "body"],
                    ])
                    .then(() => save.mutate(lang))
                }
              >
                {lang === "en" ? t("Save English") : t("Save Arabic")}
              </Button>
              {w[lang].edited && (
                <Button loading={reset.isPending && reset.variables === lang} onClick={() => reset.mutate(lang)}>
                  {t("Back to ours")}
                </Button>
              )}
            </Flex>
          </section>
        ))}
      </Form>
    </Drawer>
  );
}
