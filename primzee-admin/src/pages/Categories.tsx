import {
  CheckCircleFilled,
  CheckCircleOutlined,
  ClockCircleOutlined,
  ExclamationCircleOutlined,
  EyeInvisibleOutlined,
  LockOutlined,
  PictureOutlined,
} from "@ant-design/icons";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Alert, App, Button, Card, Drawer, Flex, Form, Input, Modal, Switch, Tag, Typography } from "antd";
import { useState, type ReactNode } from "react";
import { Link } from "react-router";

import { client, unwrap, type Schemas } from "../api";
import { useCan } from "../auth";
import { categoryName, useUnsaved } from "../format";
import { t } from "../i18n";
import { Loading } from "../loading";
import { ErrorState } from "../states";
import { ImageUpload } from "./Media";
import { imageSrc } from "./Products";

type Category = Schemas["CategoryRow"];

/** On, off, or on but with nothing to show yet: always an icon and words, never colour alone. */
function State({ category: c }: { category: Category }) {
  if (!c.is_active) return <Tag icon={<EyeInvisibleOutlined aria-hidden />}>{t("Off, hidden from shoppers")}</Tag>;
  if (!c.live_count)
    return (
      <Tag color="warning" icon={<ClockCircleOutlined aria-hidden />}>
        {t("On, waiting for its first live product")}
      </Tag>
    );
  return (
    <Tag color="success" icon={<CheckCircleOutlined aria-hidden />}>
      {t("On")}
    </Tag>
  );
}

/** Beside a menu link or banner that leads to a category shoppers can't see: the shop leaves it out until then.
 * ponytail: category pages only; a link to one product of a hidden category hides too, without this tag. */
export function HiddenTag({ url }: { url?: string | null }) {
  const slug = url?.match(/^(?:\/(?:en|ar))?\/shop\/([\w-]+)/)?.[1];
  const can = useCan();
  const { data } = useQuery({
    queryKey: ["categories"],
    queryFn: () => unwrap(client.GET("/api/v1/admin/categories")),
    enabled: !!slug && can("catalog.view"),
  });
  const category = data?.find((c) => c.category_slug === slug);
  if (!category || (category.is_active && category.live_count)) return null;
  const values = { name: categoryName(category) };
  return (
    <Tag icon={<EyeInvisibleOutlined aria-hidden />}>
      {category.is_active ? t("Hidden: {name} has no live product", values) : t("Hidden: {name} is off", values)}
    </Tag>
  );
}

/** What the shop sells: one card per category, its switch, and the words and rules shoppers read. */
export function Categories() {
  const can = useCan();
  const [editing, setEditing] = useState<Category | null>(null);
  const [switching, setSwitching] = useState<Category | null>(null);
  const list = useQuery({
    queryKey: ["categories"],
    queryFn: () => unwrap(client.GET("/api/v1/admin/categories")),
  });
  if (list.error) return <ErrorState page error={list.error} retry={() => list.refetch()} />;
  return (
    <>
      <Typography.Title level={1} style={{ marginTop: 0, marginBottom: 4 }}>
        {t("Categories")}
      </Typography.Title>
      <Typography.Paragraph type="secondary" className="intro">
        {t("Choose what the shop sells. Switching a category off hides it from shoppers. Nothing is deleted.")}
      </Typography.Paragraph>
      {!list.data ? (
        <Loading shape="rows" />
      ) : (
        <Flex vertical gap={12}>
          {list.data.map((c) => {
            const name = categoryName(c);
            return (
              <Card key={c.id} size="small">
                <Flex wrap gap={16} align="center">
                  {c.image_url ? (
                    <img className="category__photo" src={imageSrc(c.image_url)} alt="" />
                  ) : (
                    <span className="category__photo" aria-hidden>
                      <PictureOutlined />
                    </span>
                  )}
                  <div style={{ flex: "1 1 220px" }}>
                    <Flex wrap gap="4px 10px" align="center">
                      <Typography.Title level={2} style={{ fontSize: 18, margin: 0 }}>
                        {name}
                      </Typography.Title>
                      <State category={c} />
                    </Flex>
                    <Typography.Text type="secondary">
                      {t("{live} live · {drafts} drafts", { live: c.live_count, drafts: c.draft_count })}
                      {!c.is_active && c.off_views ? ` · ${t("Visits while hidden: {n}", { n: c.off_views })}` : ""}
                    </Typography.Text>
                  </div>
                  <Flex wrap gap={8} align="center">
                    {c.always_on ? (
                      <Typography.Text type="secondary">
                        <LockOutlined aria-hidden /> {t("Always on")}
                      </Typography.Text>
                    ) : can("settings.update") ? (
                      <Switch
                        checked={c.is_active}
                        onChange={() => setSwitching(c)}
                        aria-label={t("Sell {name}", { name })}
                      />
                    ) : (
                      <Typography.Text type="secondary">{t("Only an owner can switch it")}</Typography.Text>
                    )}
                    <Link to={`/catalog/products?category=${c.category_slug}`}>
                      <Button>{t("Products")}</Button>
                    </Link>
                    {can("catalog.update") && (
                      <Button onClick={() => setEditing(c)} aria-label={t("Edit {name}", { name })}>
                        {t("Edit")}
                      </Button>
                    )}
                  </Flex>
                </Flex>
              </Card>
            );
          })}
        </Flex>
      )}
      {switching && (
        <SwitchDialog
          category={switching}
          onClose={() => setSwitching(null)}
          onEdit={() => {
            setEditing(switching);
            setSwitching(null);
          }}
        />
      )}
      {editing && <CategoryDrawer category={editing} onClose={() => setEditing(null)} />}
    </>
  );
}

