import { PlusOutlined } from "@ant-design/icons";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Alert,
  App,
  Button,
  ColorPicker,
  Drawer,
  Flex,
  Form,
  Input,
  InputNumber,
  Result,
  Table,
  Tabs,
  Typography,
} from "antd";
import { useState } from "react";
import { useSearchParams } from "react-router";

import { client, unwrap, type Schemas } from "../api";
import { useCan } from "../auth";
import { DeleteButton } from "../format";
import { ImageUpload } from "./Media";
import { imageSrc } from "./Products";
import { lang, t } from "../i18n";
import { Loading } from "../loading";

type Option = Schemas["AdminOption"];

// Which choices have shop copy and photos (families and wear types are shop sections), and which a colour.
const WITH_SECTION_COPY = new Set(["color_family", "replacement_schedule"]);
const WITH_COLOUR = new Set(["color_family", "lens_color"]);

/** The lists products choose from: colour families, shade colours, daily/monthly, effects, badges, materials. */
export function Options() {
  const can = useCan();
  const [params, setParams] = useSearchParams();
  const [editing, setEditing] = useState<Option | "new" | null>(null);
  const setup = useQuery({
    queryKey: ["catalog-setup"],
    queryFn: () => unwrap(client.GET("/api/v1/admin/catalog/setup")),
  });
  if (setup.error)
    return (
      <Result
        status="error"
        title={setup.error.message}
        extra={<Button onClick={() => setup.refetch()}>{t("Retry")}</Button>}
      />
    );
  if (!setup.data) return <Loading shape="table" />;
  const lists = setup.data.attributes.filter((a) => a.data_type === "option");
  const onBrands = params.get("list") === "brands";
  const onCategories = params.get("list") === "categories";
  const current = lists.find((a) => a.attribute_code === params.get("list")) ?? lists[0];

  return (
    <>
      <Typography.Title level={1} style={{ fontSize: 26, marginTop: 0 }}>
        {t("Colours and options")}
      </Typography.Title>
      <Typography.Paragraph type="secondary" className="intro">
        {t("The colour families, wear types and other choices the shop uses to sort and filter products.")}
      </Typography.Paragraph>
      <Tabs
        activeKey={onBrands ? "brands" : onCategories ? "categories" : current.attribute_code}
        onChange={(list) => setParams({ list }, { replace: true })}
        items={[
          ...lists.map((a) => ({
            key: a.attribute_code,
            label: (lang === "ar" && a.attribute_name_ar) || a.attribute_name,
          })),
          { key: "brands", label: t("Brands") },
          { key: "categories", label: t("Categories") },
        ]}
      />
      {onBrands ? (
        <Brands />
      ) : onCategories ? (
        <Categories categories={setup.data.categories} />
      ) : (
        <>
          <Flex justify="space-between" align="center" style={{ marginBottom: 12 }}>
            <Typography.Text type="secondary">
              {WITH_SECTION_COPY.has(current.attribute_code)
                ? t("Each one is a shop page: its description and photo show there and on the home page.")
                : t("The choices products use.")}
            </Typography.Text>
            {can("catalog.update") && (
              <Button type="primary" icon={<PlusOutlined aria-hidden />} onClick={() => setEditing("new")}>
                {t("Add")}
              </Button>
            )}
          </Flex>
          <Table<Option>
            rowKey="id"
            dataSource={current.options}
            pagination={false}
            scroll={{ x: 640 }}
            onRow={(o) => ({ onClick: () => can("catalog.update") && setEditing(o) })}
            columns={[
              {
                title: t("Name"),
                render: (_, o) => (
                  <Flex gap={10} align="center">
                    {o.color_hex && (
                      <span
                        aria-hidden
                        style={{
                          width: 20,
                          height: 20,
                          borderRadius: "50%",
                          background: o.color_hex,
                          border: "1px solid #E3E1E2",
                        }}
                      />
                    )}
                    <Flex vertical>
                      <Button
                        type="link"
                        style={{ padding: 0, height: "auto", justifyContent: "flex-start" }}
                        onClick={() => setEditing(o)}
                        disabled={!can("catalog.update")}
                      >
                        {o.option_label}
                      </Button>
                      <Typography.Text type="secondary" style={{ fontSize: 12 }} dir="rtl" lang="ar">
                        {o.option_label_ar || t("No Arabic name")}
                      </Typography.Text>
                    </Flex>
                  </Flex>
                ),
              },
              ...(WITH_SECTION_COPY.has(current.attribute_code)
                ? [
                    {
                      title: t("Shop description"),
                      render: (_: unknown, o: Option) => (
                        <Typography.Text ellipsis={{ tooltip: o.description }}>{o.description || "—"}</Typography.Text>
                      ),
                    },
                  ]
                : []),
              {
                title: t("Code"),
                dataIndex: "option_code",
                render: (c: string) => (
                  <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                    {c}
                  </Typography.Text>
                ),
              },
              { title: t("Order"), dataIndex: "sort_order", align: "right" as const, className: "num" },
            ]}
          />
          {editing && (
            <OptionDrawer
              attributeCode={current.attribute_code}
              attributeName={(lang === "ar" && current.attribute_name_ar) || current.attribute_name}
              option={editing === "new" ? null : editing}
              onClose={() => setEditing(null)}
            />
          )}
        </>
      )}
    </>
  );
}

