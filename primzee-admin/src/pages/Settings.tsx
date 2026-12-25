import { ArrowDownOutlined, ArrowUpOutlined, DeleteOutlined, PlusOutlined } from "@ant-design/icons";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Alert,
  App,
  Button,
  Card,
  Checkbox,
  DatePicker,
  Drawer,
  Flex,
  Form,
  Grid,
  Input,
  InputNumber,
  Radio,
  Select,
  Switch,
  Table,
  Tabs,
  Tag,
  Typography,
} from "antd";
import dayjs from "dayjs";
import { useEffect, useState, type ReactNode } from "react";
import { Link, useSearchParams } from "react-router";

import { ApiFailure, client, unwrap, type Schemas } from "../api";
import { CARRIER, DeleteButton, money, PAYMENT_METHOD, useUnsaved } from "../format";
import { t } from "../i18n";
import { Loading } from "../loading";
import { ErrorState } from "../states";
import { HiddenTag } from "./Categories";

type Setting = Schemas["Setting"];
type Method = Schemas["ShippingMethod"];

/** Sections in the order an owner looks for them; Advanced is last because it's rarely touched. */
const GROUPS: { key: Setting["group"]; title: string; intro: string; more?: ReactNode }[] = [
  {
    key: "contact",
    title: t("Contact and legal"),
    intro: t("How customers reach you, and the licence number shown on the website."),
  },
  {
    key: "payments",
    title: t("Payments"),
    intro: t("Which ways to pay customers see, and the limits for cash on delivery."),
  },
  {
    key: "delivery",
    title: t("Delivery"),
    intro: t("Same-day cut-off and booking rules for your own drivers."),
    more: <Link to="/settings/delivery">{t("Delivery options, prices and time windows")}</Link>,
  },
  {
    key: "orders",
    title: t("Orders and stock"),
    intro: t("Returns, how long unpaid orders keep stock, and the shortest shelf life you sell."),
  },
  {
    key: "rewards",
    title: t("Rewards and gift cards"),
    intro: t("Points customers earn and spend, referral rewards and gift card amounts."),
    more: <Link to="/marketing/rewards">{t("Reward levels")}</Link>,
  },
  { key: "wallet", title: t("Wallet"), intro: t("Credit customers keep in their account and spend at checkout.") },
  { key: "reports", title: t("Reports"), intro: t("What the shop sends staff about how it's doing.") },
  {
    key: "security",
    title: t("Staff sign-in"),
    intro: t("How staff prove it's them when they sign in to the admin."),
  },
  {
    key: "website",
    title: t("Home page and menus"),
    intro: t("Which home page sections show, in what order, and the links in the website's menus."),
    more: <Link to="/content/text">{t("Change the words and pictures in Website text")}</Link>,
  },
  {
    key: "lists",
    title: t("Lists"),
    intro: t("The choices customers and staff pick from, in English and Arabic."),
  },
  {
    key: "apps",
    title: t("Advanced"),
    intro: t("Settings for the mobile apps and the virtual try-on. Usually changed by your developer."),
  },
];

/** Store-wide settings, one section at a time with one Save. Changes are live at once on the website and app. */
export function Settings() {
  const [params, setParams] = useSearchParams();
  const screens = Grid.useBreakpoint();
  const settings = useQuery({ queryKey: ["settings"], queryFn: () => unwrap(client.GET("/api/v1/admin/settings")) });
  const current = GROUPS.find((g) => g.key === params.get("section")) ?? GROUPS[0];
  return (
    <>
      <Typography.Title level={1} style={{ marginTop: 0 }}>
        {t("Settings")}
      </Typography.Title>
      <Typography.Paragraph type="secondary" className="intro">
        {t("How the shop works. Pick a section, change what you need, then press Save changes. It's live at once.")}
      </Typography.Paragraph>
      {settings.error ? (
        <ErrorState error={settings.error} retry={() => settings.refetch()} />
      ) : !settings.data ? (
        <Loading shape="form" />
      ) : (
        <Tabs
          tabPlacement={screens.lg ? "start" : "top"}
          activeKey={current.key}
          onChange={(section) => setParams({ section }, { replace: true })}
          items={GROUPS.map((g) => ({
            key: g.key,
            label: g.title,
            children: (
              <SettingsSection
                key={g.key}
                group={g}
                settings={settings.data.filter((s) => s.group === g.key)}
                focus={params.get("focus")}
              />
            ),
          }))}
        />
      )}
    </>
  );
}