/** Asks once before the shop changes: on shows what's ready, off shows what will disappear, with real numbers. */
function SwitchDialog({
  category: c,
  onClose,
  onEdit,
}: {
  category: Category;
  onClose: () => void;
  onEdit: () => void;
}) {
  const name = categoryName(c);
  const turnOn = !c.is_active;
  const queryClient = useQueryClient();
  const { message } = App.useApp();
  const impact = useQuery({
    queryKey: ["category-impact", c.id],
    enabled: !turnOn,
    staleTime: 0,
    queryFn: () =>
      unwrap(client.GET("/api/v1/admin/categories/{category_id}/impact", { params: { path: { category_id: c.id } } })),
  });
  const save = useMutation({
    mutationFn: () =>
      unwrap(
        client.PUT("/api/v1/admin/categories/{category_id}/switch", {
          params: { path: { category_id: c.id } },
          body: { on: turnOn },
        }),
      ),
    onSuccess: () => {
      void queryClient.invalidateQueries();
      void message.success(turnOn ? t("{name} is on.", { name }) : t("{name} is hidden from shoppers.", { name }));
      onClose();
    },
  });
  const named = Boolean(c.category_name && c.category_name_ar);
  const products = `/catalog/products?category=${c.category_slug}`;
  const edit = (
    <Button type="link" size="small" onClick={onEdit}>
      {t("Edit")}
    </Button>
  );
  const open = (to: string, label: string) => (
    <Link to={to} onClick={onClose}>
      {label}
    </Link>
  );
  const ready: [boolean, string, ReactNode][] = [
    [named, named ? t("Named in English and Arabic") : t("Add the English and Arabic names first"), edit],
    [
      c.live_count > 0,
      c.live_count
        ? t("{n} live products", { n: c.live_count })
        : t("No live product yet. Shoppers see {name} once the first one goes live.", { name }),
      open(products, t("Products")),
    ],
    [
      c.in_stock_count > 0,
      c.in_stock_count ? t("{n} of them in stock", { n: c.in_stock_count }) : t("Nothing in stock yet"),
      open("/inventory/receive", t("Receive stock")),
    ],
    [Boolean(c.image_url), c.image_url ? t("Has a picture") : t("No picture yet"), edit],
  ];
  const i = impact.data;
  return (
    <Modal
      open
      title={turnOn ? t("Show {name} to shoppers?", { name }) : t("Hide {name} from shoppers?", { name })}
      okText={turnOn ? t("Switch on") : t("Hide {name}", { name })}
      okButtonProps={{ danger: !turnOn, disabled: turnOn ? !named : !i, loading: save.isPending }}
      onOk={() => save.mutate()}
      onCancel={onClose}
    >
      {save.error && (
        <Alert type="error" showIcon role="alert" title={save.error.message} style={{ marginBottom: 12 }} />
      )}
      {turnOn ? (
        <>
          <ul className="plain-list">
            {ready.map(([ok, text, fix]) => (
              <li key={text}>
                <Flex gap={10} align="center">
                  {ok ? (
                    <Typography.Text type="success">
                      <CheckCircleFilled aria-label={t("Ready")} />
                    </Typography.Text>
                  ) : (
                    <Typography.Text type="warning">
                      <ExclamationCircleOutlined aria-label={t("To do")} />
                    </Typography.Text>
                  )}
                  <span style={{ flex: 1 }}>{text}</span>
                  {!ok && fix}
                </Flex>
              </li>
            ))}
          </ul>
          <Typography.Paragraph type="secondary" style={{ margin: "16px 0 0" }}>
            {t("The website's title and tagline may still speak only of lenses.")}{" "}
            {open("/content/text?q=tagline", t("Change them"))}
          </Typography.Paragraph>
        </>
      ) : impact.error ? (
        <ErrorState error={impact.error} retry={() => impact.refetch()} />
      ) : !i ? (
        <Loading shape="rows" />
      ) : (
        <>
          <ul className="impact">
            <li>{t("Live products that disappear from the website, app and try-on: {n}", { n: i.products })}</li>
            {i.bags > 0 && (
              <li>
                {t("Bags holding one: {n}. Those shoppers are asked to remove it before they pay.", { n: i.bags })}
              </li>
            )}
            {i.open_orders > 0 && (
              <li>{t("Orders not delivered yet: {n}. They carry on as normal.", { n: i.open_orders })}</li>
            )}
            {i.links > 0 && <li>{t("Menu and footer links that hide too: {n}", { n: i.links })}</li>}
            {i.banners > 0 && <li>{t("Banners that hide too: {n}", { n: i.banners })}</li>}
          </ul>
          <Typography.Paragraph style={{ margin: 0 }}>
            {t("You can switch it back on at any time.")}
          </Typography.Paragraph>
        </>
      )}
    </Modal>
  );
}

