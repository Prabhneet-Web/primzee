import { DeleteOutlined, PlusOutlined } from "@ant-design/icons";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Alert,
  App,
  Breadcrumb,
  Button,
  Card,
  Checkbox,
  Col,
  DatePicker,
  Drawer,
  Flex,
  Form,
  Input,
  InputNumber,
  Modal,
  Radio,
  Row,
  Select,
  Switch,
  Table,
  Tag,
  Typography,
} from "antd";
import dayjs, { type Dayjs } from "dayjs";
import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router";

import { client, unwrap, type ApiFailure, type Schemas } from "../api";
import { useCan } from "../auth";
import { BANNER_PLACE, day, money, useUnsaved } from "../format";
import { HiddenTag } from "./Categories";
import { ImageUpload } from "./Media";
import { imageSrc } from "./Products";
import { t } from "../i18n";
import { Loading } from "../loading";
import { ErrorState } from "../states";

type Banner = Schemas["AdminBanner"];
type Promotion = Schemas["AdminPromotion"];
type Coupon = Schemas["AdminCoupon"];

/** Live / scheduled / ended / off, from the switch and the dates, with a label (never colour alone). */
function Schedule({ active, starts, ends }: { active: boolean; starts?: string | null; ends?: string | null }) {
  const now = dayjs();
  if (!active) return <Tag>{t("Off")}</Tag>;
  if (starts && dayjs(starts).isAfter(now)) return <Tag color="blue">{t("From {date}", { date: day(starts) })}</Tag>;
  if (ends && dayjs(ends).isBefore(now)) return <Tag>{t("Ended {date}", { date: day(ends) })}</Tag>;
  return <Tag color="success">{ends ? t("Live until {date}", { date: day(ends) }) : t("Live")}</Tag>;
}

const fieldErrors = <T,>(error: ApiFailure) =>
  Object.entries(error.fields).map(([name, message]) => ({ name: name as keyof T, errors: [message] }));

/** Dates go to the API as ISO strings; the form edits them as a range. */
type Window = { window?: [Dayjs | null, Dayjs | null] | null };
const toWindow = (starts?: string | null, ends?: string | null): Window["window"] => [
  starts ? dayjs(starts) : null,
  ends ? dayjs(ends) : null,
];
const fromWindow = (w: Window["window"]) => ({
  starts_at: w?.[0]?.toISOString() ?? null,
  ends_at: w?.[1]?.toISOString() ?? null,
});

export function Banners() {
  const can = useCan();
  const banners = useQuery({ queryKey: ["banners"], queryFn: () => unwrap(client.GET("/api/v1/admin/banners")) });
  const [editing, setEditing] = useState<Banner | "new" | null>(null);
  return (
    <>
      <Flex justify="space-between" align="center" wrap gap={12} style={{ marginBottom: 12 }}>
        <Typography.Title level={1} style={{ margin: 0 }}>
          {t("Banners")}
        </Typography.Title>
        {can("marketing.update") && (
          <Button type="primary" icon={<PlusOutlined aria-hidden />} onClick={() => setEditing("new")}>
            {t("New banner")}
          </Button>
        )}
      </Flex>
      <Typography.Paragraph type="secondary">
        {t("Hero slides, the announcement strip and shop headers. Scheduled banners switch on and off by themselves.")}
      </Typography.Paragraph>
      {banners.error ? (
        <ErrorState error={banners.error} retry={() => banners.refetch()} />
      ) : (
        <Table<Banner>
          rowKey="id"
          loading={banners.isPending}
          dataSource={banners.data}
          pagination={false}
          scroll={{ x: 760 }}
          onRow={(b) => ({ onClick: () => can("marketing.update") && setEditing(b) })}
          columns={[
            {
              title: t("Banner"),
              render: (_, b) => (
                <Flex gap={12} align="center">
                  {b.image_url ? (
                    <img
                      src={b.image_url}
                      alt=""
                      style={{ width: 72, height: 48, objectFit: "cover", borderRadius: 4 }}
                    />
                  ) : null}
                  <Flex vertical>
                    <Button
                      type="link"
                      style={{ padding: 0, height: "auto", justifyContent: "flex-start" }}
                      onClick={() => setEditing(b)}
                      disabled={!can("marketing.update")}
                    >
                      {b.banner_title}
                    </Button>
                    <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                      {b.link_url || t("No link")}
                    </Typography.Text>
                    <span>
                      <HiddenTag url={b.link_url} />
                    </span>
                  </Flex>
                </Flex>
              ),
            },
            { title: t("Where"), render: (_, b) => BANNER_PLACE[b.placement_code] },
            { title: t("Position"), dataIndex: "sort_order", align: "right", className: "num" },
            {
              title: t("Status"),
              render: (_, b) => <Schedule active={b.is_active ?? true} starts={b.starts_at} ends={b.ends_at} />,
            },
          ]}
        />
      )}
      {editing && <BannerDrawer banner={editing === "new" ? null : editing} onClose={() => setEditing(null)} />}
    </>
  );
}