function OptionDrawer({
  attributeCode,
  attributeName,
  option,
  onClose,
}: {
  attributeCode: string;
  attributeName: string;
  option: Option | null;
  onClose: () => void;
}) {
  const [form] = Form.useForm<Option>();
  const queryClient = useQueryClient();
  const { message } = App.useApp();
  const save = useMutation({
    mutationFn: (body: Option) =>
      option
        ? unwrap(
            client.PUT("/api/v1/admin/attribute-options/{option_id}", {
              params: { path: { option_id: option.id } },
              body,
            }),
          )
        : unwrap(
            client.POST("/api/v1/admin/attributes/{attribute_code}/options", {
              params: { path: { attribute_code: attributeCode } },
              body,
            }),
          ),
    onSuccess: (saved) => {
      void queryClient.invalidateQueries({ queryKey: ["catalog-setup"] });
      void message.success(t("{option_label} saved. The website shows it now.", { option_label: saved.option_label }));
      onClose();
    },
    onError: (error) =>
      form.setFields(
        Object.entries(error.fields).map(([name, msg]) => ({ name: name as keyof Option, errors: [msg] })),
      ),
  });
  const copy = WITH_SECTION_COPY.has(attributeCode);
  return (
    <Drawer
      open
      size="large"
      title={option ? option.option_label : t("New {name}", { name: attributeName.toLowerCase() })}
      onClose={onClose}
      footer={
        <Flex justify="flex-end">
          <Button type="primary" loading={save.isPending} onClick={() => form.submit()}>
            {t("Save")}
          </Button>
        </Flex>
      }
    >
      {save.error && !Object.keys(save.error.fields).length && (
        <Alert type="error" showIcon title={save.error.message} style={{ marginBottom: 12 }} role="alert" />
      )}
      <Form<Option>
        form={form}
        layout="vertical"
        initialValues={option ?? { sort_order: 0, color_hex: "", description: "", description_ar: "", image_url: "" }}
        onFinish={(values) => save.mutate(values)}
      >
        <Form.Item
          name="option_code"
          label={t("Code")}
          extra={
            option
              ? t("Fixed: products and links use it.")
              : t("Short, lowercase, e.g. honey_amber. Becomes the shop link for families.")
          }
          rules={[{ required: true, pattern: /^[a-z0-9_]+$/, message: t("Lowercase letters, numbers and _ only.") }]}
        >
          <Input disabled={!!option} maxLength={50} />
        </Form.Item>
        <Flex gap={12}>
          <Form.Item
            name="option_label"
            label={t("Name (English)")}
            rules={[{ required: true, message: t("Add a name.") }]}
            style={{ flex: 1 }}
          >
            <Input maxLength={80} />
          </Form.Item>
          <Form.Item name="option_label_ar" label={t("Name (Arabic)")} style={{ flex: 1 }}>
            <Input maxLength={80} dir="rtl" lang="ar" />
          </Form.Item>
        </Flex>
        {WITH_COLOUR.has(attributeCode) && (
          <Form.Item
            name="color_hex"
            label={t("Swatch colour")}
            getValueFromEvent={(c: { toHexString: () => string }) => c.toHexString().slice(0, 7).toUpperCase()}
          >
            <ColorPicker showText disabledAlpha format="hex" />
          </Form.Item>
        )}
        {copy && (
          <>
            <Form.Item
              name="description"
              label={t("Shop description (English)")}
              extra={t("One line under the page title.")}
            >
              <Input.TextArea maxLength={300} showCount autoSize={{ minRows: 2 }} />
            </Form.Item>
            <Form.Item name="description_ar" label={t("Shop description (Arabic)")}>
              <Input.TextArea maxLength={300} showCount autoSize={{ minRows: 2 }} dir="rtl" lang="ar" />
            </Form.Item>
            <Form.Item label={t("Photo")} extra={t("Shown on the home page's colour families.")}>
              <Flex vertical gap={8}>
                <Form.Item name="image_url" noStyle>
                  <Input dir="ltr" placeholder={t("Image address")} />
                </Form.Item>
                <Form.Item noStyle shouldUpdate>
                  {() =>
                    form.getFieldValue("image_url") && (
                      <img
                        src={imageSrc(form.getFieldValue("image_url"))}
                        alt=""
                        style={{ width: 120, height: 120, objectFit: "cover", borderRadius: "50%" }}
                      />
                    )
                  }
                </Form.Item>
                <ImageUpload onUploaded={(url) => form.setFieldValue("image_url", url)} />
              </Flex>
            </Form.Item>
          </>
        )}
        <Form.Item name="sort_order" label={t("Order")} extra={t("Lower shows first.")}>
          <InputNumber min={0} max={999} />
        </Form.Item>
      </Form>
    </Drawer>
  );
}

