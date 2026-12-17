import { ArrowDownOutlined, ArrowUpOutlined, DeleteOutlined, ExportOutlined, PlusOutlined } from "@ant-design/icons";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Alert,
  App,
  Breadcrumb,
  Button,
  Card,
  Col,
  Flex,
  Form,
  Input,
  InputNumber,
  Radio,
  Row,
  Select,
  Switch,
  Table,
  Tag,
  Typography,
} from "antd";
import { Link, useNavigate, useParams } from "react-router";

import { client, unwrap, type Schemas } from "../api";
import { useUnsaved, when } from "../format";
import { t } from "../i18n";
import { Loading } from "../loading";
import { ErrorState } from "../states";

type Page = Schemas["AdminPage"];
const SHOP = import.meta.env.VITE_SHOP_URL ?? "http://localhost:3000";
const GROUPS = [
  { value: "help", label: t("Footer: Help") },
  { value: "legal", label: t("Footer: Legal") },
  { value: "", label: t("Not in the footer") },
];

export function ContentPages() {
  const navigate = useNavigate();
  const pages = useQuery({ queryKey: ["pages"], queryFn: () => unwrap(client.GET("/api/v1/admin/pages")) });
  return (
    <>
      <Flex justify="space-between" align="center" wrap gap={12} style={{ marginBottom: 12 }}>
        <Typography.Title level={1} style={{ margin: 0 }}>
          {t("Pages")}
        </Typography.Title>
        <Button type="primary" icon={<PlusOutlined aria-hidden />} onClick={() => navigate("/content/pages/new")}>
          {t("New page")}
        </Button>
      </Flex>
      <Typography.Paragraph type="secondary">
        {t("Help and legal pages. They appear in the footer group you choose, in sort order.")}
      </Typography.Paragraph>
      {pages.error ? (
        <ErrorState error={pages.error} retry={() => pages.refetch()} />
      ) : (
        <Table<Page>
          rowKey="slug"
          loading={pages.isPending}
          dataSource={pages.data}
          pagination={false}
          scroll={{ x: 760 }}
          onRow={(p) => ({ onClick: () => navigate(`/content/pages/${p.slug}`) })}
          columns={[
            {
              title: t("Page"),
              render: (_, p) => (
                <Flex vertical>
                  <Link to={`/content/pages/${p.slug}`} onClick={(e) => e.stopPropagation()}>
                    {p.title}
                  </Link>
                  <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                    /{p.slug}
                  </Typography.Text>
                </Flex>
              ),
            },
            { title: t("Footer"), render: (_, p) => GROUPS.find((g) => g.value === p.footer_group)?.label },
            { title: t("Position"), dataIndex: "sort_order", align: "right", className: "num" },
            {
              title: t("Status"),
              render: (_, p) => (
                <Flex gap={4} wrap>
                  {p.is_published ? <Tag color="success">{t("Published")}</Tag> : <Tag>{t("Hidden")}</Tag>}
                  {p.show_draft_notice && <Tag color="warning">{t("Draft notice")}</Tag>}
                  {!p.title_ar && <Tag color="warning">{t("No Arabic title")}</Tag>}
                </Flex>
              ),
            },
            {
              title: t("Updated"),
              render: (_, p) => `${when(p.updated_at)}${p.updated_by ? ` · ${p.updated_by}` : ""}`,
            },
          ]}
        />
      )}
    </>
  );
}

const EMPTY: Partial<Page> = {
  layout: "sections",
  footer_group: "help",
  sort_order: 10,
  is_published: false,
  show_draft_notice: false,
  sections: [{ heading: "", heading_ar: "", body: "", body_ar: "", anchor: "" }],
};