function BannerDrawer({ banner, onClose }: { banner: Banner | null; onClose: () => void }) {
  const [form] = Form.useForm<Banner & Window>();
  const queryClient = useQueryClient();
  const { message, modal } = App.useApp();
  const done = (text: string) => {
    void queryClient.invalidateQueries({ queryKey: ["banners"] });
    void message.success(text);
    onClose();
  };
  const save = useMutation({
    mutationFn: ({ window, ...values }: Banner & Window) => {
      const body = { ...values, ...fromWindow(window) };
      return banner
        ? unwrap(client.PUT("/api/v1/admin/banners/{banner_id}", { params: { path: { banner_id: banner.id } }, body }))
        : unwrap(client.POST("/api/v1/admin/banners", { body }));
    },
    onSuccess: () => done(t("Banner saved. The website shows it now.")),
    onError: (error) => form.setFields(fieldErrors<Banner & Window>(error)),
  });
  const remove = useMutation({
    mutationFn: () =>
      unwrap(client.DELETE("/api/v1/admin/banners/{banner_id}", { params: { path: { banner_id: banner!.id } } })),
    onSuccess: () => done(t("Banner deleted.")),
  });
  const image = (name: keyof Banner, label: string, extra: string, ar = false) => (
    <Form.Item label={label} extra={extra}>
      <Flex vertical gap={6}>
        <Form.Item name={name} noStyle>
          <Input placeholder={t("Image address")} dir="ltr" />
        </Form.Item>
        <Form.Item noStyle shouldUpdate>
          {() =>
            form.getFieldValue(name) ? (
              <img
                src={form.getFieldValue(name)}
                alt=""
                style={{ maxHeight: 120, maxWidth: "100%", objectFit: "contain" }}
              />
            ) : null
          }
        </Form.Item>
        <ImageUpload
          label={ar ? t("Upload Arabic version") : t("Upload image")}
          onUploaded={(url) => form.setFieldValue(name, url)}
        />
      </Flex>
    </Form.Item>
  );

  return (
    <Drawer
      open
      size="large"
      title={banner ? banner.banner_title : t("New banner")}
      onClose={onClose}
      footer={
        <Flex justify="space-between">
          {banner ? (
            <Button
              danger
              icon={<DeleteOutlined aria-hidden />}
              loading={remove.isPending}
              onClick={() =>
                modal.confirm({
                  title: t("Delete this banner?"),
                  content: t("It disappears from the website. To keep it for later, switch it off instead."),
                  okText: t("Delete"),
                  okButtonProps: { danger: true },
                  onOk: () => remove.mutateAsync(),
                })
              }
            >
              {t("Delete")}
            </Button>
          ) : (
            <span />
          )}
          <Button type="primary" loading={save.isPending} onClick={() => form.submit()}>
            {t("Save")}
          </Button>
        </Flex>
      }
    >
      {save.error && (
        <Alert type="error" showIcon title={save.error.message} style={{ marginBottom: 12 }} role="alert" />
      )}
      <Form<Banner & Window>
        form={form}
        layout="vertical"
        initialValues={
          banner
            ? { ...banner, window: toWindow(banner.starts_at, banner.ends_at) }
            : { placement_code: "home_hero", sort_order: 0, is_active: true }
        }
        onFinish={(values) => save.mutate(values)}
      >
        <Form.Item name="placement_code" label={t("Where")}>
          <Radio.Group
            style={{ display: "flex", flexDirection: "column", gap: 6 }}
            options={Object.entries(BANNER_PLACE).map(([value, label]) => ({ value, label }))}
          />
        </Form.Item>
        <Form.Item
          name="banner_title"
          label={t("Text (English)")}
          extra={t("Shown on the strip; for images it's the description screen readers hear.")}
          rules={[{ required: true, message: t("Add the text.") }]}
        >
          <Input maxLength={120} />
        </Form.Item>
        <Form.Item
          name="banner_title_ar"
          label={t("Text (Arabic)")}
          dependencies={["placement_code"]}
          rules={[
            ({ getFieldValue }) => ({
              validator: (_, value?: string) =>
                getFieldValue("placement_code") === "app_welcome" && !value?.trim()
                  ? Promise.reject(
                      new Error(t("App welcome slides need the Arabic headline too: it's the first screen.")),
                    )
                  : Promise.resolve(),
            }),
          ]}
        >
          <Input maxLength={120} dir="rtl" lang="ar" />
        </Form.Item>
        <Form.Item noStyle shouldUpdate={(a, b) => a.placement_code !== b.placement_code}>
          {() => {
            const where = form.getFieldValue("placement_code");
            // The app's welcome: one tall picture per slide, its text the headline, no link.
            const welcome = where === "app_welcome";
            return (
              <>
                {where !== "home_strip" && (
                  <>
                    {welcome && (
                      <Form.Item noStyle shouldUpdate>
                        {() => (
                          <Flex gap={16} wrap style={{ marginBottom: 16 }}>
                            {(["", "_ar"] as const).map((ar) => {
                              const picture = form.getFieldValue(`image_url${ar}`) || form.getFieldValue("image_url");
                              return (
                                <figure key={ar} style={{ margin: 0 }}>
                                  {/* A phone screen, as the app shows the slide: picture filling it, headline low */}
                                  <div
                                    style={{
                                      position: "relative",
                                      width: 150,
                                      aspectRatio: "1290 / 2796",
                                      overflow: "hidden",
                                      border: "6px solid #111",
                                      borderRadius: 24,
                                      background: "#2a1a26",
                                    }}
                                  >
                                    {picture && (
                                      <img
                                        src={imageSrc(picture)}
                                        alt=""
                                        style={{ width: "100%", height: "100%", objectFit: "cover" }}
                                      />
                                    )}
                                    <p
                                      dir={ar ? "rtl" : "ltr"}
                                      lang={ar ? "ar" : "en"}
                                      style={{
                                        position: "absolute",
                                        insetInline: 0,
                                        bottom: 0,
                                        margin: 0,
                                        padding: "40px 12px 18px",
                                        color: "#fff",
                                        fontWeight: 600,
                                        lineHeight: 1.25,
                                        background: "linear-gradient(transparent, rgba(0,0,0,.75))",
                                      }}
                                    >
                                      {form.getFieldValue(`banner_title${ar}`) || "—"}
                                    </p>
                                  </div>
                                  <figcaption style={{ marginTop: 6, fontSize: 12, textAlign: "center" }}>
                                    {ar ? t("Arabic") : t("English")}
                                  </figcaption>
                                </figure>
                              );
                            })}
                          </Flex>
                        )}
                      </Form.Item>
                    )}
                    {welcome && (
                      <Alert
                        type="info"
                        showIcon
                        style={{ marginBottom: 12 }}
                        title={t(
                          "Shown once, the first time someone opens the app: the slides in order (three works best). The text is the slide's headline. A slide without a picture is skipped.",
                        )}
                      />
                    )}
                    <Row gutter={12}>
                      <Col xs={24} md={12}>
                        {image(
                          "image_url",
                          t("Image"),
                          welcome
                            ? t("Tall, the shape of a phone screen (about 1290 × 2796 px).")
                            : t("Wide, at least 2000 px."),
                        )}
                      </Col>
                      <Col xs={24} md={12}>
                        {image("image_url_ar", t("Image for Arabic (optional)"), t("Empty: the English image."), true)}
                      </Col>
                      {!welcome && (
                        <Col xs={24} md={12}>
                          {image("mobile_image_url", t("Phone image (optional)"), t("Tall crop for phones."))}
                        </Col>
                      )}
                    </Row>
                  </>
                )}
                {!welcome && (
                  <Form.Item
                    name="link_url"
                    label={t("Link")}
                    extra={
                      where === "home_hero"
                        ? t(
                            "A product page like /p/puralenses-olive-story shows it in the slide's preview. With more than one category on, each takes a turn: the product joins its category's turn, and the first of its slides with an image is that turn's picture.",
                          )
                        : t("A shop path like /shop/green or /p/puralenses-olive-story, or https://…")
                    }
                  >
                    <Input maxLength={500} />
                  </Form.Item>
                )}
              </>
            );
          }}
        </Form.Item>
        <Flex gap={12} wrap>
          <Form.Item name="sort_order" label={t("Position")} extra={t("Lower first.")}>
            <InputNumber min={0} max={999} />
          </Form.Item>
          <Form.Item name="window" label={t("Show between (optional)")} extra={t("Doha time. Empty: always.")}>
            <DatePicker.RangePicker
              showTime={{ format: "HH:mm" }}
              format="D MMM YYYY HH:mm"
              allowEmpty={[true, true]}
            />
          </Form.Item>
        </Flex>
        <Form.Item name="is_active" label={t("On")} valuePropName="checked">
          <Switch />
        </Form.Item>
      </Form>
    </Drawer>
  );
}