type Brand = Schemas["Brand"];

/** Add or rename a brand. Used here and from the product editor's Brand field. */
export function BrandModal({
  brand,
  onClose,
  onSaved,
}: {
  brand: Brand | null;
  onClose: () => void;
  onSaved?: (saved: Brand) => void;
}) {
  const [form] = Form.useForm<Brand>();
  const queryClient = useQueryClient();
  const { message } = App.useApp();
  const save = useMutation({
    mutationFn: (body: Brand) =>
      brand
        ? unwrap(client.PUT("/api/v1/admin/brands/{brand_id}", { params: { path: { brand_id: brand.id } }, body }))
        : unwrap(client.POST("/api/v1/admin/brands", { body })),
    onSuccess: (saved) => {
      void queryClient.invalidateQueries({ queryKey: ["brands"] });
      void queryClient.invalidateQueries({ queryKey: ["catalog-setup"] });
      void message.success(t("{name} saved.", { name: saved.brand_name }));
      onSaved?.(saved);
      onClose();
    },
    onError: (error) =>
      form.setFields(
        Object.entries(error.fields).map(([name, text]) => ({ name: name as keyof Brand, errors: [text] })),
      ),
  });
  return (
    <Drawer
      open
      title={brand ? brand.brand_name : t("New brand")}
      onClose={onClose}
      footer={
        <Flex justify="space-between">
          {brand ? (
            <DeleteButton
              name={brand.brand_name}
              onDelete={() =>
                unwrap(client.DELETE("/api/v1/admin/brands/{brand_id}", { params: { path: { brand_id: brand.id } } }))
              }
              onDone={() => {
                void queryClient.invalidateQueries({ queryKey: ["brands"] });
                void queryClient.invalidateQueries({ queryKey: ["catalog-setup"] });
                onClose();
              }}
            />
          ) : (
            <span />
          )}
          <Button type="primary" loading={save.isPending} onClick={() => form.submit()}>
            {t("Save")}
          </Button>
        </Flex>
      }
    >
      {save.error && !Object.keys(save.error.fields).length && (
        <Alert type="error" showIcon title={save.error.message} style={{ marginBottom: 12 }} role="alert" />
      )}
      <Form<Brand>
        form={form}
        layout="vertical"
        initialValues={brand ?? { brand_name: "", is_active: true }}
        onFinish={(v) => save.mutate(v)}
      >
        <Form.Item
          name="brand_name"
          label={t("Brand name")}
          extra={t("As it's written on the box, e.g. PuraLenses.")}
          rules={[{ required: true, message: t("Name the brand.") }]}
        >
          <Input maxLength={80} />
        </Form.Item>
      </Form>
    </Drawer>
  );
}

