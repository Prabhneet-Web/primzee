import {
  ArrowRightOutlined,
  DeleteOutlined,
  ExportOutlined,
  EyeInvisibleOutlined,
  PictureOutlined,
  PlusOutlined,
} from "@ant-design/icons";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Alert,
  App,
  Breadcrumb,
  Button,
  Card,
  Checkbox,
  Col,
  Collapse,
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
import { categoryName, itemLabel, money, useUnsaved } from "../format";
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
type Setup = Schemas["Setup"];

/** What staff call things, by kind of product: a lens has shades and powers, a frame has colours and sizes. */
const LENSES = {
  details: t("Lens details"),
  versions: t("Shades and photos"),
  versionsHint: t("Each colour with its photos"),
  items: t("Powers and prices"),
  itemsHint: t("Which powers and box sizes, and their prices"),
  version: t("Shade"),
  allVersions: t("All shades"),
  addVersion: t("Add shade"),
  newVersion: t("New shade"),
  saveVersion: t("Save shade"),
  versionIntro: t("Each shade has its own colour, family and photos."),
  versionCode: t("Shade code"),
  versionCodeHint: t("Product code + shade, e.g. PRZ-HGL-HONEY."),
  versionPhotos: t("Photos of this shade"),
  sharedPhotos: t("Photos for every shade"),
  item: t("Power"),
  addItems: t("Add powers and box sizes"),
  noItems: t("No powers yet. Add the powers and box sizes this product is sold in."),
  created: t("Product created as a draft. Add its shades next."),
  photos: [
    { value: "packshot", label: t("Box photo") },
    { value: "eye_closeup", label: t("Eye close-up") },
    { value: "model", label: t("Model wearing it") },
    { value: "gallery", label: t("Gallery") },
  ],
};
type Words = typeof LENSES;
const GLASSES: Words = {
  details: t("Frame details"),
  versions: t("Frame colours and photos"),
  versionsHint: t("Each frame colour with its photos"),
  items: t("Sizes and prices"),
  itemsHint: t("Each size of the frame, and its price"),
  version: t("Frame colour"),
  allVersions: t("All frame colours"),
  addVersion: t("Add frame colour"),
  newVersion: t("New frame colour"),
  saveVersion: t("Save frame colour"),
  versionIntro: t("Name each frame colour yourself, e.g. Black or Tortoise. Shoppers pick it by its first photo."),
  versionCode: t("Frame colour code"),
  versionCodeHint: t("Product code + colour, e.g. PRZ-DOHA-BLACK."),
  versionPhotos: t("Photos of this frame colour"),
  sharedPhotos: t("Photos for every frame colour"),
  item: t("Size"),
  addItems: t("Add sizes"),
  noItems: t("No sizes yet. Add the sizes this frame is sold in."),
  created: t("Product created as a draft. Add its frame colours next."),
  photos: [
    { value: "packshot", label: t("Front") },
    { value: "model", label: t("Model wearing it") },
    { value: "gallery", label: t("Side or detail") },
  ],
};
const GENERAL: Words = {
  details: t("Product details"),
  versions: t("Versions and photos"),
  versionsHint: t("Often just one, with its photos"),
  items: t("Items and prices"),
  itemsHint: t("What it's sold as, and the price of each"),
  version: t("Version"),
  allVersions: t("All versions"),
  addVersion: t("Add version"),
  newVersion: t("New version"),
  saveVersion: t("Save version"),
  versionIntro: t("Most products have one version. Add more only if shoppers choose between them."),
  versionCode: t("Version code"),
  versionCodeHint: t("Product code + version, e.g. PRZ-WISPY-BLACK."),
  versionPhotos: t("Photos of this version"),
  sharedPhotos: t("Photos for every version"),
  item: t("Item"),
  addItems: t("Add items"),
  noItems: t("No items yet. Add what this product is sold as."),
  created: t("Product created as a draft. Add its version next."),
  photos: [
    { value: "packshot", label: t("Product photo") },
    { value: "model", label: t("Model wearing it") },
    { value: "gallery", label: t("Gallery") },
  ],
};
const LASHES: Words = {
  ...GENERAL,
  details: t("Lash details"),
  items: t("Lengths and prices"),
  itemsHint: t("Each length, curl and pack, and its price"),
  item: t("Curl and length"),
  addItems: t("Add lengths and curls"),
  noItems: t("No lengths yet. Add the lengths and curls this style is sold in."),
  photos: [
    { value: "packshot", label: t("Lash strip, flat") },
    { value: "eye_closeup", label: t("Eye wearing it") },
    { value: "model", label: t("Model wearing it") },
    { value: "gallery", label: t("Gallery") },
  ],
};
const WORDS: Record<string, Words> = { lenses: LENSES, glasses: GLASSES, lashes: LASHES, general: GENERAL };