const TYPES = {
  percentage: t("Percentage off"),
  fixed_amount: t("Amount off (QAR)"),
  free_shipping: t("Free delivery"),
  wallet_credit: t("Wallet credit (added in the account)"),
} as const;
const value = (p: Promotion) =>
  p.promotion_type === "percentage"
    ? t("{n}% off", { n: Number(p.discount_value) })
    : p.promotion_type === "fixed_amount"
      ? t("{amount} off", { amount: money(p.discount_value) })
      : p.promotion_type === "wallet_credit"
        ? t("{amount} wallet credit", { amount: money(p.discount_value) })
        : t("Free delivery");

export function Promotions() {
  const can = useCan();
  const navigate = useNavigate();
  const promotions = useQuery({
    queryKey: ["promotions"],
    queryFn: () => unwrap(client.GET("/api/v1/admin/promotions")),
  });
  return (
    <>
      <Flex justify="space-between" align="center" wrap gap={12} style={{ marginBottom: 12 }}>
        <Typography.Title level={1} style={{ margin: 0 }}>
          {t("Promotions")}
        </Typography.Title>
        {can("marketing.update") && (
          <Button
            type="primary"
            icon={<PlusOutlined aria-hidden />}
            onClick={() => navigate("/marketing/promotions/new")}
          >
            {t("New promotion")}
          </Button>
        )}
      </Flex>
      <Typography.Paragraph type="secondary" className="intro">
        {t("Discount codes and special offers. Customers type the code at checkout.")}
      </Typography.Paragraph>
      <Typography.Paragraph type="secondary">
        {t("A promotion is the discount; customers use it by typing one of its codes at checkout.")}
      </Typography.Paragraph>
      {promotions.error ? (
        <ErrorState error={promotions.error} retry={() => promotions.refetch()} />
      ) : (
        <Table<Promotion>
          rowKey="id"
          loading={promotions.isPending}
          dataSource={promotions.data}
          pagination={{ pageSize: 25, hideOnSinglePage: true }}
          scroll={{ x: 760 }}
          onRow={(p) => ({ onClick: () => navigate(`/marketing/promotions/${p.id}`) })}
          columns={[
            {
              title: t("Promotion"),
              render: (_, p) => (
                <Link to={`/marketing/promotions/${p.id}`} onClick={(e) => e.stopPropagation()}>
                  {p.promotion_name}
                </Link>
              ),
            },
            { title: t("Discount"), render: (_, p) => value(p) },
            {
              title: t("Codes"),
              render: (_, p) => p.coupons.map((c) => <Tag key={c.coupon_code}>{c.coupon_code}</Tag>),
            },
            {
              title: t("Used"),
              align: "right",
              className: "num",
              render: (_, p) => p.coupons.reduce((n, c) => n + (c.times_used ?? 0), 0),
            },
            {
              title: t("Status"),
              render: (_, p) => <Schedule active={p.is_active ?? true} starts={p.starts_at} ends={p.ends_at} />,
            },
          ]}
        />
      )}
    </>
  );
}