function Brands() {
  const can = useCan();
  const [editing, setEditing] = useState<Brand | "new" | null>(null);
  const brands = useQuery({ queryKey: ["brands"], queryFn: () => unwrap(client.GET("/api/v1/admin/brands")) });
  return (
    <>
      <Flex justify="space-between" align="center" style={{ marginBottom: 12 }}>
        <Typography.Text type="secondary">
          {t("The makers of your lenses. A brand still used by a product can't be deleted.")}
        </Typography.Text>
        {can("catalog.update") && (
          <Button type="primary" icon={<PlusOutlined aria-hidden />} onClick={() => setEditing("new")}>
            {t("Add a brand")}
          </Button>
        )}
      </Flex>
      {brands.error ? (
        <Result status="error" title={brands.error.message} />
      ) : (
        <Table<Brand>
          rowKey="id"
          loading={brands.isPending}
          dataSource={brands.data}
          pagination={false}
          onRow={(b) => ({ onClick: () => can("catalog.update") && setEditing(b) })}
          columns={[
            {
              title: t("Brand"),
              render: (_, b) => (
                <Button
                  type="link"
                  style={{ padding: 0, height: "auto" }}
                  onClick={() => setEditing(b)}
                  disabled={!can("catalog.update")}
                >
                  {b.brand_name}
                </Button>
              ),
            },
            { title: t("Products"), dataIndex: "product_count", align: "end", className: "num" },
          ]}
        />
      )}
      {editing && <BrandModal brand={editing === "new" ? null : editing} onClose={() => setEditing(null)} />}
    </>
  );
}

type Category = Schemas["AdminCategory"];

/** A category's name and the intro the shop shows above "All shades", in English and Arabic. */
function Categories({ categories }: { categories: Category[] }) {
  const can = useCan();
  const [editing, setEditing] = useState<Category | null>(null);
  return (
    <>
      <Typography.Paragraph type="secondary">
        {t("The shop's sections. The intro shows at the top of the shop page.")}
      </Typography.Paragraph>
      <Table<Category>
        rowKey="id"
        dataSource={categories}
        pagination={false}
        scroll={{ x: 640 }}
        onRow={(c) => ({ onClick: () => can("catalog.update") && setEditing(c) })}
        columns={[
          {
            title: t("Name"),
            render: (_, c) => (
              <Button
                type="link"
                style={{ padding: 0, height: "auto" }}
                onClick={() => setEditing(c)}
                disabled={!can("catalog.update")}
              >
                {(lang === "ar" && c.category_name_ar) || c.category_name}
              </Button>
            ),
          },
          {
            title: t("Shop intro"),
            render: (_, c) => (
              <Typography.Text type="secondary" ellipsis style={{ maxWidth: 520 }}>
                {(lang === "ar" && c.description_ar) || c.description || "—"}
              </Typography.Text>
            ),
          },
        ]}
      />
      {editing && <CategoryDrawer category={editing} onClose={() => setEditing(null)} />}
    </>
  );
}

function CategoryDrawer({ category, onClose }: { category: Category; onClose: () => void }) {
  const [form] = Form.useForm<Category>();
  const queryClient = useQueryClient();
  const { message } = App.useApp();
  const save = useMutation({
    mutationFn: (body: Category) =>
      unwrap(
        client.PUT("/api/v1/admin/categories/{category_id}", {
          params: { path: { category_id: category.id } },
          body: { ...category, ...body },
        }),
      ),
    onSuccess: (saved) => {
      void queryClient.invalidateQueries({ queryKey: ["catalog-setup"] });
      void message.success(t("{name} saved.", { name: saved.category_name }));
      onClose();
    },
    onError: (error) =>
      form.setFields(
        Object.entries(error.fields).map(([name, text]) => ({ name: name as keyof Category, errors: [text] })),
      ),
  });
  return (
    <Drawer
      open
      title={category.category_name}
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
      <Form<Category> form={form} layout="vertical" initialValues={category} onFinish={(v) => save.mutate(v)}>
        <Form.Item
          name="category_name"
          label={t("Name (English)")}
          rules={[{ required: true, message: t("Name it.") }]}
        >
          <Input maxLength={80} />
        </Form.Item>
        <Form.Item name="category_name_ar" label={t("Name (Arabic)")}>
          <Input maxLength={80} dir="rtl" lang="ar" />
        </Form.Item>
        <Form.Item name="description" label={t("Shop intro (English)")} extra={t("One or two short sentences.")}>
          <Input.TextArea maxLength={300} showCount autoSize={{ minRows: 2 }} />
        </Form.Item>
        <Form.Item name="description_ar" label={t("Shop intro (Arabic)")}>
          <Input.TextArea maxLength={300} showCount autoSize={{ minRows: 2 }} dir="rtl" lang="ar" />
        </Form.Item>
      </Form>
    </Drawer>
  );
}