function SettingsSection({
  group,
  settings,
  focus,
}: {
  group: (typeof GROUPS)[number];
  settings: Setting[];
  focus: string | null; // a setting opened from search: scrolled to and highlighted
}) {
  const queryClient = useQueryClient();
  const { message, modal } = App.useApp();
  const [form] = Form.useForm<Record<string, unknown>>();
  const [dirty, setDirty] = useUnsaved();
  const initial = Object.fromEntries(settings.map((s) => [s.key, s.value]));
  useEffect(() => {
    if (focus) document.getElementById(`setting-${focus}`)?.scrollIntoView({ block: "center" });
  }, [focus]);

  // Only the settings that changed are sent; each one is checked by the API, and a refusal shows under its field.
  const save = useMutation({
    mutationFn: async (values: Record<string, unknown>) => {
      const changed = settings.filter((s) => JSON.stringify(values[s.key]) !== JSON.stringify(s.value));
      const results = await Promise.allSettled(
        changed.map((s) =>
          unwrap(
            client.PUT("/api/v1/admin/settings/{key}", {
              params: { path: { key: s.key } },
              body: { value: values[s.key] },
            }),
          ),
        ),
      );
      form.setFields(
        changed.map((s, i) => {
          const r = results[i];
          return { name: s.key, errors: r.status === "rejected" ? [(r.reason as Error).message] : [] };
        }),
      );
      const failed = results.filter((r) => r.status === "rejected").length;
      if (failed) throw new ApiFailure(400, t("Some changes weren't saved. Check the messages in red."));
      return changed.length;
    },
    onSuccess: (n) => {
      setDirty(false);
      void message.success(n ? t("Saved. It's live now.") : t("Nothing changed."));
    },
    onSettled: () => void queryClient.invalidateQueries({ queryKey: ["settings"] }),
  });
  // The wallet bonus as a yearly figure, beside its fields (not compounded): what it costs is plain.
  const bonus = Number(Form.useWatch("wallet_bonus_percent", form) ?? 0);
  const bonusDays = Number(Form.useWatch("wallet_bonus_days", form) ?? 0);
  const reset = useMutation({
    mutationFn: (s: Setting) =>
      unwrap(client.DELETE("/api/v1/admin/settings/{key}", { params: { path: { key: s.key } } })).then(() => s),
    onSuccess: (s) => {
      form.setFieldValue(s.key, s.default);
      void queryClient.invalidateQueries({ queryKey: ["settings"] });
      void message.success(t("{title}: back to the default.", { title: s.title }));
    },
  });

  return (
    <Card style={{ maxWidth: 920 }}>
      <Typography.Title level={2} style={{ fontSize: 18, marginTop: 0, marginBottom: 4 }}>
        {group.title}
      </Typography.Title>
      <Typography.Paragraph type="secondary" style={{ marginBottom: group.more ? 4 : 20 }}>
        {group.intro}
      </Typography.Paragraph>
      {group.more && <Typography.Paragraph style={{ marginBottom: 20 }}>{group.more}</Typography.Paragraph>}
      <Form
        form={form}
        layout="vertical"
        initialValues={initial}
        onValuesChange={() => setDirty(true)}
        onFinish={(values) => save.mutate(values)}
        requiredMark={false}
      >
        {save.error && !(save.error instanceof ApiFailure && save.error.status === 400) && (
          <Alert type="error" showIcon title={save.error.message} style={{ marginBottom: 16 }} role="alert" />
        )}
        {settings.map((s) => (
          <div key={s.key} id={`setting-${s.key}`} className={focus === s.key ? "setting-focus" : undefined}>
            <Form.Item
              name={s.key}
              label={
                <Flex gap={8} align="center" wrap>
                  <span>{s.title}</span>
                  {s.edited && <Tag color="purple">{t("Changed")}</Tag>}
                  {s.edited && (
                    <Button
                      type="link"
                      size="small"
                      style={{ paddingInline: 0 }}
                      loading={reset.isPending && reset.variables?.key === s.key}
                      onClick={() =>
                        modal.confirm({
                          title: t("Go back to the default for “{title}”?", { title: s.title }),
                          okText: t("Use default"),
                          cancelText: t("Keep mine"),
                          onOk: () => reset.mutateAsync(s),
                        })
                      }
                    >
                      {t("Use default")}
                    </Button>
                  )}
                </Flex>
              }
              extra={
                s.key === "wallet_bonus_percent" && bonus > 0 && bonusDays > 0
                  ? `${s.hint} ${t("About {n}% a year on money kept in the wallet.", { n: String(Math.round((bonus * 365) / bonusDays)) })}`
                  : s.hint
              }
            >
              <SettingInput setting={s} />
            </Form.Item>
          </div>
        ))}
        <Flex gap={8} className="save-bar">
          <Button type="primary" htmlType="submit" disabled={!dirty} loading={save.isPending}>
            {t("Save changes")}
          </Button>
          <Button
            disabled={!dirty || save.isPending}
            onClick={() => {
              form.resetFields();
              setDirty(false);
            }}
          >
            {t("Undo changes")}
          </Button>
        </Flex>
      </Form>
    </Card>
  );
}