export function PromotionEditor() {
  const { id = "new" } = useParams();
  const isNew = id === "new";
  const can = useCan();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { message, modal } = App.useApp();
  const [form] = Form.useForm<Promotion & Window>();
  const [, setDirty] = useUnsaved();
  const [coupon, setCoupon] = useState<Coupon | "new" | null>(null);
  const promotion = useQuery({
    queryKey: ["promotion", id],
    queryFn: () =>
      unwrap(client.GET("/api/v1/admin/promotions/{promotion_id}", { params: { path: { promotion_id: Number(id) } } })),
    enabled: !isNew,
  });
  const save = useMutation({
    mutationFn: ({ window, ...values }: Promotion & Window) => {
      const body = { ...values, ...fromWindow(window) };
      return isNew
        ? unwrap(client.POST("/api/v1/admin/promotions", { body }))
        : unwrap(
            client.PUT("/api/v1/admin/promotions/{promotion_id}", {
              params: { path: { promotion_id: Number(id) } },
              body,
            }),
          );
    },
    onSuccess: (saved) => {
      setDirty(false);
      void queryClient.invalidateQueries({ queryKey: ["promotions"] });
      queryClient.setQueryData(["promotion", String(saved.id)], saved);
      void message.success(isNew ? t("Promotion created. Now add a code customers can type.") : t("Promotion saved."));
      if (isNew) navigate(`/marketing/promotions/${saved.id}`, { replace: true });
    },
    onError: (error) => form.setFields(fieldErrors<Promotion & Window>(error)),
  });
  const remove = useMutation({
    mutationFn: () =>
      unwrap(
        client.DELETE("/api/v1/admin/promotions/{promotion_id}", { params: { path: { promotion_id: Number(id) } } }),
      ),
    onSuccess: () => {
      setDirty(false);
      void queryClient.invalidateQueries({ queryKey: ["promotions"] });
      navigate("/marketing/promotions", { replace: true });
    },
    onError: (error) => void message.error(error.message),
  });
  const removeCoupon = useMutation({
    mutationFn: (code: string) =>
      unwrap(client.DELETE("/api/v1/admin/coupons/{coupon_code}", { params: { path: { coupon_code: code } } })),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ["promotion", id] }),
    onError: (error) => void message.error(error.message),
  });
  const editable = can("marketing.update");
  const p = promotion.data;

  const crumbs = (
    <Breadcrumb
      style={{ marginBottom: 12 }}
      items={[
        { title: <Link to="/marketing/promotions">{t("Promotions")}</Link> },
        { title: isNew ? t("New") : (p?.promotion_name ?? id) },
      ]}
    />
  );
  if (promotion.error)
    return (
      <>
        {crumbs}
        <ErrorState page error={promotion.error} />
      </>
    );
  if (!isNew && !p)
    return (
      <>
        {crumbs}
        <Loading shape="form" />
      </>
    );

  return (
    <>
      {crumbs}
      <Typography.Title level={1} style={{ marginTop: 0 }}>
        {isNew ? t("New promotion") : p?.promotion_name}
      </Typography.Title>
      <Row gutter={16}>
        <Col xs={24} lg={12}>
          <Card title={t("Discount")}>
            {save.error && (
              <Alert type="error" showIcon title={save.error.message} style={{ marginBottom: 12 }} role="alert" />
            )}
            <Form<Promotion & Window>
              form={form}
              layout="vertical"
              disabled={!editable}
              initialValues={
                p
                  ? { ...p, window: toWindow(p.starts_at, p.ends_at) }
                  : { promotion_type: "percentage", is_active: true }
              }
              onValuesChange={() => setDirty(true)}
              onFinish={(values) => save.mutate(values)}
            >
              <Form.Item
                name="promotion_name"
                label={t("Name (staff only)")}
                rules={[{ required: true, message: t("Name it, e.g. Eid 2026.") }]}
              >
                <Input maxLength={120} />
              </Form.Item>
              <Form.Item name="promotion_type" label={t("Type")}>
                <Select options={Object.entries(TYPES).map(([value, label]) => ({ value, label }))} />
              </Form.Item>
              <Form.Item noStyle shouldUpdate={(a, b) => a.promotion_type !== b.promotion_type}>
                {() =>
                  form.getFieldValue("promotion_type") !== "free_shipping" && (
                    <Form.Item
                      name="discount_value"
                      label={
                        form.getFieldValue("promotion_type") === "percentage"
                          ? t("Percent off")
                          : form.getFieldValue("promotion_type") === "wallet_credit"
                            ? t("Credit added to the wallet")
                            : t("Amount off")
                      }
                      extra={
                        form.getFieldValue("promotion_type") === "wallet_credit"
                          ? t("Customers enter the code in Account › Wallet; it isn't a checkout discount.")
                          : undefined
                      }
                      rules={[{ required: true, message: t("Enter the discount.") }]}
                    >
                      <InputNumber
                        min={0}
                        max={form.getFieldValue("promotion_type") === "percentage" ? 100 : 10000}
                        stringMode
                        suffix={form.getFieldValue("promotion_type") === "percentage" ? "%" : "QAR"}
                      />
                    </Form.Item>
                  )
                }
              </Form.Item>
              <Form.Item noStyle shouldUpdate={(a, b) => a.promotion_type !== b.promotion_type}>
                {() =>
                  form.getFieldValue("promotion_type") === "wallet_credit" && (
                    <Form.Item
                      name="credit_expiry_days"
                      label={t("Credit expires after (days)")}
                      extra={t("Empty: Settings › Wallet › Promo credit lasts.")}
                    >
                      <InputNumber min={1} max={3650} precision={0} />
                    </Form.Item>
                  )
                }
              </Form.Item>
              <Flex gap={12} wrap>
                <Form.Item name="minimum_order_amount" label={t("Minimum order (optional)")}>
                  <InputNumber min={0} stringMode suffix="QAR" />
                </Form.Item>
                <Form.Item
                  name="maximum_discount_amount"
                  label={t("Discount cap (optional)")}
                  extra={t("For percentages.")}
                >
                  <InputNumber min={0} stringMode suffix="QAR" />
                </Form.Item>
              </Flex>
              <Form.Item name="window" label={t("Valid between (optional)")} extra={t("Doha time. Empty: no limit.")}>
                <DatePicker.RangePicker
                  showTime={{ format: "HH:mm" }}
                  format="D MMM YYYY HH:mm"
                  allowEmpty={[true, true]}
                />
              </Form.Item>
              <Form.Item name="is_active" label={t("On")} valuePropName="checked">
                <Switch />
              </Form.Item>
              <Form.Item
                name="is_referral"
                label={t("Referral offer")}
                valuePropName="checked"
                extra={
                  p?.is_referral
                    ? t(
                        "What a friend gets with a customer's referral code (first order only). {personal_codes} customer codes use it.",
                        { personal_codes: p.personal_codes },
                      )
                    : t(
                        "Turn on to make this what friends get with a customer's referral code (first order only). Only one promotion can be the referral offer.",
                      )
                }
              >
                <Switch />
              </Form.Item>
              {editable && (
                <Flex justify="space-between">
                  <Button type="primary" htmlType="submit" loading={save.isPending}>
                    {t("Save")}
                  </Button>
                  {!isNew && (
                    <Button
                      danger
                      onClick={() =>
                        modal.confirm({
                          title: t("Delete this promotion and its codes?"),
                          content: t("Only possible if no one has used it. Otherwise switch it off."),
                          okText: t("Delete"),
                          okButtonProps: { danger: true },
                          onOk: () => remove.mutateAsync(),
                        })
                      }
                    >
                      {t("Delete")}
                    </Button>
                  )}
                </Flex>
              )}
            </Form>
          </Card>
        </Col>
        {!isNew && p && (
          <Col xs={24} lg={12}>
            <Card
              title={t("Codes")}
              extra={
                editable && (
                  <Button icon={<PlusOutlined aria-hidden />} onClick={() => setCoupon("new")}>
                    {t("Add code")}
                  </Button>
                )
              }
            >
              <Table<Coupon>
                rowKey="coupon_code"
                size="small"
                pagination={false}
                dataSource={p.coupons}
                locale={{ emptyText: t("No codes yet: customers can't use this promotion until you add one.") }}
                columns={[
                  {
                    title: t("Code"),
                    render: (_, c) => (
                      <Typography.Text strong copyable>
                        {c.coupon_code}
                      </Typography.Text>
                    ),
                  },
                  {
                    title: t("Rules"),
                    render: (_, c) =>
                      [
                        c.usage_limit_total ? t("{n} uses", { n: c.usage_limit_total }) : t("Unlimited"),
                        t("{value} per customer", { value: c.usage_limit_per_user ?? 1 }),
                        c.is_first_order_only && t("first order only"),
                      ]
                        .filter(Boolean)
                        .join(" · "),
                  },
                  { title: t("Used"), dataIndex: "times_used", align: "right", className: "num" },
                  {
                    title: t("Status"),
                    render: (_, c) => <Schedule active={c.is_active ?? true} starts={c.starts_at} ends={c.ends_at} />,
                  },
                  ...(editable
                    ? [
                        {
                          title: "",
                          render: (_: unknown, c: Coupon) => (
                            <Flex gap={4}>
                              <Button size="small" onClick={() => setCoupon(c)}>
                                {t("Edit")}
                              </Button>
                              <Button
                                size="small"
                                danger
                                aria-label={t("Delete {code}", { code: c.coupon_code })}
                                icon={<DeleteOutlined aria-hidden />}
                                onClick={() => removeCoupon.mutate(c.coupon_code)}
                              />
                            </Flex>
                          ),
                        },
                      ]
                    : []),
                ]}
              />
            </Card>
          </Col>
        )}
      </Row>
      {coupon && p && (
        <CouponModal promotionId={p.id} coupon={coupon === "new" ? null : coupon} onClose={() => setCoupon(null)} />
      )}
    </>
  );
}