const FIELDS = [
  "category_name",
  "category_name_ar",
  "description",
  "description_ar",
  "return_condition",
  "return_condition_ar",
  "safety_note",
  "safety_note_ar",
  "image_url",
] as const;
type Words = Pick<Category, (typeof FIELDS)[number]>;

function CategoryDrawer({ category, onClose }: { category: Category; onClose: () => void }) {
  const [form] = Form.useForm<Words>();
  const picture = Form.useWatch("image_url", form);
  const [, setDirty] = useUnsaved();
  const queryClient = useQueryClient();
  const { message } = App.useApp();
  const save = useMutation({
    mutationFn: (body: Words) =>
      unwrap(
        client.PUT("/api/v1/admin/categories/{category_id}", {
          params: { path: { category_id: category.id } },
          body,
        }),
      ),
    onSuccess: (saved) => {
      setDirty(false);
      void queryClient.invalidateQueries({ queryKey: ["categories"] });
      void queryClient.invalidateQueries({ queryKey: ["catalog-setup"] });
      void message.success(t("{name} saved.", { name: categoryName(saved) }));
      onClose();
    },
    onError: (error) =>
      form.setFields(
        Object.entries(error.fields).map(([name, text]) => ({ name: name as keyof Words, errors: [text] })),
      ),
  });
  /** The same words twice: English, then Arabic right-to-left. */
  const pair = (
    name: "description" | "return_condition" | "safety_note",
    en: string,
    ar: string,
    max: number,
    help?: string,
  ) => (
    <>
      <Form.Item name={name} label={en} extra={help}>
        <Input.TextArea maxLength={max} showCount autoSize={{ minRows: 2 }} />
      </Form.Item>
      <Form.Item name={`${name}_ar`} label={ar}>
        <Input.TextArea maxLength={max} showCount autoSize={{ minRows: 2 }} dir="rtl" lang="ar" />
      </Form.Item>
    </>
  );
  return (
    <Drawer
      open
      title={t("Edit {name}", { name: categoryName(category) })}
      onClose={onClose}
      footer={
        <Flex justify="end">
          <Button type="primary" loading={save.isPending} onClick={() => form.submit()}>
            {t("Save")}
          </Button>
        </Flex>
      }
    >
      {save.error && !Object.keys(save.error.fields).length && (
        <Alert type="error" showIcon title={save.error.message} style={{ marginBottom: 12 }} role="alert" />
      )}
      <Form<Words>
        form={form}
        layout="vertical"
        initialValues={category}
        onValuesChange={() => setDirty(true)}
        onFinish={(v) => save.mutate(v)}
      >
        <Form.Item
          name="category_name"
          label={t("Name (English)")}
          rules={[{ required: true, message: t("Name it.") }]}
        >
          <Input maxLength={80} />
        </Form.Item>
        <Form.Item
          name="category_name_ar"
          label={t("Name (Arabic)")}
          rules={[{ required: true, message: t("Name it.") }]}
        >
          <Input maxLength={80} dir="rtl" lang="ar" />
        </Form.Item>
        <Form.Item label={t("Picture")} extra={t("Shown on the home page and in the menu.")}>
          <Flex vertical gap={8}>
            <Form.Item name="image_url" noStyle>
              <Input type="hidden" />
            </Form.Item>
            {picture && <img className="category__photo category__photo--big" src={imageSrc(picture)} alt="" />}
            <ImageUpload
              onUploaded={(url) => {
                form.setFieldValue("image_url", url);
                setDirty(true);
              }}
            />
          </Flex>
        </Form.Item>
        {pair(
          "description",
          t("Shop intro (English)"),
          t("Shop intro (Arabic)"),
          300,
          t("One or two short sentences."),
        )}
        {pair(
          "return_condition",
          t("Return condition (English)"),
          t("Return condition (Arabic)"),
          200,
          t("Shoppers confirm this before they send something back."),
        )}
        {pair(
          "safety_note",
          t("Safety note (English)"),
          t("Safety note (Arabic)"),
          400,
          t("Shown on every product page here. Leave it empty for none."),
        )}
      </Form>
    </Drawer>
  );
}