function SettingInput({
  setting,
  ...field
}: {
  setting: Setting;
  id?: string;
  value?: never;
  onChange?: (v: unknown) => void;
}) {
  const value = field.value as unknown;
  const onChange = (v: unknown) => field.onChange?.(v);
  switch (setting.kind) {
    case "integer":
    case "money":
    case "percent":
      return (
        <InputNumber
          {...field}
          min={setting.minimum}
          max={setting.maximum}
          precision={setting.kind === "integer" ? 0 : 2}
          suffix={{ money: "QAR", percent: "%" }[setting.kind as string]}
          style={{ width: 200 }}
        />
      );
    case "methods":
      return (
        <Checkbox.Group
          {...field}
          options={Object.entries(PAYMENT_METHOD)
            .filter(([code]) => code !== "gift_card" && code !== "wallet")
            .map(([value, label]) => ({ value, label }))}
        />
      );
    case "versions":
      return <VersionsInput {...field} />;
    case "boolean":
      // The label is the setting title above it; the switch needs the id to be named by it.
      return <Switch id={field.id} aria-label={setting.title} checked={Boolean(value)} onChange={onChange} />;
    case "amounts":
      return (
        <Select
          id={field.id}
          mode="tags"
          value={((value as number[] | undefined) ?? []).map(String)}
          onChange={(v: string[]) => onChange(v.map(Number).filter((n) => Number.isInteger(n) && n > 0))}
          tokenSeparators={[",", " "]}
          style={{ maxWidth: 420, width: "100%" }}
          aria-label={setting.title}
          suffix={null}
          open={false}
          placeholder={t("Type a number and press Enter")}
        />
      );
    case "weekdays":
      return (
        <Checkbox.Group {...field} options={Object.entries(WEEKDAYS).map(([value, label]) => ({ value, label }))} />
      );
    case "dates":
      // Holidays: pick as many days as needed; saved as ISO dates.
      return (
        <DatePicker
          id={field.id}
          multiple
          value={((value as string[] | undefined) ?? []).map((d) => dayjs(d))}
          onChange={(days) => onChange(((days ?? []) as dayjs.Dayjs[]).map((d) => d.format("YYYY-MM-DD")))}
          style={{ maxWidth: 520, width: "100%" }}
          aria-label={setting.title}
          placeholder={t("Pick the days")}
        />
      );
    case "areas":
    case "options":
      return (
        <RowsEditor
          label={setting.title}
          value={(value as Row[] | undefined) ?? []}
          onChange={onChange}
          max={20}
          columns={[
            { key: "en", label: t("Name (English)") },
            { key: "ar", label: t("Name (Arabic)"), rtl: true },
          ]}
          // Customers and staff never see the code: it's made from the English name and kept when renamed.
          blank={() => ({ value: "", en: "", ar: "" })}
          finish={(row, rows) => (row.value ? row : { ...row, value: codeFor(row.en, rows) })}
        />
      );
    case "links":
      return (
        <RowsEditor
          label={setting.title}
          value={(value as Row[] | undefined) ?? []}
          onChange={onChange}
          max={12}
          columns={[
            { key: "en", label: t("Name (English)") },
            { key: "ar", label: t("Name (Arabic)"), rtl: true },
            { key: "href", label: t("Goes to"), placeholder: "/shop/green", ltr: true },
          ]}
          blank={() => ({ en: "", ar: "", href: "" })}
        />
      );
    case "sections":
      return <SectionsEditor value={(value as Section[] | undefined) ?? []} onChange={onChange} />;
    default:
      return (
        <Input
          {...field}
          style={{ maxWidth: 420 }}
          type={setting.kind === "email" ? "email" : setting.kind === "phone" ? "tel" : "text"}
          placeholder={setting.kind === "time" ? "11:00" : undefined}
        />
      );
  }
}

type Row = Record<string, string>;
type Section = { key: string; on: boolean };

/** "Eye test" -> "eye_test" (unique in the list): the code the website and API use behind the scenes. */
function codeFor(name: string, rows: Row[]) {
  const base =
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "_")
      .replace(/^_|_$/g, "")
      .slice(0, 24) || "choice";
  let code = base;
  for (let n = 2; rows.some((r) => r.value === code); n++) code = `${base}_${n}`;
  return code;
}

