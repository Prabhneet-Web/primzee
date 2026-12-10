import { ArrowRightOutlined, DeleteOutlined, ExportOutlined, PlusOutlined } from "@ant-design/icons";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Alert,
  App,
  Breadcrumb,
  Button,
  Card,
  Checkbox,
  Col,
  Drawer,
  Flex,
  Form,
  Input,
  InputNumber,
  Modal,
  Radio,
  Result,
  Row,
  Select,
  Space,
  Switch,
  Table,
  Steps,
  Tag,
  Typography,
  Upload,
} from "antd";
import type { FormInstance } from "antd";
import { useMemo, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router";

import { client, unwrap, type ApiFailure, type Schemas } from "../api";
import { useCan } from "../auth";
import { money, power, useUnsaved } from "../format";
import { ImageUpload, uploadImage } from "./Media";
import { BrandModal } from "./Options";
import { imageSrc, PRODUCT_STATUS, SHOP } from "./Products";
import { lang, t } from "../i18n";
import { Loading } from "../loading";
import { ErrorState, NoAccess } from "../states";

type Product = Schemas["AdminProduct"];
type Variant = Schemas["AdminVariant"];
type Attribute = Schemas["AttributeSetup"];
type Sku = Schemas["SkuRow"];

const ROLES = [
  { value: "packshot", label: t("Box photo") },
  { value: "eye_closeup", label: t("Eye close-up") },
  { value: "model", label: t("Model wearing it") },
  { value: "gallery", label: t("Gallery") },
];

const fieldErrors = (form: FormInstance, error: ApiFailure) =>
  form.setFields(
    Object.entries(error.fields).map(([name, message]) => ({
      name: name.split(".").map((p) => (/^\d+$/.test(p) ? Number(p) : p)),
      errors: [message],
    })),
  );

function useSetup() {
  return useQuery({
    queryKey: ["catalog-setup"],
    queryFn: () => unwrap(client.GET("/api/v1/admin/catalog/setup")),
    staleTime: 5 * 60_000,
  });
}

/** One input per attribute, by its type: a list of options, a number with its unit, yes/no or text. */
function AttributeItem({
  attribute,
  name,
  required,
}: {
  attribute: Attribute;
  name: (string | number)[];
  required?: boolean;
}) {
  const title = (lang === "ar" && attribute.attribute_name_ar) || attribute.attribute_name;
  const label = `${title}${attribute.unit_code ? ` (${attribute.unit_code})` : ""}`;
  const rules = required
    ? [{ required: true, message: t("Add the {value}.", { value: lang === "ar" ? title : title.toLowerCase() }) }]
    : [];
  if (attribute.data_type === "boolean")
    return (
      <Form.Item
        name={name}
        label={label}
        valuePropName="checked"
        getValueProps={(v) => ({ checked: v === "true" || v === true })}
        normalize={(v: boolean) => (v ? "true" : "false")}
      >
        <Switch />
      </Form.Item>
    );
  return (
    <Form.Item name={name} label={label} rules={rules}>
      {attribute.data_type === "option" ? (
        <Select
          allowClear
          showSearch
          optionFilterProp="label"
          options={attribute.options.map((o) => ({ value: o.option_code, label: o.option_label }))}
        />
      ) : attribute.data_type === "number" ? (
        <InputNumber stringMode style={{ width: "100%" }} />
      ) : (
        <Input maxLength={255} />
      )}
    </Form.Item>
  );
}

type MediaRow = { media_role: string; media_url: string; alt_text: string; alt_text_ar: string; dark_eyes?: boolean };
const SPIN_MIN = 8; // fewer frames than this looks like a slideshow, not a turn: the website hides the 360° view

/**
 * A 360° view: photos taken while the lens turns, uploaded together and played in file-name order (name them
 * 01.jpg, 02.jpg …). They're kept with the shade's photos, as role "spin".
 */
function SpinFrames({ name, form }: { name: string; form: FormInstance }) {
  const { message } = App.useApp();
  const [busy, setBusy] = useState(false);
  const rows: MediaRow[] = Form.useWatch(name, form) ?? [];
  const frames = rows.filter((m) => m.media_role === "spin");
  const replace = (spin: MediaRow[]) =>
    form.setFieldValue(name, [
      ...(form.getFieldValue(name) ?? []).filter((m: MediaRow) => m.media_role !== "spin"),
      ...spin,
    ]);
  return (
    <Card size="small" title={t("360° view")}>
      <Flex vertical gap={8}>
        <Typography.Text type="secondary">
          {frames.length
            ? frames.length < SPIN_MIN
              ? t("{n} photos. Add at least {min} for the 360° view to show.", { n: frames.length, min: SPIN_MIN })
              : t("{n} photos.", { n: frames.length })
            : t(
                "Upload {SPIN_MIN}–72 photos taken as the lens turns. They play in file-name order (01.jpg, 02.jpg …).",
                { SPIN_MIN },
              )}
        </Typography.Text>
        {frames.length > 0 && (
          <Flex gap={4} wrap aria-label={t("360° frames in order")}>
            {frames.map((m, i) => (
              <img
                key={i}
                src={imageSrc(m.media_url)}
                alt={t("Photo {n}", { n: i + 1 })}
                style={{ width: 40, height: 40, objectFit: "cover", borderRadius: 4 }}
              />
            ))}
          </Flex>
        )}
        <Flex gap={8} wrap>
          <Upload
            accept="image/jpeg,image/png,image/webp"
            multiple
            showUploadList={false}
            beforeUpload={(file, list) => {
              if (file !== list[0]) return false; // one batch per selection
              setBusy(true);
              const ordered = [...list].sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
              Promise.all(ordered.map((f) => uploadImage(f)))
                .then((assets) => {
                  replace(assets.map((a) => ({ media_role: "spin", media_url: a.url, alt_text: "", alt_text_ar: "" })));
                  void message.success(
                    t("{length} frames uploaded. Save the shade to publish them.", { length: assets.length }),
                  );
                })
                .catch((e: Error) => void message.error(e.message))
                .finally(() => setBusy(false));
              return false;
            }}
          >
            <Button loading={busy} icon={<PlusOutlined aria-hidden />}>
              {frames.length ? t("Replace frames") : t("Upload frames")}
            </Button>
          </Upload>
          {frames.length > 0 && (
            <Button danger icon={<DeleteOutlined aria-hidden />} onClick={() => replace([])}>
              {t("Remove 360° view")}
            </Button>
          )}
        </Flex>
      </Flex>
    </Card>
  );
}

/** Photos for a product or a shade: what they show, the image, and alt text for screen readers. */
function MediaList({ name, form, spin = false }: { name: string; form: FormInstance; spin?: boolean }) {
  return (
    <Form.List name={name}>
      {(fields, { add, remove }) => (
        <Flex vertical gap={8}>
          {fields
            .filter((field) => form.getFieldValue([name, field.name, "media_role"]) !== "spin")
            .map((field) => (
              <Card key={field.key} size="small">
                <Flex gap={12} wrap align="flex-start">
                  <Form.Item noStyle shouldUpdate>
                    {() => {
                      const url = form.getFieldValue([name, field.name, "media_url"]);
                      return url ? (
                        <img
                          src={imageSrc(url)}
                          alt=""
                          style={{ width: 88, height: 88, objectFit: "cover", borderRadius: 4 }}
                        />
                      ) : null;
                    }}
                  </Form.Item>
                  <Flex vertical style={{ flex: 1, minWidth: 220 }}>
                    <Flex gap={8} wrap>
                      <Form.Item name={[field.name, "media_role"]} label={t("Shows")} style={{ minWidth: 170 }}>
                        <Select options={ROLES} />
                      </Form.Item>
                      <Form.Item
                        name={[field.name, "media_url"]}
                        label={t("Image")}
                        rules={[{ required: true, message: t("Upload or paste an image.") }]}
                        style={{ flex: 1, minWidth: 200 }}
                      >
                        <Input dir="ltr" />
                      </Form.Item>
                    </Flex>
                    <Flex gap={8} wrap>
                      <Form.Item
                        name={[field.name, "alt_text"]}
                        label={t("Description (English)")}
                        style={{ flex: 1, minWidth: 180 }}
                      >
                        <Input maxLength={200} />
                      </Form.Item>
                      <Form.Item
                        name={[field.name, "alt_text_ar"]}
                        label={t("Description (Arabic)")}
                        style={{ flex: 1, minWidth: 180 }}
                      >
                        <Input maxLength={200} dir="rtl" lang="ar" />
                      </Form.Item>
                    </Flex>
                    <Form.Item noStyle shouldUpdate>
                      {() =>
                        ["eye_closeup", "model"].includes(form.getFieldValue([name, field.name, "media_role"])) && (
                          <Form.Item name={[field.name, "dark_eyes"]} valuePropName="checked">
                            <Checkbox>{t("Shot on dark brown eyes (the shop says so under this photo)")}</Checkbox>
                          </Form.Item>
                        )
                      }
                    </Form.Item>
                    <Flex gap={8}>
                      <ImageUpload
                        label={t("Upload")}
                        onUploaded={(url) => form.setFieldValue([name, field.name, "media_url"], url)}
                      />
                      <Button danger icon={<DeleteOutlined aria-hidden />} onClick={() => remove(field.name)}>
                        {t("Remove")}
                      </Button>
                    </Flex>
                  </Flex>
                </Flex>
              </Card>
            ))}
          <Button
            type="dashed"
            icon={<PlusOutlined aria-hidden />}
            onClick={() => add({ media_role: "packshot", media_url: "", alt_text: "", alt_text_ar: "" })}
          >
            {t("Add photo")}
          </Button>
          {spin && <SpinFrames name={name} form={form} />}
        </Flex>
      )}
    </Form.List>
  );
}

export function ProductEditor() {
  const { id = "new" } = useParams();
  const isNew = id === "new";
  const can = useCan();
  const [params, setParams] = useSearchParams();
  const tab = isNew ? "details" : (params.get("tab") ?? "details");
  const setup = useSetup();
  const product = useQuery({
    queryKey: ["product", id],
    queryFn: () =>
      unwrap(client.GET("/api/v1/admin/products/{product_id}", { params: { path: { product_id: Number(id) } } })),
    enabled: !isNew,
  });

  const crumbs = (
    <Breadcrumb
      style={{ marginBottom: 12 }}
      items={[
        { title: <Link to="/catalog/products">{t("Products")}</Link> },
        { title: isNew ? t("New product") : (product.data?.product_name ?? id) },
      ]}
    />
  );
  if (isNew && !can("catalog.update"))
    return (
      <>
        {crumbs}
        <NoAccess />
      </>
    );
  const failed = product.error ?? setup.error;
  if (failed)
    return (
      <>
        {crumbs}
        <ErrorState page error={failed} />
      </>
    );
  if (!setup.data || (!isNew && !product.data))
    return (
      <>
        {crumbs}
        <Loading shape="form" />
      </>
    );

  const p = product.data;
  return (
    <>
      {crumbs}
      <Flex justify="space-between" align="center" wrap gap={12}>
        <Flex gap={8} align="center">
          <Typography.Title level={1} style={{ margin: 0 }}>
            {p?.product_name ?? t("New product")}
          </Typography.Title>
          {p && (
            <Tag color={PRODUCT_STATUS[p.product_status ?? "draft"][1]}>
              {PRODUCT_STATUS[p.product_status ?? "draft"][0]}
            </Tag>
          )}
        </Flex>
        {p?.product_status === "active" && (
          <Button
            icon={<ExportOutlined aria-hidden />}
            href={`${SHOP}/en/p/${p.product_slug}`}
            target="_blank"
            rel="noopener"
          >
            {t("View on site")}
          </Button>
        )}
      </Flex>
      <Guide product={p} step={tab} onStep={(step) => setParams({ tab: step }, { replace: true })} />
      {tab === "details" || !p ? (
        <Details product={p} setup={setup.data} />
      ) : tab === "shades" ? (
        <Shades product={p} setup={setup.data} />
      ) : tab === "skus" ? (
        <Skus product={p} />
      ) : (
        <GoLive product={p} onStep={(step) => setParams({ tab: step }, { replace: true })} />
      )}
    </>
  );
}

const STEPS = [
  { key: "details", title: t("Name and details"), hint: t("What it's called and how it's described") },
  { key: "shades", title: t("Shades and photos"), hint: t("Each colour with its photos") },
  { key: "skus", title: t("Powers and prices"), hint: t("Which powers and box sizes, and their prices") },
  { key: "live", title: t("Go live"), hint: t("Check it’s ready, then publish") },
];

/** Adding a product, step by step: each step shows a tick once done, and any step can be opened again. */
function Guide({ product: p, step, onStep }: { product?: Product; step: string; onStep: (step: string) => void }) {
  const done: Record<string, boolean> = {
    details: Boolean(p),
    shades: Boolean(p?.variants.some((v) => v.variant_status === "active")),
    skus: Boolean(p?.variants.some((v) => v.sku_count > 0)),
    live: p?.product_status === "active",
  };
  const current = Math.max(
    0,
    STEPS.findIndex((s) => s.key === step),
  );
  const next = STEPS[current + 1];
  return (
    <nav aria-label={t("Steps to add a product")} style={{ margin: "20px 0 24px" }}>
      <Steps
        current={current}
        onChange={p ? (i) => onStep(STEPS[i].key) : undefined}
        items={STEPS.map((s, i) => ({
          title: s.title,
          content: s.hint,
          status: i === current ? "process" : done[s.key] ? "finish" : "wait",
          disabled: !p && i > 0,
        }))}
      />
      {p && next && (
        <Flex justify="flex-end" style={{ marginTop: 12 }}>
          <Button onClick={() => onStep(next.key)}>
            {t("Next: {step}", { step: next.title })} <ArrowRightOutlined aria-hidden className="flip" />
          </Button>
        </Flex>
      )}
    </nav>
  );
}

/** The last step: what's still missing (with a link to the step that fixes it), or the button to go live. */
function GoLive({ product: p, onStep }: { product: Product; onStep: (step: string) => void }) {
  const queryClient = useQueryClient();
  const can = useCan();
  const { message } = App.useApp();
  const status = useMutation({
    mutationFn: (product_status: Product["product_status"]) =>
      unwrap(
        client.PUT("/api/v1/admin/products/{product_id}", {
          params: { path: { product_id: p.id } },
          body: { ...p, product_status },
        }),
      ),
    onSuccess: (saved) => {
      queryClient.setQueryData(["product", String(saved.id)], saved);
      void queryClient.invalidateQueries({ queryKey: ["products"] });
      void message.success(
        saved.product_status === "active" ? t("It's on the website now.") : t("Taken off the website."),
      );
    },
  });
  const live = p.product_status === "active";
  return (
    <Card style={{ maxWidth: 760 }}>
      {status.error && (
        <Alert type="error" showIcon title={status.error.message} style={{ marginBottom: 16 }} role="alert" />
      )}
      {live ? (
        <Result
          status="success"
          title={t("It's on the website.")}
          subTitle={t("Customers can find it in the shop and buy it.")}
          extra={[
            <Button key="view" href={`${SHOP}/en/p/${p.product_slug}`} target="_blank" rel="noopener">
              {t("View on site")}
            </Button>,
            can("catalog.update") && (
              <Button key="off" danger loading={status.isPending} onClick={() => status.mutate("draft")}>
                {t("Take it off the website")}
              </Button>
            ),
          ]}
        />
      ) : p.publish_problems.length ? (
        <>
          <Typography.Title level={2} style={{ fontSize: 18, marginTop: 0 }}>
            {t("Almost there")}
          </Typography.Title>
          <Typography.Paragraph type="secondary">
            {t("Finish these, then come back to put it live:")}
          </Typography.Paragraph>
          <ul className="plain-list">
            {p.publish_problems.map((problem) => (
              <li key={problem}>{problem}</li>
            ))}
          </ul>
          <Flex gap={8} wrap style={{ marginTop: 16 }}>
            {STEPS.slice(0, 3).map((s) => (
              <Button key={s.key} onClick={() => onStep(s.key)}>
                {s.title}
              </Button>
            ))}
          </Flex>
        </>
      ) : (
        <Result
          status="info"
          title={t("Everything is ready")}
          subTitle={t("Put it on the website when you're happy. You can take it off again at any time.")}
          extra={
            can("catalog.update") && (
              <Button type="primary" size="large" loading={status.isPending} onClick={() => status.mutate("active")}>
                {t("Put it on the website")}
              </Button>
            )
          }
        />
      )}
    </Card>
  );
}

function Details({ product, setup }: { product?: Product; setup: Schemas["Setup"] }) {
  const can = useCan();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { message } = App.useApp();
  const [form] = Form.useForm<Product>();
  const [, setDirty] = useUnsaved();
  const [addingBrand, setAddingBrand] = useState(false);
  const attributes = setup.attributes.filter((a) => a.attribute_scope === "product");
  const save = useMutation({
    mutationFn: (body: Product) =>
      product
        ? unwrap(
            client.PUT("/api/v1/admin/products/{product_id}", { params: { path: { product_id: product.id } }, body }),
          )
        : unwrap(client.POST("/api/v1/admin/products", { body })),
    onSuccess: (saved) => {
      queryClient.setQueryData(["product", String(saved.id)], saved);
      void queryClient.invalidateQueries({ queryKey: ["products"] });
      setDirty(false);
      void message.success(product ? t("Product saved.") : t("Product created as a draft. Add its shades next."));
      if (!product) navigate(`/catalog/products/${saved.id}?tab=shades`, { replace: true });
    },
    onError: (error) => fieldErrors(form, error),
  });

  return (
    <Form<Product>
      form={form}
      layout="vertical"
      disabled={!can("catalog.update")}
      initialValues={
        product ?? {
          product_status: "draft",
          attributes: {},
          media: [],
          category_id: setup.categories[0]?.id,
          brand_id: setup.brands[0]?.id,
        }
      }
      onValuesChange={() => setDirty(true)}
      onFinish={(values) => save.mutate(values)}
      scrollToFirstError
    >
      {save.error && (
        <Alert type="error" showIcon title={save.error.message} style={{ marginBottom: 12 }} role="alert" />
      )}
      {product && product.publish_problems.length > 0 && (
        <Alert
          type="info"
          showIcon
          style={{ marginBottom: 12 }}
          title={t("Before it can go live")}
          description={
            <ul style={{ margin: 0, paddingInlineStart: 18 }}>
              {product.publish_problems.map((t) => (
                <li key={t}>{t}</li>
              ))}
            </ul>
          }
        />
      )}
      <Row gutter={16}>
        <Col xs={24} lg={16}>
          <Card title={t("Names and descriptions")} style={{ marginBottom: 16 }}>
            <Row gutter={12}>
              <Col xs={24} md={12}>
                <Form.Item
                  name="product_name"
                  label={t("Name (English)")}
                  rules={[{ required: true, message: t("Name the product.") }]}
                >
                  <Input maxLength={150} />
                </Form.Item>
              </Col>
              <Col xs={24} md={12}>
                <Form.Item name="product_name_ar" label={t("Name (Arabic)")}>
                  <Input maxLength={150} dir="rtl" lang="ar" />
                </Form.Item>
              </Col>
              <Col xs={24} md={12}>
                <Form.Item
                  name="short_description"
                  label={t("Short description (English)")}
                  extra={t("Shown on cards and in search results.")}
                >
                  <Input.TextArea maxLength={300} showCount autoSize={{ minRows: 2 }} />
                </Form.Item>
              </Col>
              <Col xs={24} md={12}>
                <Form.Item name="short_description_ar" label={t("Short description (Arabic)")}>
                  <Input.TextArea maxLength={300} showCount autoSize={{ minRows: 2 }} dir="rtl" lang="ar" />
                </Form.Item>
              </Col>
              <Col xs={24} md={12}>
                <Form.Item name="long_description" label={t("Full description (English)")}>
                  <Input.TextArea autoSize={{ minRows: 4 }} />
                </Form.Item>
              </Col>
              <Col xs={24} md={12}>
                <Form.Item name="long_description_ar" label={t("Full description (Arabic)")}>
                  <Input.TextArea autoSize={{ minRows: 4 }} dir="rtl" lang="ar" />
                </Form.Item>
              </Col>
            </Row>
          </Card>
          <Card title={t("Lens details")} style={{ marginBottom: 16 }}>
            <Row gutter={12}>
              {attributes.map((a) => (
                <Col key={a.attribute_code} xs={24} md={12}>
                  <AttributeItem
                    attribute={a}
                    name={["attributes", a.attribute_code]}
                    required={setup.rules.some(
                      (r) => r.attribute__attribute_code === a.attribute_code && r.is_required,
                    )}
                  />
                </Col>
              ))}
            </Row>
          </Card>
          <Card
            title={t("Photos for every shade")}
            extra={<Typography.Text type="secondary">{t("E.g. the box")}</Typography.Text>}
          >
            <MediaList name="media" form={form} />
          </Card>
        </Col>
        <Col xs={24} lg={8}>
          <Card title={t("Publishing")}>
            <Form.Item
              name="product_status"
              label={t("Status")}
              extra={t("Live products are on the website and the app.")}
            >
              <Radio.Group
                optionType="button"
                options={Object.entries(PRODUCT_STATUS).map(([value, [label]]) => ({ value, label }))}
              />
            </Form.Item>
            <Form.Item
              name="product_slug"
              label={t("Address")}
              extra={t("The product's link, e.g. puralenses-honey-glow.")}
              rules={[
                {
                  required: true,
                  pattern: /^[a-z0-9]+(-[a-z0-9]+)*$/,
                  message: t("Lowercase words joined by dashes."),
                },
              ]}
            >
              <Input prefix="/p/" maxLength={170} />
            </Form.Item>
            <Form.Item name="category_id" label={t("Category")}>
              <Select options={setup.categories.map((c) => ({ value: c.id, label: String(c.category_name) }))} />
            </Form.Item>
            <Form.Item
              name="brand_id"
              label={t("Brand")}
              extra={
                can("catalog.update") && (
                  <Button type="link" size="small" style={{ paddingInline: 0 }} onClick={() => setAddingBrand(true)}>
                    {t("Not in the list? Add a brand")}
                  </Button>
                )
              }
            >
              <Select options={setup.brands.map((b) => ({ value: b.id, label: String(b.brand_name) }))} />
            </Form.Item>
            {addingBrand && (
              <BrandModal
                brand={null}
                onClose={() => setAddingBrand(false)}
                onSaved={(b) => form.setFieldValue("brand_id", b.id)}
              />
            )}
            <Button type="primary" htmlType="submit" block loading={save.isPending}>
              {product ? t("Save") : t("Create draft")}
            </Button>
          </Card>
        </Col>
      </Row>
    </Form>
  );
}

function Shades({ product, setup }: { product: Product; setup: Schemas["Setup"] }) {
  const can = useCan();
  const [editing, setEditing] = useState<Variant | "new" | null>(null);
  const colours = setup.attributes.find((a) => a.attribute_code === "lens_color")?.options ?? [];
  return (
    <>
      <Flex justify="space-between" align="center" style={{ marginBottom: 12 }}>
        <Typography.Text type="secondary">{t("Each shade has its own colour, family and photos.")}</Typography.Text>
        {can("catalog.update") && (
          <Button type="primary" icon={<PlusOutlined aria-hidden />} onClick={() => setEditing("new")}>
            {t("Add shade")}
          </Button>
        )}
      </Flex>
      <Row gutter={[12, 12]}>
        {product.variants.map((v) => {
          const hex = colours.find((o) => o.option_code === v.attributes?.lens_color)?.color_hex;
          return (
            <Col key={v.variant_code} xs={24} sm={12} lg={8}>
              <Card size="small" hoverable onClick={() => can("catalog.update") && setEditing(v)}>
                <Flex gap={12} align="center">
                  <span
                    aria-hidden
                    style={{
                      width: 36,
                      height: 36,
                      borderRadius: "50%",
                      background: hex || "#ddd",
                      border: "1px solid #E6E2E3",
                    }}
                  />
                  <Flex vertical style={{ flex: 1 }}>
                    <Button
                      type="link"
                      style={{ padding: 0, height: "auto", justifyContent: "flex-start" }}
                      onClick={() => setEditing(v)}
                      disabled={!can("catalog.update")}
                    >
                      {v.variant_name}
                    </Button>
                    <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                      {v.variant_code} · {v.sku_count} SKUs
                    </Typography.Text>
                  </Flex>
                  {v.variant_status === "inactive" && <Tag>{t("Off")}</Tag>}
                </Flex>
              </Card>
            </Col>
          );
        })}
      </Row>
      {editing && (
        <ShadeDrawer
          product={product}
          setup={setup}
          variant={editing === "new" ? null : editing}
          onClose={() => setEditing(null)}
        />
      )}
    </>
  );
}

function ShadeDrawer({
  product,
  setup,
  variant,
  onClose,
}: {
  product: Product;
  setup: Schemas["Setup"];
  variant: Variant | null;
  onClose: () => void;
}) {
  const [form] = Form.useForm<Variant>();
  const queryClient = useQueryClient();
  const { message } = App.useApp();
  const save = useMutation({
    mutationFn: (body: Variant) =>
      variant
        ? unwrap(
            client.PUT("/api/v1/admin/variants/{variant_code}", {
              params: { path: { variant_code: variant.variant_code ?? "" } },
              body,
            }),
          )
        : unwrap(
            client.POST("/api/v1/admin/products/{product_id}/variants", {
              params: { path: { product_id: product.id } },
              body,
            }),
          ),
    onSuccess: (saved) => {
      void queryClient.invalidateQueries({ queryKey: ["product", String(product.id)] });
      void message.success(t("{name} saved.", { name: saved.variant_name }));
      onClose();
    },
    onError: (error) => fieldErrors(form, error),
  });
  return (
    <Drawer
      open
      size="large"
      title={variant ? variant.variant_name : t("New shade")}
      onClose={onClose}
      footer={
        <Flex justify="flex-end">
          <Button type="primary" loading={save.isPending} onClick={() => form.submit()}>
            {t("Save shade")}
          </Button>
        </Flex>
      }
    >
      {save.error && (
        <Alert type="error" showIcon title={save.error.message} style={{ marginBottom: 12 }} role="alert" />
      )}
      <Form<Variant>
        form={form}
        layout="vertical"
        initialValues={
          variant ?? { variant_status: "active", sort_order: product.variants.length, attributes: {}, media: [] }
        }
        onFinish={(values) => save.mutate(values)}
      >
        <Form.Item
          name="variant_code"
          label={t("Shade code")}
          extra={
            variant ? t("Can't be changed: stock and orders use it.") : t("Product code + shade, e.g. PRZ-HGL-HONEY.")
          }
          rules={[{ required: true, message: t("Give the shade a code.") }]}
          normalize={(v: string) => v.toUpperCase()}
        >
          <Input disabled={!!variant} maxLength={40} />
        </Form.Item>
        <Row gutter={12}>
          <Col span={12}>
            <Form.Item
              name="variant_name"
              label={t("Name (English)")}
              rules={[{ required: true, message: t("Name the shade.") }]}
            >
              <Input maxLength={120} />
            </Form.Item>
          </Col>
          <Col span={12}>
            <Form.Item name="variant_name_ar" label={t("Name (Arabic)")}>
              <Input maxLength={120} dir="rtl" lang="ar" />
            </Form.Item>
          </Col>
        </Row>
        <Row gutter={12}>
          {setup.attributes
            .filter((a) => a.attribute_scope === "variant")
            .map((a) => (
              <Col key={a.attribute_code} span={12}>
                <AttributeItem attribute={a} name={["attributes", a.attribute_code]} required />
              </Col>
            ))}
        </Row>
        <Flex gap={12}>
          <Form.Item name="sort_order" label={t("Order")} extra={t("Lower shows first.")}>
            <InputNumber min={0} max={999} />
          </Form.Item>
          <Form.Item
            name="variant_status"
            label={t("On sale")}
            getValueProps={(v) => ({ checked: v === "active" })}
            normalize={(on: boolean) => (on ? "active" : "inactive")}
            valuePropName="checked"
          >
            <Switch />
          </Form.Item>
        </Flex>
        <Typography.Title level={2} style={{ fontSize: 15 }}>
          {t("Photos of this shade")}
        </Typography.Title>
        <MediaList name="media" form={form} spin />
      </Form>
    </Drawer>
  );
}

function Skus({ product }: { product: Product }) {
  const can = useCan();
  const editable = can("catalog.update");
  const queryClient = useQueryClient();
  const { message } = App.useApp();
  const [shade, setShade] = useState<string>("");
  const [selected, setSelected] = useState<string[]>([]);
  const [generating, setGenerating] = useState(false);
  const [price, setPrice] = useState<string | null>(null);
  const skus = useQuery({
    queryKey: ["skus", product.id],
    queryFn: () =>
      unwrap(client.GET("/api/v1/admin/products/{product_id}/skus", { params: { path: { product_id: product.id } } })),
  });
  const rows = useMemo(() => (skus.data ?? []).filter((s) => !shade || s.variant_code === shade), [skus.data, shade]);
  const bulk = useMutation({
    mutationFn: (changes: {
      price_amount?: string;
      compare_at_amount?: string | null;
      sku_status?: "active" | "inactive";
    }) => unwrap(client.PATCH("/api/v1/admin/skus", { body: { sku_codes: selected, ...changes } })),
    onSuccess: (r) => {
      void queryClient.invalidateQueries({ queryKey: ["skus", product.id] });
      void message.success(t("{updated} items updated.", { updated: r.updated }));
    },
    onError: (error) => void message.error(error.message),
  });

  return (
    <>
      <Flex justify="space-between" wrap gap={8} style={{ marginBottom: 12 }}>
        <Select
          aria-label={t("Shade")}
          value={shade}
          onChange={setShade}
          style={{ width: 220 }}
          options={[
            { value: "", label: t("All shades") },
            ...product.variants.map((v) => ({ value: v.variant_code ?? "", label: v.variant_name })),
          ]}
        />
        {editable && (
          <Button
            type="primary"
            icon={<PlusOutlined aria-hidden />}
            disabled={!product.variants.length}
            onClick={() => setGenerating(true)}
          >
            {t("Add powers and box sizes")}
          </Button>
        )}
      </Flex>
      {editable && selected.length > 0 && (
        <Card size="small" style={{ marginBottom: 12 }}>
          <Flex wrap gap={8} align="center">
            <Typography.Text strong>{selected.length} selected</Typography.Text>
            <Space.Compact>
              <InputNumber
                aria-label={t("New price")}
                min="0"
                stringMode
                precision={2}
                suffix="QAR"
                value={price}
                onChange={setPrice}
              />
              <Button onClick={() => price && bulk.mutate({ price_amount: price })} disabled={!price}>
                {t("Set price")}
              </Button>
            </Space.Compact>
            <Button onClick={() => price && bulk.mutate({ compare_at_amount: price })} disabled={!price}>
              {t("Set as “was” price")}
            </Button>
            <Button onClick={() => bulk.mutate({ compare_at_amount: null })}>{t("Clear “was” price")}</Button>
            <Button onClick={() => bulk.mutate({ sku_status: "active" })}>{t("Turn on")}</Button>
            <Button onClick={() => bulk.mutate({ sku_status: "inactive" })}>{t("Turn off")}</Button>
          </Flex>
        </Card>
      )}
      {skus.error ? (
        <ErrorState error={skus.error} retry={() => skus.refetch()} />
      ) : (
        <div style={{ overflowX: "auto" }}>
          <Table<Sku>
            style={{ minWidth: 820 }}
            rowKey="sku_code"
            size="small"
            loading={skus.isPending}
            dataSource={rows}
            pagination={{ pageSize: 50, showSizeChanger: false, showTotal: (n) => t("{n} items", { n }) }}
            rowSelection={
              editable
                ? {
                    selectedRowKeys: selected,
                    onChange: (keys) => setSelected(keys as string[]),
                    getCheckboxProps: (s) => ({ "aria-label": t("Select {code}", { code: s.sku_code }) }),
                  }
                : undefined
            }
            locale={{ emptyText: t("No powers yet. Add the powers and box sizes this product is sold in.") }}
            columns={[
              { title: t("Shade"), dataIndex: "variant_name" },
              { title: t("Power"), className: "num", render: (_, s) => power(s.attributes.lens_power) },
              {
                title: t("Lenses per box"),
                align: "right",
                className: "num",
                render: (_, s) => s.attributes.pack_quantity ?? "—",
              },
              { title: t("Price"), dataIndex: "price_amount", align: "right", className: "num", render: money },
              {
                title: t("Was"),
                dataIndex: "compare_at_amount",
                align: "right",
                className: "num",
                render: (v) => (v ? money(v) : "—"),
              },
              { title: t("On hand"), dataIndex: "on_hand", align: "right", className: "num" },
              { title: t("Available"), dataIndex: "available", align: "right", className: "num" },
              {
                title: t("Status"),
                render: (_, s) =>
                  s.sku_status === "active" ? <Tag color="success">{t("On sale")}</Tag> : <Tag>{t("Off")}</Tag>,
              },
              {
                title: t("Item code"),
                dataIndex: "sku_code",
                render: (c) => <span style={{ fontSize: 12 }}>{c}</span>,
              },
            ]}
          />
        </div>
      )}
      {generating && <GenerateModal product={product} onClose={() => setGenerating(false)} />}
    </>
  );
}

type GenerateValues = Schemas["GenerateInputRequest"];

function GenerateModal({ product, onClose }: { product: Product; onClose: () => void }) {
  const [form] = Form.useForm<GenerateValues>();
  const queryClient = useQueryClient();
  const { message } = App.useApp();
  const generate = useMutation({
    mutationFn: (body: GenerateValues) =>
      unwrap(
        client.POST("/api/v1/admin/products/{product_id}/skus/generate", {
          params: { path: { product_id: product.id } },
          body,
        }),
      ),
    onSuccess: (r) => {
      void queryClient.invalidateQueries({ queryKey: ["skus", product.id] });
      void queryClient.invalidateQueries({ queryKey: ["product", String(product.id)] });
      void message.success(
        r.already_there
          ? t("{created} items created. {existing} were already there and weren't changed.", {
              created: r.created,
              existing: r.already_there,
            })
          : t("{created} items created.", { created: r.created }),
      );
      onClose();
    },
    onError: (error) => fieldErrors(form, error),
  });
  const values = Form.useWatch([], form);
  const count =
    values?.variant_codes && values.power_from !== undefined && values.power_to !== undefined && values.power_step
      ? values.variant_codes.length *
        (Math.floor(Math.abs(Number(values.power_from) - Number(values.power_to)) / Number(values.power_step) + 1e-9) +
          1) *
        (values.pack_quantities?.length ?? 0)
      : 0;

  return (
    <Modal
      open
      title={t("Add powers and box sizes")}
      okText={count ? t("Create up to {count} items", { count }) : t("Create items")}
      confirmLoading={generate.isPending}
      onCancel={onClose}
      onOk={() => form.submit()}
      width={640}
      destroyOnHidden
    >
      <Typography.Paragraph type="secondary">
        Every shade × power × box size. SKUs that already exist keep their price and stock; new ones start with no
        stock.
      </Typography.Paragraph>
      {generate.error && !Object.keys(generate.error.fields).length && (
        <Alert type="error" showIcon title={generate.error.message} style={{ marginBottom: 12 }} role="alert" />
      )}
      <Form<GenerateValues>
        form={form}
        layout="vertical"
        preserve={false}
        initialValues={{
          variant_codes: product.variants.map((v) => v.variant_code),
          power_from: "0",
          power_to: "-6",
          power_step: "0.25",
          pack_quantities: [product.attributes?.replacement_schedule === "daily" ? 10 : 2],
          base_curve: "8.6",
          lens_diameter: "14.2",
        }}
        onFinish={(v) => generate.mutate(v)}
      >
        <Form.Item
          name="variant_codes"
          label={t("Shades")}
          rules={[{ required: true, message: t("Pick at least one shade.") }]}
        >
          <Select
            mode="multiple"
            options={product.variants.map((v) => ({ value: v.variant_code ?? "", label: v.variant_name }))}
          />
        </Form.Item>
        <Flex gap={12} wrap>
          <Form.Item name="power_from" label={t("Power from")} rules={[{ required: true }]}>
            <InputNumber stringMode step="0.25" min="-20" max="20" />
          </Form.Item>
          <Form.Item name="power_to" label="to" rules={[{ required: true }]}>
            <InputNumber stringMode step="0.25" min="-20" max="20" />
          </Form.Item>
          <Form.Item name="power_step" label={t("in steps of")}>
            <Select
              options={[
                { value: "0.25", label: "0.25" },
                { value: "0.50", label: "0.50" },
              ]}
              style={{ width: 100 }}
            />
          </Form.Item>
        </Flex>
        <Form.Item
          name="pack_quantities"
          label={t("Lenses per box")}
          extra={t("Type a number and press Enter for each box size.")}
          rules={[{ required: true, message: t("Add at least one box size.") }]}

          normalize={(v: (string | number)[]) => v.map(Number).filter((n) => n > 0)}
        >
          <Select mode="tags" tokenSeparators={[","]} />
        </Form.Item>
        <Flex gap={12} wrap>
          <Form.Item name="price_amount" label={t("Price")} rules={[{ required: true, message: t("Set the price.") }]}>
            <InputNumber min="0" stringMode precision={2} suffix="QAR" />
          </Form.Item>
          <Form.Item name="compare_at_amount" label={t("“Was” price (optional)")} extra={t("Shows a sale.")}>
            <InputNumber min="0" stringMode precision={2} suffix="QAR" />
          </Form.Item>
        </Flex>
        <Flex gap={12} wrap>
          <Form.Item name="base_curve" label={t("Base curve (mm)")}>
            <InputNumber stringMode step="0.1" />
          </Form.Item>
          <Form.Item name="lens_diameter" label={t("Diameter (mm)")}>
            <InputNumber stringMode step="0.1" />
          </Form.Item>
        </Flex>
      </Form>
    </Modal>
  );
}