function CouponModal({
  promotionId,
  coupon,
  onClose,
}: {
  promotionId: number;
  coupon: Coupon | null;
  onClose: () => void;
}) {
  const [form] = Form.useForm<Coupon & Window & { limited?: boolean }>();
  const queryClient = useQueryClient();
  const { message } = App.useApp();
  const save = useMutation({
    mutationFn: ({ window, limited: _limited, ...values }: Coupon & Window & { limited?: boolean }) => {
      const body = { ...values, ...fromWindow(window) };
      return coupon
        ? unwrap(
            client.PUT("/api/v1/admin/coupons/{coupon_code}", {
              params: { path: { coupon_code: coupon.coupon_code } },
              body,
            }),
          )
        : unwrap(
            client.POST("/api/v1/admin/promotions/{promotion_id}/coupons", {
              params: { path: { promotion_id: promotionId } },
              body,
            }),
          );
    },
    onSuccess: (saved) => {
      void queryClient.invalidateQueries({ queryKey: ["promotion", String(promotionId)] });
      void queryClient.invalidateQueries({ queryKey: ["promotions"] });
      void message.success(
        t("{coupon_code} saved. Customers can use it at checkout.", { coupon_code: saved.coupon_code }),
      );
      onClose();
    },
    onError: (error) => form.setFields(fieldErrors<Coupon & Window>(error)),
  });
  return (
    <Modal
      open
      title={coupon ? t("Edit {code}", { code: coupon.coupon_code }) : t("Add a code")}
      okText={t("Save code")}
      confirmLoading={save.isPending}
      onCancel={onClose}
      onOk={() => form.submit()}
      destroyOnHidden
    >
      {save.error && !Object.keys(save.error.fields).length && (
        <Alert type="error" showIcon title={save.error.message} role="alert" />
      )}
      <Form
        form={form}
        layout="vertical"
        preserve={false}
        initialValues={
          coupon
            ? { ...coupon, window: toWindow(coupon.starts_at, coupon.ends_at) }
            : { usage_limit_per_user: 1, is_active: true }
        }
        onFinish={(values) => save.mutate(values)}
      >
        <Form.Item
          name="coupon_code"
          label={t("Code")}
          extra={t("What customers type. Letters, numbers and dashes, e.g. EID25.")}
          rules={[{ required: true, message: t("Enter the code.") }]}
          normalize={(v: string) => v.toUpperCase()}
        >
          <Input maxLength={30} />
        </Form.Item>
        <Flex gap={12} wrap>
          <Form.Item name="usage_limit_total" label={t("Total uses (optional)")} extra={t("Empty: unlimited.")}>
            <InputNumber min={1} />
          </Form.Item>
          <Form.Item name="usage_limit_per_user" label={t("Uses per customer")}>
            <InputNumber min={1} />
          </Form.Item>
        </Flex>
        <Form.Item name="is_first_order_only" valuePropName="checked">
          <Checkbox>{t("First order only (checked by phone and account)")}</Checkbox>
        </Form.Item>
        <Form.Item name="window" label={t("Valid between (optional)")}>
          <DatePicker.RangePicker showTime={{ format: "HH:mm" }} format="D MMM YYYY HH:mm" allowEmpty={[true, true]} />
        </Form.Item>
        <Form.Item name="is_active" label={t("On")} valuePropName="checked">
          <Switch />
        </Form.Item>
      </Form>
    </Modal>
  );
}