/** Up/down/remove rows of short text fields: the editor for staff-made lists and menus. */
function RowsEditor({
  label,
  value,
  onChange,
  columns,
  blank,
  finish = (row) => row,
  max,
}: {
  label: string;
  value: Row[];
  onChange: (rows: Row[]) => void;
  columns: { key: string; label: string; placeholder?: string; rtl?: boolean; ltr?: boolean }[];
  blank: () => Row;
  finish?: (row: Row, rows: Row[]) => Row;
  max: number;
}) {
  const set = (rows: Row[]) =>
    onChange(
      rows.map((r, i) =>
        finish(
          r,
          rows.filter((_, j) => j !== i),
        ),
      ),
    );
  const move = (i: number, by: number) => {
    const rows = [...value];
    [rows[i], rows[i + by]] = [rows[i + by], rows[i]];
    set(rows);
  };
  return (
    <fieldset aria-label={label} className="rows-editor">
      {value.map((row, i) => (
        <Flex key={i} gap={8} wrap align="flex-end" className="rows-editor__row">
          {columns.map((c) => (
            <label key={c.key} className="rows-editor__field">
              <span>{c.label}</span>
              <Input
                value={row[c.key] ?? ""}
                placeholder={c.placeholder}
                dir={c.rtl ? "rtl" : c.ltr ? "ltr" : undefined}
                onChange={(e) => set(value.map((r, j) => (j === i ? { ...r, [c.key]: e.target.value } : r)))}
              />
            </label>
          ))}
          <HiddenTag url={row.href} />
          <Flex gap={4}>
            <Button
              icon={<ArrowUpOutlined aria-hidden />}
              aria-label={t("Move up")}
              disabled={i === 0}
              onClick={() => move(i, -1)}
            />
            <Button
              icon={<ArrowDownOutlined aria-hidden />}
              aria-label={t("Move down")}
              disabled={i === value.length - 1}
              onClick={() => move(i, 1)}
            />
            <Button
              danger
              icon={<DeleteOutlined aria-hidden />}
              aria-label={t("Remove")}
              onClick={() => set(value.filter((_, j) => j !== i))}
            />
          </Flex>
        </Flex>
      ))}
      <Button
        icon={<PlusOutlined aria-hidden />}
        disabled={value.length >= max}
        onClick={() => set([...value, blank()])}
        style={{ marginTop: 8 }}
      >
        {t("Add a line")}
      </Button>
    </fieldset>
  );
}

const HOME_SECTIONS: Record<string, string> = {
  hero: t("Big picture at the top"),
  ticker: t("Moving strip of shades and styles"),
  categories: t("Shop by category (shows once two are on)"),
  families: t("Shop by colour family"),
  spotlights: t("A band for each other category, with its bestsellers (shows once two are on)"),
  bestsellers: t("Bestsellers"),
  tryon: t("Try-on with the camera"),
  offer: t("Welcome offer and why PRIMZEE"),
  recent: t("Recently viewed"),
};

/** The home page's sections: switch each on or off and move it up or down. */
function SectionsEditor({ value, onChange }: { value: Section[]; onChange: (v: Section[]) => void }) {
  const move = (i: number, by: number) => {
    const rows = [...value];
    [rows[i], rows[i + by]] = [rows[i + by], rows[i]];
    onChange(rows);
  };
  return (
    <ol className="sections-editor">
      {value.map((s, i) => (
        <li key={s.key}>
          <Switch
            checked={s.on}
            aria-label={HOME_SECTIONS[s.key] ?? s.key}
            onChange={(on) => onChange(value.map((r, j) => (j === i ? { ...r, on } : r)))}
          />
          <span style={{ flex: 1, color: s.on ? undefined : "#625D63" }}>
            {HOME_SECTIONS[s.key] ?? s.key}
            {!s.on && ` · ${t("hidden")}`}
          </span>
          <Button
            size="small"
            icon={<ArrowUpOutlined aria-hidden />}
            aria-label={t("Move {name} up", { name: HOME_SECTIONS[s.key] ?? s.key })}
            disabled={i === 0}
            onClick={() => move(i, -1)}
          />
          <Button
            size="small"
            icon={<ArrowDownOutlined aria-hidden />}
            aria-label={t("Move {name} down", { name: HOME_SECTIONS[s.key] ?? s.key })}
            disabled={i === value.length - 1}
            onClick={() => move(i, 1)}
          />
        </li>
      ))}
    </ol>
  );
}

function VersionsInput({ value, onChange }: { value?: Record<string, string>; onChange?: (v: unknown) => void }) {
  const set = (platform: string, version: string) => onChange?.({ ...value, [platform]: version });
  return (
    <Flex gap={8} wrap>
      <Input
        prefix={t("iOS")}
        aria-label={t("Minimum iOS app version")}
        value={value?.ios}
        onChange={(e) => set("ios", e.target.value)}
        style={{ width: 180 }}
      />
      <Input
        prefix={t("Android")}
        aria-label={t("Minimum Android app version")}
        value={value?.android}
        onChange={(e) => set("android", e.target.value)}
        style={{ width: 200 }}
      />
    </Flex>
  );
}