export function ContentPageEditor() {
  const { slug = "new" } = useParams();
  const isNew = slug === "new";
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { message, modal } = App.useApp();
  const [form] = Form.useForm<Page>();
  const [, setDirty] = useUnsaved();
  const page = useQuery({
    queryKey: ["page", slug],
    queryFn: () => unwrap(client.GET("/api/v1/admin/pages/{slug}", { params: { path: { slug } } })),
    enabled: !isNew,
  });
  const save = useMutation({
    mutationFn: (body: Page) =>
      isNew
        ? unwrap(client.POST("/api/v1/admin/pages", { body }))
        : unwrap(client.PUT("/api/v1/admin/pages/{slug}", { params: { path: { slug } }, body })),
    onSuccess: (saved) => {
      setDirty(false);
      void queryClient.invalidateQueries({ queryKey: ["pages"] });
      queryClient.setQueryData(["page", saved.slug], saved);
      void message.success(saved.is_published ? t("Saved. The website shows it now.") : t("Saved as hidden."));
      if (isNew) navigate(`/content/pages/${saved.slug}`, { replace: true });
    },
    onError: (error) =>
      form.setFields(
        Object.entries(error.fields).map(([name, message]) => ({ name: name as keyof Page, errors: [message] })),
      ),
  });
  const remove = useMutation({
    mutationFn: () => unwrap(client.DELETE("/api/v1/admin/pages/{slug}", { params: { path: { slug } } })),
    onSuccess: () => {
      setDirty(false);
      void queryClient.invalidateQueries({ queryKey: ["pages"] });
      void message.success(t("Page deleted."));
      navigate("/content/pages", { replace: true });
    },
  });

  const crumbs = (
    <Breadcrumb
      style={{ marginBottom: 12 }}
      items={[{ title: <Link to="/content/pages">{t("Pages")}</Link> }, { title: isNew ? t("New page") : slug }]}
    />
  );
  if (page.error)
    return (
      <>
        {crumbs}
        <ErrorState page error={page.error} />
      </>
    );
  if (!isNew && !page.data)
    return (
      <>
        {crumbs}
        <Loading shape="form" />
      </>
    );

  return (
    <>
      {crumbs}
      <Form<Page>
        form={form}
        layout="vertical"
        initialValues={page.data ?? EMPTY}
        onValuesChange={() => setDirty(true)}
        onFinish={(values) => save.mutate(values)}
        scrollToFirstError
      >
        <Flex justify="space-between" align="center" wrap gap={12} style={{ marginBottom: 16 }}>
          <Typography.Title level={1} style={{ margin: 0 }}>
            {isNew ? t("New page") : page.data?.title}
          </Typography.Title>
          <Flex gap={8} wrap>
            {!isNew && page.data?.is_published && (
              <Button icon={<ExportOutlined aria-hidden />} href={`${SHOP}/en/${slug}`} target="_blank" rel="noopener">
                {t("View on site")}
              </Button>
            )}
            <Button type="primary" htmlType="submit" loading={save.isPending}>
              {t("Save")}
            </Button>
          </Flex>
        </Flex>
        {save.error && (
          <Alert type="error" showIcon title={save.error.message} style={{ marginBottom: 16 }} role="alert" />
        )}

        <Row gutter={16}>
          <Col xs={24} lg={16}>
            <Card title={t("Title and search")} style={{ marginBottom: 16 }}>
              <Row gutter={12}>
                <Col xs={24} md={12}>
                  <Form.Item
                    name="title"
                    label={t("Title (English)")}
                    rules={[{ required: true, message: t("Give the page a title.") }]}
                  >
                    <Input maxLength={120} />
                  </Form.Item>
                </Col>
                <Col xs={24} md={12}>
                  <Form.Item
                    name="title_ar"
                    label={t("Title (Arabic)")}
                    extra={t("Leave empty to show the English title.")}
                  >
                    <Input maxLength={120} dir="rtl" lang="ar" />
                  </Form.Item>
                </Col>
                <Col xs={24} md={12}>
                  <Form.Item
                    name="seo_description"
                    label={t("Search description (English)")}
                    extra={t("Shown under the title in Google. About 150 characters.")}
                  >
                    <Input.TextArea maxLength={300} showCount autoSize={{ minRows: 2 }} />
                  </Form.Item>
                </Col>
                <Col xs={24} md={12}>
                  <Form.Item name="seo_description_ar" label={t("Search description (Arabic)")}>
                    <Input.TextArea maxLength={300} showCount autoSize={{ minRows: 2 }} dir="rtl" lang="ar" />
                  </Form.Item>
                </Col>
              </Row>
            </Card>

            <Form.List name="sections">
              {(fields, { add, remove: drop, move }) => (
                <Flex vertical gap={12}>
                  {fields.map((field, i) => (
                    <Card
                      key={field.key}
                      size="small"
                      title={t("Section {n}", { n: i + 1 })}
                      extra={
                        <Flex gap={4}>
                          <Button
                            size="small"
                            aria-label={t("Move up")}
                            icon={<ArrowUpOutlined aria-hidden />}
                            disabled={i === 0}
                            onClick={() => move(i, i - 1)}
                          />
                          <Button
                            size="small"
                            aria-label={t("Move down")}
                            icon={<ArrowDownOutlined aria-hidden />}
                            disabled={i === fields.length - 1}
                            onClick={() => move(i, i + 1)}
                          />
                          <Button
                            size="small"
                            danger
                            aria-label={t("Remove section")}
                            icon={<DeleteOutlined aria-hidden />}
                            disabled={fields.length === 1}
                            onClick={() => drop(field.name)}
                          />
                        </Flex>
                      }
                    >
                      <Row gutter={12}>
                        <Col xs={24} md={12}>
                          <Form.Item
                            name={[field.name, "heading"]}
                            label={t("Heading (English)")}
                            rules={[{ required: true, message: t("Add a heading or question.") }]}
                          >
                            <Input maxLength={200} />
                          </Form.Item>
                          <Form.Item
                            name={[field.name, "body"]}
                            label={t("Text (English)")}
                            rules={[{ required: true, message: t("Add the text or answer.") }]}
                            extra={t("Write {codes} to show today's setting, so the page never drifts from checkout.", {
                              codes:
                                "{return_days} {same_day_price} {same_day_cutoff} {cod_fee} {cod_limit} {promo_days} {wallet_min} {gift_card_months} {point_value} {points_expiry_months}",
                            })}
                          >
                            <Input.TextArea autoSize={{ minRows: 3 }} maxLength={10000} />
                          </Form.Item>
                        </Col>
                        <Col xs={24} md={12}>
                          <Form.Item name={[field.name, "heading_ar"]} label={t("Heading (Arabic)")}>
                            <Input maxLength={200} dir="rtl" lang="ar" />
                          </Form.Item>
                          <Form.Item
                            name={[field.name, "body_ar"]}
                            label={t("Text (Arabic)")}
                            extra={t("Empty: Arabic visitors see the English text.")}
                          >
                            <Input.TextArea autoSize={{ minRows: 3 }} maxLength={10000} dir="rtl" lang="ar" />
                          </Form.Item>
                        </Col>
                        <Col xs={24} md={12}>
                          <Form.Item
                            name={[field.name, "anchor"]}
                            label={t("Link name (optional)")}
                            extra={t(
                              t("Lets other pages link straight to this section, e.g. cookies → /privacy#cookies."),
                            )}
                            rules={[
                              { pattern: /^[a-z0-9-]*$/, message: t("Lowercase letters, numbers and dashes only.") },
                            ]}
                          >
                            <Input maxLength={40} />
                          </Form.Item>
                        </Col>
                      </Row>
                    </Card>
                  ))}
                  <Button
                    type="dashed"
                    icon={<PlusOutlined aria-hidden />}
                    onClick={() => add({ heading: "", body: "", heading_ar: "", body_ar: "", anchor: "" })}
                  >
                    {t("Add section")}
                  </Button>
                </Flex>
              )}
            </Form.List>
          </Col>

          <Col xs={24} lg={8}>
            <Card title={t("Publishing")}>
              <Form.Item
                name="slug"
                label={t("Address")}
                extra={
                  isNew
                    ? t("Shown in the link, e.g. shipping-to-lusail. Can't be changed later.")
                    : t("Fixed after the page is created.")
                }
                rules={[
                  { required: true, message: t("Choose the page address.") },
                  {
                    pattern: /^[a-z0-9]+(-[a-z0-9]+)*$/,
                    message: t("Lowercase words joined by dashes, e.g. shipping-to-lusail."),
                  },
                ]}
              >
                <Input prefix="/" disabled={!isNew} maxLength={60} />
              </Form.Item>
              <Form.Item
                name="is_published"
                label={t("Published")}
                valuePropName="checked"
                extra={t("Hidden pages aren't on the site.")}
              >
                <Switch />
              </Form.Item>
              <Form.Item name="layout" label={t("Layout")}>
                <Radio.Group
                  options={[
                    { value: "sections", label: t("Sections with headings") },
                    { value: "faq", label: t("Questions that expand (FAQ)") },
                  ]}
                />
              </Form.Item>
              <Form.Item name="footer_group" label={t("Footer link")}>
                <Select options={GROUPS} />
              </Form.Item>
              <Form.Item name="sort_order" label={t("Order in the footer")} extra={t("Lower numbers come first.")}>
                <InputNumber min={0} max={999} />
              </Form.Item>
              <Form.Item
                name="show_draft_notice"
                label={t("Show “draft pending legal review”")}
                valuePropName="checked"
              >
                <Switch />
              </Form.Item>
            </Card>
            {!isNew && (
              <Button
                danger
                block
                icon={<DeleteOutlined aria-hidden />}
                style={{ marginTop: 16 }}
                loading={remove.isPending}
                onClick={() =>
                  modal.confirm({
                    title: t("Delete “{title}”?", { title: page.data?.title ?? "" }),
                    content: t(
                      t(
                        "The page and its footer link disappear from the site. To keep it for later, unpublish it instead.",
                      ),
                    ),
                    okText: t("Delete page"),
                    okButtonProps: { danger: true },
                    onOk: () => remove.mutateAsync(),
                  })
                }
              >
                {t("Delete page")}
              </Button>
            )}
          </Col>
        </Row>
      </Form>
    </>
  );
}