/** A category's fields of one scope, each with whether it's needed to go live. The ones shoppers filter by or see
 *  beside the price come first; the rest are extras. */
function fieldsOf(setup: Setup, categoryId: number | undefined, scope: Attribute["attribute_scope"]) {
  return setup.attributes.flatMap((attribute) => {
    const rule = setup.rules.find(
      (r) => r.category_id === categoryId && r.attribute__attribute_code === attribute.attribute_code,
    );
    if (!rule || attribute.attribute_scope !== scope) return [];
    const required = Boolean(rule.is_required);
    return [{ attribute, required, main: required || Boolean(rule.filter_place) || Boolean(rule.is_highlight) }];
  });
}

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

const optionName = (o: { option_label: string; option_label_ar?: string }) =>
  (lang === "ar" && o.option_label_ar) || o.option_label;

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
  if (attribute.is_multiple)
    return (
      <Form.Item name={name} label={label} rules={rules} extra={t("Pick all that fit.")}>
        <Select
          mode="multiple"
          optionFilterProp="label"
          options={attribute.options.map((o) => ({ value: o.option_code, label: optionName(o) }))}
        />
      </Form.Item>
    );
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
          options={attribute.options.map((o) => ({ value: o.option_code, label: optionName(o) }))}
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
 * A 360° view: photos taken while the product turns, uploaded together and played in file-name order (name them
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
            : t("Upload {SPIN_MIN}–72 photos taken as it turns. They play in file-name order (01.jpg, 02.jpg …).", {
                SPIN_MIN,
              })}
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
                  void message.success(t("{length} photos uploaded. Save to publish them.", { length: assets.length }));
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
function MediaList({
  name,
  form,
  kind,
  spin = false,
}: {
  name: string;
  form: FormInstance;
  kind: string;
  spin?: boolean;
}) {
  return (
    <Form.List name={name}>
      {(fields, { add, remove }) => (
        <Flex vertical gap={8}>
          {/* 360° frames show under SpinFrames, but each needs a field: Save and useWatch only see rows with fields. */}
          {fields
            .filter((field) => form.getFieldValue([name, field.name, "media_role"]) === "spin")
            .map((field) => (
              <Form.Item key={field.key} name={field.name} noStyle />
            ))}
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
                        <Select options={WORDS[kind].photos} />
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
                        kind === "lenses" &&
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
  const category =
    setup.data.categories.find((c) => (p ? c.id === p.category_id : c.category_slug === params.get("category"))) ??
    (setup.data.categories.length === 1 ? setup.data.categories[0] : undefined);
  if (!category)
    return (
      <>
        {crumbs}
        <PickCategory categories={setup.data.categories} />
      </>
    );
  return (
    <>
      {crumbs}
      <Flex justify="space-between" align="center" wrap gap={12}>
        <Flex gap={8} align="center">
          <Typography.Title level={1} style={{ margin: 0 }}>
            {p?.product_name ?? t("New product")}
          </Typography.Title>
          <Tag>{categoryName(category)}</Tag>
          {p && (
            <Tag color={PRODUCT_STATUS[p.product_status ?? "draft"][1]}>
              {PRODUCT_STATUS[p.product_status ?? "draft"][0]}
            </Tag>
          )}
        </Flex>
        {p?.product_status === "active" && category.is_active && (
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
      {!category.is_active && (
        <Alert
          type="info"
          showIcon
          icon={<EyeInvisibleOutlined aria-hidden />}
          style={{ marginTop: 16 }}
          title={t("{name} is off: shoppers can't see this yet.", { name: categoryName(category) })}
          action={<Link to="/catalog/categories">{t("Categories")}</Link>}
        />
      )}
      <Guide
        product={p}
        kind={category.product_kind}
        step={tab}
        onStep={(step) => setParams({ tab: step }, { replace: true })}
      />
      {tab === "details" || !p ? (
        <Details key={category.id} product={p} setup={setup.data} category={category} />
      ) : tab === "shades" ? (
        <Shades product={p} setup={setup.data} kind={category.product_kind} />
      ) : tab === "skus" ? (
        <Skus product={p} setup={setup.data} kind={category.product_kind} />
      ) : (
        <GoLive product={p} category={category} onStep={(step) => setParams({ tab: step }, { replace: true })} />
      )}
    </>
  );
}

/** A new product starts with what it is: every later step asks only what that kind of product needs. */
function PickCategory({ categories }: { categories: Setup["categories"] }) {
  return (
    <>
      <Typography.Title level={1} style={{ marginTop: 0 }}>
        {t("What are you adding?")}
      </Typography.Title>
      <div className="warehouse-cards">
        {categories.map((c) => (
          <Link key={c.id} to={`/catalog/products/new?category=${c.category_slug}`} className="pick-card">
            {c.image_url ? (
              <img className="category__photo" src={imageSrc(c.image_url)} alt="" />
            ) : (
              <span className="category__photo" aria-hidden>
                <PictureOutlined />
              </span>
            )}
            <span>
              <strong>{categoryName(c)}</strong>
              <small>{c.is_active ? t("On in the shop") : t("Off, hidden from shoppers")}</small>
            </span>
          </Link>
        ))}
      </div>
    </>
  );
}

const steps = (kind: string) => [
  { key: "details", title: t("Name and details"), hint: t("What it's called and how it's described") },
  { key: "shades", title: WORDS[kind].versions, hint: WORDS[kind].versionsHint },
  { key: "skus", title: WORDS[kind].items, hint: WORDS[kind].itemsHint },
  { key: "live", title: t("Go live"), hint: t("Check it’s ready, then publish") },
];

/** Adding a product, step by step: each step shows a tick once done, and any step can be opened again. */
function Guide({
  product: p,
  kind,
  step,
  onStep,
}: {
  product?: Product;
  kind: string;
  step: string;
  onStep: (step: string) => void;
}) {
  const STEPS = steps(kind);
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
function GoLive({
  product: p,
  category,
  onStep,
}: {
  product: Product;
  category: Setup["categories"][number];
  onStep: (step: string) => void;
}) {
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
        saved.product_status !== "active"
          ? t("Taken off the website.")
          : category.is_active
            ? t("It's on the website now.")
            : t("It's live, and shows once the category is on."),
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
          title={category.is_active ? t("It's on the website.") : t("It's live, and waiting for its category.")}
          subTitle={
            category.is_active
              ? t("Customers can find it in the shop and buy it.")
              : t("Shoppers see it as soon as {name} is switched on in Categories.", { name: categoryName(category) })
          }
          extra={[
            category.is_active && (
              <Button key="view" href={`${SHOP}/en/p/${p.product_slug}`} target="_blank" rel="noopener">
                {t("View on site")}
              </Button>
            ),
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
            {steps(category.product_kind)
              .slice(0, 3)
              .map((s) => (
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

function Details({
  product,
  setup,
  category: start,
}: {
  product?: Product;
  setup: Setup;
  category: Setup["categories"][number];
}) {
  const can = useCan();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { message } = App.useApp();
  const [form] = Form.useForm<Product>();
  const [, setDirty] = useUnsaved();
  const [addingBrand, setAddingBrand] = useState(false);
  // Its category can still change while it has no items; its fields follow.
  const picked = Form.useWatch("category_id", form) ?? start.id;
  const category = setup.categories.find((c) => c.id === picked) ?? start;
  const kind = category.product_kind;
  const fields = fieldsOf(setup, category.id, "product");
  const hasItems = Boolean(product?.variants.some((v) => v.sku_count > 0));
  const inputs = (list: typeof fields) => (
    <Row gutter={12}>
      {list.map(({ attribute: a, required }) => (
        <Col key={a.attribute_code} xs={24} md={12}>
          <AttributeItem attribute={a} name={["attributes", a.attribute_code]} required={required} />
        </Col>
      ))}
    </Row>
  );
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
      void message.success(product ? t("Product saved.") : WORDS[kind].created);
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
          category_id: start.id,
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
          <Card title={WORDS[kind].details} style={{ marginBottom: 16 }}>
            {inputs(fields.filter((f) => f.main))}
            {fields.some((f) => !f.main) && (
              <Collapse
                ghost
                className="more-details"
                items={[
                  {
                    key: "more",
                    label: t("More details (optional)"),
                    forceRender: true, // saved with the rest even while folded
                    children: inputs(fields.filter((f) => !f.main)),
                  },
                ]}
              />
            )}
          </Card>
          <Card
            title={WORDS[kind].sharedPhotos}
            extra={<Typography.Text type="secondary">{t("E.g. the box")}</Typography.Text>}
          >
            <MediaList name="media" form={form} kind={kind} />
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
            <Form.Item
              name="category_id"
              label={t("Category")}
              extra={hasItems ? t("Can't be changed once the product has items.") : undefined}
            >
              <Select
                disabled={hasItems}
                options={setup.categories.map((c) => ({ value: c.id, label: categoryName(c) }))}
              />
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

function Shades({ product, setup, kind }: { product: Product; setup: Setup; kind: string }) {
  const words = WORDS[kind];
  const can = useCan();
  const [editing, setEditing] = useState<Variant | "new" | null>(null);
  const colours = setup.attributes.find((a) => a.attribute_code === "lens_color")?.options ?? [];
  return (
    <>
      <Flex justify="space-between" align="center" style={{ marginBottom: 12 }}>
        <Typography.Text type="secondary">{words.versionIntro}</Typography.Text>
        {can("catalog.update") && (
          <Button type="primary" icon={<PlusOutlined aria-hidden />} onClick={() => setEditing("new")}>
            {words.addVersion}
          </Button>
        )}
      </Flex>
      <Row gutter={[12, 12]}>
        {product.variants.map((v) => {
          const photo = kind !== "lenses" && v.media?.[0]?.media_url;
          const hex = colours.find((o) => o.option_code === v.attributes?.lens_color)?.color_hex;
          return (
            <Col key={v.variant_code} xs={24} sm={12} lg={8}>
              <Card size="small" hoverable onClick={() => can("catalog.update") && setEditing(v)}>
                <Flex gap={12} align="center">
                  {photo ? (
                    <img
                      src={imageSrc(photo)}
                      alt=""
                      style={{ width: 44, height: 44, objectFit: "cover", borderRadius: 4 }}
                    />
                  ) : (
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
                  )}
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
          fields={fieldsOf(setup, product.category_id, "variant")}
          kind={kind}
          variant={editing === "new" ? null : editing}
          onClose={() => setEditing(null)}
        />
      )}
    </>
  );
}

function ShadeDrawer({
  product,
  fields,
  kind,
  variant,
  onClose,
}: {
  product: Product;
  fields: ReturnType<typeof fieldsOf>;
  kind: string;
  variant: Variant | null;
  onClose: () => void;
}) {
  const words = WORDS[kind];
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
      title={variant ? variant.variant_name : words.newVersion}
      onClose={onClose}
      footer={
        <Flex justify="flex-end">
          <Button type="primary" loading={save.isPending} onClick={() => form.submit()}>
            {words.saveVersion}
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
          label={words.versionCode}
          extra={variant ? t("Can't be changed: stock and orders use it.") : words.versionCodeHint}
          rules={[{ required: true, message: t("Give it a code.") }]}
          normalize={(v: string) => v.toUpperCase()}
        >
          <Input disabled={!!variant} maxLength={40} />
        </Form.Item>
        <Row gutter={12}>
          <Col span={12}>
            <Form.Item
              name="variant_name"
              label={t("Name (English)")}
              rules={[{ required: true, message: t("Name it.") }]}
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
          {fields.map(({ attribute: a, required }) => (
            <Col key={a.attribute_code} span={12}>
              <AttributeItem attribute={a} name={["attributes", a.attribute_code]} required={required} />
            </Col>
          ))}
        </Row>
        <Flex gap={12}>
          <Form.Item name="sort_order" label={t("Position")} extra={t("Lower shows first.")}>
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
          {words.versionPhotos}
        </Typography.Title>
        <MediaList name="media" form={form} kind={kind} spin />
      </Form>
    </Drawer>
  );
}

function Skus({ product, setup, kind }: { product: Product; setup: Setup; kind: string }) {
  const words = WORDS[kind];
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
          aria-label={words.version}
          value={shade}
          onChange={setShade}
          style={{ width: 220 }}
          options={[
            { value: "", label: words.allVersions },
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
            {words.addItems}
          </Button>
        )}
      </Flex>
      {editable && selected.length > 0 && (
        <Card size="small" style={{ marginBottom: 12 }}>
          <Flex wrap gap={8} align="center">
            <Typography.Text strong>{t("{n} selected", { n: selected.length })}</Typography.Text>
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
            locale={{ emptyText: words.noItems }}
            columns={[
              { title: words.version, dataIndex: "variant_name" },
              { title: words.item, className: "num", render: (_, s) => itemLabel(s.item_label) },
              ...(kind === "lenses"
                ? [
                    {
                      title: t("Lenses per box"),
                      align: "right" as const,
                      className: "num",
                      render: (_: unknown, s: Sku) => s.attributes.pack_quantity ?? "—",
                    },
                  ]
                : []),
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
      {generating &&
        (kind === "lenses" ? (
          <GenerateModal product={product} onClose={() => setGenerating(false)} />
        ) : (
          <ItemsModal
            product={product}
            kind={kind}
            fields={fieldsOf(setup, product.category_id, "sku")}
            onClose={() => setGenerating(false)}
          />
        ))}
    </>
  );
}

/** After items are added: the lists refresh and a message says how many were new. */
function useItemsAdded(product: Product, onClose: () => void) {
  const queryClient = useQueryClient();
  const { message } = App.useApp();
  return (r: Schemas["Generated"]) => {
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
  };
}

type GenerateValues = Schemas["GenerateInputRequest"];

function GenerateModal({ product, onClose }: { product: Product; onClose: () => void }) {
  const [form] = Form.useForm<GenerateValues>();
  const added = useItemsAdded(product, onClose);
  const generate = useMutation({
    mutationFn: (body: GenerateValues) =>
      unwrap(
        client.POST("/api/v1/admin/products/{product_id}/skus/generate", {
          params: { path: { product_id: product.id } },
          body,
        }),
      ),
    onSuccess: added,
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

type ItemsValues = {
  variant_codes: string[];
  rows?: Record<string, string | number>[];
  lash_curl?: string[];
  lash_length?: (string | number)[];
  lash_pack?: (string | number)[];
  price_amount: string;
  compare_at_amount?: string | null;
};

/** The items of a product that isn't a lens. A frame gets one row per size, as printed inside it; lashes get every
 *  length × curl × pack ticked. */
function ItemsModal({
  product,
  kind,
  fields,
  onClose,
}: {
  product: Product;
  kind: string;
  fields: ReturnType<typeof fieldsOf>;
  onClose: () => void;
}) {
  const words = WORDS[kind];
  const [form] = Form.useForm<ItemsValues>();
  const curls = fields.find((f) => f.attribute.attribute_code === "lash_curl")?.attribute.options ?? [];
  const items = (v: ItemsValues) =>
    kind === "lashes"
      ? (v.lash_curl ?? []).flatMap((lash_curl) =>
          (v.lash_length ?? []).flatMap((lash_length) =>
            (v.lash_pack ?? []).map((lash_pack) => ({ lash_curl, lash_length, lash_pack })),
          ),
        )
      : (v.rows ?? []);
  const add = useMutation({
    mutationFn: (v: ItemsValues) =>
      unwrap(
        client.POST("/api/v1/admin/products/{product_id}/items", {
          params: { path: { product_id: product.id } },
          body: {
            variant_codes: v.variant_codes,
            items: items(v),
            price_amount: v.price_amount,
            compare_at_amount: v.compare_at_amount,
          },
        }),
      ),
    onSuccess: useItemsAdded(product, onClose),
  });
  const values = Form.useWatch([], form);
  const count = values ? items(values).length * (values.variant_codes?.length ?? 0) : 0;
  const numbers = (v: (string | number)[]) => v.map(Number).filter((n) => n > 0);
  return (
    <Modal
      open
      title={words.addItems}
      okText={count ? t("Create up to {count} items", { count }) : t("Create items")}
      confirmLoading={add.isPending}
      onCancel={onClose}
      onOk={() => form.submit()}
      width={640}
      destroyOnHidden
    >
      <Typography.Paragraph type="secondary">
        {t("Items already there keep their price and stock. New ones start with no stock.")}
      </Typography.Paragraph>
      {add.error && <Alert type="error" showIcon title={add.error.message} style={{ marginBottom: 12 }} role="alert" />}
      <Form<ItemsValues>
        form={form}
        layout="vertical"
        preserve={false}
        initialValues={{ variant_codes: product.variants.map((v) => v.variant_code), rows: [{}], lash_pack: [1] }}
        onFinish={(v) => add.mutate(v)}
      >
        {product.variants.length > 1 ? (
          <Form.Item
            name="variant_codes"
            label={words.version}
            rules={[{ required: true, message: t("Pick at least one.") }]}
          >
            <Select
              mode="multiple"
              options={product.variants.map((v) => ({ value: v.variant_code ?? "", label: v.variant_name }))}
            />
          </Form.Item>
        ) : (
          <Form.Item name="variant_codes" hidden>
            <Select mode="multiple" />
          </Form.Item>
        )}
        {kind === "lashes" ? (
          <>
            <Form.Item
              name="lash_curl"
              label={t("Curls")}
              rules={[{ required: true, message: t("Pick at least one.") }]}
            >
              <Select mode="multiple" options={curls.map((o) => ({ value: o.option_code, label: optionName(o) }))} />
            </Form.Item>
            <Form.Item
              name="lash_length"
              label={t("Lengths (mm)")}
              extra={t("Type each length and press Enter: 10, 12, 14.")}
              rules={[{ required: true, message: t("Add at least one length.") }]}
              normalize={numbers}
            >
              <Select mode="tags" tokenSeparators={[",", " "]} />
            </Form.Item>
            <Form.Item
              name="lash_pack"
              label={t("Pairs per pack")}
              extra={t("Type a number and press Enter for each pack size.")}
              rules={[{ required: true, message: t("Add at least one pack size.") }]}
              normalize={numbers}
            >
              <Select mode="tags" tokenSeparators={[",", " "]} />
            </Form.Item>
          </>
        ) : (
          <Form.List name="rows">
            {(rows, { add: addRow, remove }) => (
              <Flex vertical gap={12} style={{ marginBottom: 16 }}>
                {rows.map((row, i) => (
                  <Card
                    key={row.key}
                    size="small"
                    title={`${words.item} ${i + 1}`}
                    extra={
                      rows.length > 1 && (
                        <Button
                          type="text"
                          danger
                          icon={<DeleteOutlined aria-hidden />}
                          aria-label={t("Remove {name}", { name: `${words.item} ${i + 1}` })}
                          onClick={() => remove(row.name)}
                        />
                      )
                    }
                  >
                    <Row gutter={12}>
                      {[...fields]
                        .sort((a, b) => Number(b.required) - Number(a.required))
                        .map(({ attribute: a, required }) => (
                          <Col key={a.attribute_code} xs={12} sm={8}>
                            <AttributeItem attribute={a} name={[row.name, a.attribute_code]} required={required} />
                          </Col>
                        ))}
                    </Row>
                  </Card>
                ))}
                <Button type="dashed" icon={<PlusOutlined aria-hidden />} onClick={() => addRow({})}>
                  {t("Add another")}
                </Button>
              </Flex>
            )}
          </Form.List>
        )}
        <Flex gap={12} wrap>
          <Form.Item name="price_amount" label={t("Price")} rules={[{ required: true, message: t("Set the price.") }]}>
            <InputNumber min="0" stringMode precision={2} suffix="QAR" />
          </Form.Item>
          <Form.Item name="compare_at_amount" label={t("“Was” price (optional)")} extra={t("Shows a sale.")}>
            <InputNumber min="0" stringMode precision={2} suffix="QAR" />
          </Form.Item>
        </Flex>
      </Form>
    </Modal>
  );
}