const CARRIERS = CARRIER;
const WEEKDAYS = {
  mon: t("Mon"),
  tue: t("Tue"),
  wed: t("Wed"),
  thu: t("Thu"),
  fri: t("Fri"),
  sat: t("Sat"),
  sun: t("Sun"),
} as const;

/** Delivery options at checkout. Never deleted (past orders keep them); switch one off instead. */
export function ShippingMethods() {
  const methods = useQuery({
    queryKey: ["shipping-methods"],
    queryFn: () => unwrap(client.GET("/api/v1/admin/shipping-methods")),
  });
  const [editing, setEditing] = useState<Method | "new" | null>(null);
  return (
    <>
      <Flex justify="space-between" align="center" wrap gap={12} style={{ marginBottom: 12 }}>
        <Typography.Title level={1} style={{ margin: 0 }}>
          {t("Delivery options")}
        </Typography.Title>
        <Button type="primary" icon={<PlusOutlined aria-hidden />} onClick={() => setEditing("new")}>
          {t("Add delivery option")}
        </Button>
      </Flex>
      <Typography.Paragraph type="secondary" className="intro">
        {t("The delivery choices customers see at checkout, with their prices and times.")}
      </Typography.Paragraph>
      {methods.error ? (
        <ErrorState error={methods.error} retry={() => methods.refetch()} />
      ) : (
        <Table<Method>
          rowKey="method_code"
          loading={methods.isPending}
          dataSource={methods.data}
          pagination={false}
          scroll={{ x: 760 }}
          onRow={(m) => ({ onClick: () => setEditing(m) })}
          columns={[
            {
              title: t("Option"),
              render: (_, m) => <Names en={m.method_name} ar={m.method_name_ar} open={() => setEditing(m)} />,
            },
            {
              title: t("Carrier"),
              render: (_, m) => CARRIERS[m.carrier_code as keyof typeof CARRIERS] ?? m.carrier_code,
            },
            {
              title: t("Price"),
              align: "right",
              className: "num",
              render: (_, m) => (Number(m.base_rate_amount) ? money(m.base_rate_amount) : t("Free")),
            },
            {
              title: t("Free from"),
              align: "right",
              className: "num",
              render: (_, m) => money(m.free_shipping_threshold),
            },
            {
              title: t("Days"),
              className: "num",
              render: (_, m) =>
                m.estimated_days_max === 0
                  ? t("Same day")
                  : m.estimated_days_min === m.estimated_days_max
                    ? m.estimated_days_min
                    : `${m.estimated_days_min}–${m.estimated_days_max}`,
            },
            {
              title: t("Status"),
              render: (_, m) => (m.is_active ? <Tag color="success">{t("Offered")}</Tag> : <Tag>{t("Off")}</Tag>),
            },
          ]}
        />
      )}
      {editing && <MethodDrawer method={editing === "new" ? null : editing} onClose={() => setEditing(null)} />}
      <PickupPoints />
      <DeliveryWindows />
    </>
  );
}

function MethodDrawer({ method, onClose }: { method: Method | null; onClose: () => void }) {
  const [form] = Form.useForm<Method>();
  const queryClient = useQueryClient();
  const { message } = App.useApp();
  const save = useMutation({
    mutationFn: (body: Method) =>
      method
        ? unwrap(
            client.PUT("/api/v1/admin/shipping-methods/{method_code}", {
              params: { path: { method_code: method.method_code } },
              body,
            }),
          )
        : unwrap(client.POST("/api/v1/admin/shipping-methods", { body })),
    onSuccess: (saved) => {
      void queryClient.invalidateQueries({ queryKey: ["shipping-methods"] });
      void message.success(t("{method_name} saved. Checkout uses it now.", { method_name: saved.method_name }));
      onClose();
    },
    onError: (error) =>
      form.setFields(
        Object.entries(error.fields).map(([name, message]) => ({ name: name as keyof Method, errors: [message] })),
      ),
  });
  return (
    <Drawer
      open
      size="large"
      title={method ? method.method_name : t("New delivery option")}
      onClose={onClose}
      footer={
        <Flex justify="space-between">
          {method ? (
            <DeleteButton
              name={method.method_name}
              onDelete={() =>
                unwrap(
                  client.DELETE("/api/v1/admin/shipping-methods/{method_code}", {
                    params: { path: { method_code: method.method_code } },
                  }),
                )
              }
              onDone={() => {
                void queryClient.invalidateQueries({ queryKey: ["shipping-methods"] });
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
      {save.error && (
        <Alert type="error" showIcon title={save.error.message} style={{ marginBottom: 12 }} role="alert" />
      )}
      <Form<Method>
        form={form}
        layout="vertical"
        initialValues={
          method ?? {
            carrier_code: "aramex",
            base_rate_amount: "0",
            estimated_days_min: 1,
            estimated_days_max: 3,
            is_active: false,
          }
        }
        onFinish={(values) => save.mutate(values)}
      >
        <Form.Item
          name="method_code"
          label={t("Code")}
          extra={method ? t("Fixed: orders refer to it.") : t("Short and permanent, e.g. lusail_evening.")}
          rules={[
            { required: true, pattern: /^[a-z0-9_]{2,20}$/, message: t("2 to 20 lowercase letters, numbers or _.") },
          ]}
        >
          <Input disabled={!!method} />
        </Form.Item>
        <Form.Item
          name="method_name"
          label={t("Name (English)")}
          rules={[{ required: true, message: t("Name the option.") }]}
        >
          <Input maxLength={80} />
        </Form.Item>
        <Form.Item name="method_name_ar" label={t("Name (Arabic)")}>
          <Input maxLength={80} dir="rtl" lang="ar" />
        </Form.Item>
        <Form.Item
          name="carrier_code"
          label={t("Delivered by")}
          extra={t(
            t(
              "PRIMZEE's own drivers offer the delivery windows below. Pickup asks where to collect instead of an address.",
            ),
          )}
        >
          <Radio.Group options={Object.entries(CARRIERS).map(([value, label]) => ({ value, label }))} />
        </Form.Item>
        <Flex gap={12} wrap>
          <Form.Item name="base_rate_amount" label={t("Price")} extra={t("0 for free.")} rules={[{ required: true }]}>
            <InputNumber min={0} max={1000} precision={2} suffix="QAR" stringMode />
          </Form.Item>
          <Form.Item name="free_shipping_threshold" label={t("Free for orders from")} extra={t("Empty: never free.")}>
            <InputNumber min={0} max={100000} precision={2} suffix="QAR" stringMode />
          </Form.Item>
        </Flex>
        <Flex gap={12} wrap>
          <Form.Item name="estimated_days_min" label={t("Arrives in (from)")} extra={t("Working days. 0 = same day.")}>
            <InputNumber min={0} max={30} />
          </Form.Item>
          <Form.Item name="estimated_days_max" label={t("(to)")}>
            <InputNumber min={0} max={30} />
          </Form.Item>
        </Flex>
        <Form.Item name="is_active" label={t("Offered at checkout")} valuePropName="checked">
          <Switch />
        </Form.Item>
      </Form>
    </Drawer>
  );
}

type Point = Schemas["AdminPickupPoint"];
type Slot = Schemas["AdminDeliverySlot"];

const onOff = (on: boolean) => (on ? <Tag color="success">{t("Offered")}</Tag> : <Tag>{t("Off")}</Tag>);

/** Where customers can collect orders. Shown at checkout when they pick a "Customer collects" option. */
function PickupPoints() {
  const points = useQuery({
    queryKey: ["pickup-points"],
    queryFn: () => unwrap(client.GET("/api/v1/admin/pickup-points")),
  });
  const [editing, setEditing] = useState<Point | "new" | null>(null);
  return (
    <Card
      style={{ marginTop: 24 }}
      title={
        <Typography.Title level={2} style={{ fontSize: 16, margin: 0 }}>
          {t("Pickup points")}
        </Typography.Title>
      }
      extra={
        <Button icon={<PlusOutlined aria-hidden />} onClick={() => setEditing("new")}>
          {t("Add pickup point")}
        </Button>
      }
    >
      {points.error ? (
        <ErrorState error={points.error} retry={() => points.refetch()} />
      ) : (
        <Table<Point>
          scroll={{ x: "max-content" }}
          rowKey="id"
          loading={points.isPending}
          dataSource={points.data}
          pagination={false}
          locale={{ emptyText: t("No pickup points. Add one to offer pickup at checkout.") }}
          onRow={(p) => ({ onClick: () => setEditing(p) })}
          columns={[
            {
              title: t("Pickup point"),
              render: (_, p) => <Names en={p.point_name} ar={p.point_name_ar} open={() => setEditing(p)} />,
            },
            { title: t("Address"), dataIndex: "address_text" },
            { title: t("Hours"), dataIndex: "opening_hours" },
            { title: t("Status"), render: (_, p) => onOff(Boolean(p.is_active)) },
          ]}
        />
      )}
      {editing && (
        <RowDrawer<Point>
          title={editing === "new" ? t("New pickup point") : editing.point_name}
          row={editing === "new" ? null : editing}
          initial={{ city: t("Doha"), is_active: true, sort_order: 0 }}
          queryKey="pickup-points"
          save={(body, id) =>
            id
              ? unwrap(client.PUT("/api/v1/admin/pickup-points/{row_id}", { params: { path: { row_id: id } }, body }))
              : unwrap(client.POST("/api/v1/admin/pickup-points", { body }))
          }
          remove={(id) =>
            unwrap(client.DELETE("/api/v1/admin/pickup-points/{row_id}", { params: { path: { row_id: id } } }))
          }
          onClose={() => setEditing(null)}
        >
          <Form.Item
            name="point_name"
            label={t("Name (English)")}
            rules={[{ required: true, message: t("Name the pickup point.") }]}
          >
            <Input maxLength={120} />
          </Form.Item>
          <Form.Item name="point_name_ar" label={t("Name (Arabic)")}>
            <Input maxLength={120} dir="rtl" lang="ar" />
          </Form.Item>
          <Form.Item
            name="address_text"
            label={t("Address (English)")}
            rules={[{ required: true, message: t("Add the address.") }]}
          >
            <Input maxLength={255} />
          </Form.Item>
          <Form.Item name="address_text_ar" label={t("Address (Arabic)")}>
            <Input maxLength={255} dir="rtl" lang="ar" />
          </Form.Item>
          <Form.Item name="city" label={t("City")} rules={[{ required: true, message: t("Add the city.") }]}>
            <Input maxLength={80} />
          </Form.Item>
          <Form.Item
            name="opening_hours"
            label={t("Opening hours (English)")}
            extra={t("E.g. Sat–Thu, 10 am to 10 pm.")}
          >
            <Input maxLength={120} />
          </Form.Item>
          <Form.Item name="opening_hours_ar" label={t("Opening hours (Arabic)")}>
            <Input maxLength={120} dir="rtl" lang="ar" />
          </Form.Item>
          <Form.Item
            name="map_url"
            label={t("Map link")}
            extra={t("A Google Maps share link, starting with https://.")}
          >
            <Input maxLength={500} dir="ltr" type="url" />
          </Form.Item>
          <Flex gap={24} wrap>
            <Form.Item name="sort_order" label={t("Order in the list")}>
              <InputNumber min={0} max={999} />
            </Form.Item>
            <Form.Item name="is_active" label={t("Offered at checkout")} valuePropName="checked">
              <Switch />
            </Form.Item>
          </Flex>
        </RowDrawer>
      )}
    </Card>
  );
}

/** Time windows customers book for PRIMZEE's own deliveries. Each can take a set number of orders a day. */
function DeliveryWindows() {
  const slots = useQuery({
    queryKey: ["delivery-slots"],
    queryFn: () => unwrap(client.GET("/api/v1/admin/delivery-slots")),
  });
  const [editing, setEditing] = useState<Slot | "new" | null>(null);
  return (
    <Card
      style={{ marginTop: 24 }}
      title={
        <Typography.Title level={2} style={{ fontSize: 16, margin: 0 }}>
          {t("Delivery windows")}
        </Typography.Title>
      }
      extra={
        <Button icon={<PlusOutlined aria-hidden />} onClick={() => setEditing("new")}>
          {t("Add window")}
        </Button>
      }
    >
      <Typography.Paragraph type="secondary">
        {t(
          "Customers who choose delivery by PRIMZEE's own drivers pick a day and one of these time windows. Which days are offered, closed days and the booking cut-off are in Settings › Delivery.",
        )}
      </Typography.Paragraph>
      {slots.error ? (
        <ErrorState error={slots.error} retry={() => slots.refetch()} />
      ) : (
        <Table<Slot>
          scroll={{ x: "max-content" }}
          rowKey="id"
          loading={slots.isPending}
          dataSource={slots.data}
          pagination={false}
          locale={{ emptyText: t("No windows: own deliveries don't ask for a time.") }}
          onRow={(w) => ({ onClick: () => setEditing(w) })}
          columns={[
            {
              title: t("Window"),
              render: (_, w) => <Names en={w.slot_label} ar={w.slot_label_ar} open={() => setEditing(w)} />,
            },
            { title: t("Time"), className: "num", render: (_, w) => `${w.start_time}–${w.end_time}` },
            { title: t("Orders a day"), className: "num", render: (_, w) => w.capacity_per_day ?? t("No limit") },
            { title: t("Status"), render: (_, w) => onOff(Boolean(w.is_active)) },
          ]}
        />
      )}
      {editing && (
        <RowDrawer<Slot>
          title={editing === "new" ? t("New delivery window") : editing.slot_label}
          row={editing === "new" ? null : editing}
          initial={{ is_active: true, sort_order: 0 }}
          queryKey="delivery-slots"
          save={(body, id) =>
            id
              ? unwrap(client.PUT("/api/v1/admin/delivery-slots/{row_id}", { params: { path: { row_id: id } }, body }))
              : unwrap(client.POST("/api/v1/admin/delivery-slots", { body }))
          }
          remove={(id) =>
            unwrap(client.DELETE("/api/v1/admin/delivery-slots/{row_id}", { params: { path: { row_id: id } } }))
          }
          onClose={() => setEditing(null)}
        >
          <Form.Item
            name="slot_label"
            label={t("Name (English)")}
            extra={t("As customers see it, e.g. Morning, 9 am to 12 pm.")}
            rules={[{ required: true, message: t("Name the window.") }]}
          >
            <Input maxLength={60} />
          </Form.Item>
          <Form.Item name="slot_label_ar" label={t("Name (Arabic)")}>
            <Input maxLength={60} dir="rtl" lang="ar" />
          </Form.Item>
          <Flex gap={12} wrap>
            <Form.Item
              name="start_time"
              label={t("Starts")}
              rules={[
                { required: true, pattern: /^([01]\d|2[0-3]):[0-5]\d$/, message: t("24-hour time, e.g. 09:00.") },
              ]}
            >
              <Input placeholder="09:00" style={{ width: 120 }} inputMode="numeric" />
            </Form.Item>
            <Form.Item
              name="end_time"
              label={t("Ends")}
              rules={[
                { required: true, pattern: /^([01]\d|2[0-3]):[0-5]\d$/, message: t("24-hour time, e.g. 12:00.") },
              ]}
            >
              <Input placeholder="12:00" style={{ width: 120 }} inputMode="numeric" />
            </Form.Item>
          </Flex>
          <Form.Item
            name="capacity_per_day"
            label={t("Orders per day")}
            extra={t("Empty: no limit. Full windows show as unavailable.")}
          >
            <InputNumber min={1} max={1000} />
          </Form.Item>
          <Flex gap={24} wrap>
            <Form.Item name="sort_order" label={t("Order in the list")}>
              <InputNumber min={0} max={999} />
            </Form.Item>
            <Form.Item name="is_active" label={t("Offered at checkout")} valuePropName="checked">
              <Switch />
            </Form.Item>
          </Flex>
        </RowDrawer>
      )}
    </Card>
  );
}

/** Edit one row of a small settings table in a drawer; server field errors land on their fields. */
export function RowDrawer<T extends { id: number }>({
  title,
  row,
  initial,
  queryKey,
  save,
  remove,
  onClose,
  children,
}: {
  title: string;
  row: T | null;
  initial: Partial<T>;
  queryKey: string;
  save: (body: T, id?: number) => Promise<T>;
  remove?: (id: number) => Promise<unknown>; // shows Delete for an existing row
  onClose: () => void;
  children: React.ReactNode;
}) {
  const [form] = Form.useForm<T>();
  const queryClient = useQueryClient();
  const { message } = App.useApp();
  const mutation = useMutation({
    mutationFn: (body: T) => save(body, row?.id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: [queryKey] });
      void message.success(t("Saved. Checkout uses it now."));
      onClose();
    },
    onError: (error) =>
      form.setFields(Object.entries(error.fields).map(([name, text]) => ({ name: name as never, errors: [text] }))),
  });
  return (
    <Drawer
      open
      title={title}
      onClose={onClose}
      footer={
        <Flex justify="space-between">
          {row && remove ? (
            <DeleteButton
              name={title}
              onDelete={() => remove(row.id)}
              onDone={() => {
                void queryClient.invalidateQueries({ queryKey: [queryKey] });
                onClose();
              }}
            />
          ) : (
            <span />
          )}
          <Button type="primary" loading={mutation.isPending} onClick={() => form.submit()}>
            {t("Save")}
          </Button>
        </Flex>
      }
    >
      {mutation.error && (
        <Alert type="error" showIcon title={mutation.error.message} style={{ marginBottom: 12 }} role="alert" />
      )}
      <Form<T>
        form={form}
        layout="vertical"
        initialValues={(row ?? initial) as never}
        onFinish={(v) => mutation.mutate(v)}
      >
        {children}
      </Form>
    </Drawer>
  );
}

/** A delivery list name: English (opens the editor) with the Arabic the shop shows underneath. */
function Names({ en, ar, open }: { en: string; ar?: string | null; open: () => void }) {
  return (
    <Flex vertical>
      <Button type="link" style={{ padding: 0, height: "auto", justifyContent: "flex-start" }} onClick={open}>
        {en}
      </Button>
      <Typography.Text type="secondary" style={{ fontSize: 12 }} lang={ar ? "ar" : undefined}>
        {ar || t("No Arabic name")}
      </Typography.Text>
    </Flex>
  );
}
