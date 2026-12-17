import {
  AppstoreOutlined,
  BarChartOutlined,
  DatabaseOutlined,
  EyeOutlined,
  FileSearchOutlined,
  FontSizeOutlined,
  HistoryOutlined,
  RollbackOutlined,
  SettingOutlined,
  ShoppingOutlined,
  TagsOutlined,
  TeamOutlined,
  UserOutlined,
} from "@ant-design/icons";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Button, Empty, Flex, Input, Pagination, Segmented, Select, Tooltip, Typography } from "antd";
import { Fragment, useEffect, useState, type ReactNode } from "react";
import { Link, useSearchParams } from "react-router";

import { client, unwrap, type Schemas } from "../api";
import { money, when } from "../format";
import { lang, locale, t } from "../i18n";
import { Loading } from "../loading";
import { ErrorState } from "../states";

type Row = Schemas["AuditRow"];

/** Areas of the shop, each one or more action prefixes. */
const AREAS: { value: string; label: string; icon: ReactNode }[] = [
  { value: "order.", label: t("Orders"), icon: <ShoppingOutlined /> },
  { value: "return.,refund.", label: t("Returns and refunds"), icon: <RollbackOutlined /> },
  { value: "catalog.", label: t("Products"), icon: <AppstoreOutlined /> },
  {
    value: "inventory.,purchase_order.,supplier_price.,warehouse.,shelf.,transfer.",
    label: t("Stock"),
    icon: <DatabaseOutlined />,
  },
  { value: "promotion.,coupon.,banner.,gift_card.", label: t("Marketing"), icon: <TagsOutlined /> },
  { value: "content.", label: t("Website"), icon: <FontSizeOutlined /> },
  { value: "customer.,wallet.,review.,question.,message.", label: t("Customers"), icon: <UserOutlined /> },
  { value: "staff.", label: t("Staff"), icon: <TeamOutlined /> },
  {
    value: "settings.,shipping.,pickup_points.,delivery_slots.,reward_tiers.",
    label: t("Settings"),
    icon: <SettingOutlined />,
  },
  { value: "lab_job.,prescription.,lenses.", label: t("Prescription glasses"), icon: <FileSearchOutlined /> },
  { value: "tryon.", label: t("Try-on"), icon: <EyeOutlined /> },
  { value: "accounts.", label: t("Accounts"), icon: <BarChartOutlined /> },
];
const areaOf = (code: string) =>
  AREAS.find((a) => a.value.split(",").some((p) => code.startsWith(p))) ?? {
    value: "",
    label: "",
    icon: <HistoryOutlined />,
  };

/** What happened, in words. {target} becomes a link to the record when it still exists. */
const ACTIONS: Record<string, string> = {
  "order.pack": t("packed order {target}"),
  "order.ship": t("shipped order {target}"),
  "order.deliver": t("marked order {target} as delivered"),
  "order.refill_contacted": t("contacted the customer of {target} about a refill"),
  "order.driver": t("set the driver for {target}"),
  "order.cancel": t("cancelled order {target}"),
  "return.approve": t("approved return {target}"),
  "return.reject": t("declined return {target}"),
  "return.receive": t("recorded the boxes back for return {target}"),
  "return.refund": t("refunded return {target}"),
  "refund.issue": t("sent the refund for order {target}"),
  "refund.confirm": t("confirmed the bank transfer for order {target}"),
  "catalog.product_create": t("added product {target}"),
  "catalog.product_update": t("changed product {target}"),
  "catalog.product_delete": t("deleted product {target}"),
  "catalog.variant_create": t("added {target}"),
  "catalog.variant_update": t("changed {target}"),
  "catalog.skus_generate": t("added powers and box sizes to {target}"),
  "catalog.skus_update": t("changed prices or availability for {target}"),
  "catalog.brand_create": t("added brand {target}"),
  "catalog.brand_update": t("changed brand {target}"),
  "catalog.brand_delete": t("deleted brand {target}"),
  "catalog.option_create": t("added option {target}"),
  "catalog.option_update": t("changed option {target}"),
  "catalog.category_update": t("changed category {target}"),
  "catalog.category_on": t("switched on {target} for shoppers"),
  "catalog.category_off": t("hid {target} from shoppers"),
  "catalog.skus_add": t("added items to {target}"),
  "inventory.receive": t("received stock of {target}"),
  "inventory.adjust": t("changed the stock of {target}"),
  "inventory.reorder_level": t("changed the low-stock alert for {target}"),
  "inventory.lot_cost": t("set a batch's box cost"),
  "inventory.recall": t("recalled batch {target}"),
  "inventory.recall_lifted": t("lifted the recall of batch {target}"),
  "catalog.markdown": t("marked down {target}"),
  "catalog.markdown_ended": t("ended the markdown of {target}"),
  "message.update": t("updated the message from {target}"),
  "purchase_order.create": t("made purchase order {target}"),
  "purchase_order.update": t("changed purchase order {target}"),
  "purchase_order.delete": t("deleted purchase order {target}"),
  "purchase_order.send": t("sent purchase order {target}"),
  "purchase_order.receive": t("received a delivery for {target}"),
  "purchase_order.close": t("closed purchase order {target}"),
  "supplier_price.save": t("set the supplier price {target}"),
  "inventory.count_start": t("started stock count {target}"),
  "inventory.count_apply": t("applied stock count {target}"),
  "inventory.count_cancel": t("cancelled stock count {target}"),
  "inventory.move": t("moved boxes of {target} to another shelf"),
  "warehouse.create": t("added warehouse {target}"),
  "warehouse.update": t("changed warehouse {target}"),
  "warehouse.shelves": t("added shelves to {target}"),
  "shelf.off": t("switched off shelf {target}"),
  "shelf.on": t("switched shelf {target} back on"),
  "transfer.send": t("sent transfer {target}"),
  "transfer.receive": t("received transfer {target}"),
  "transfer.cancel": t("cancelled transfer {target}"),
  "supplier_price.delete": t("removed the supplier price {target}"),
  "message.note": t("added a note to the message from {target}"),
  "accounts.expense_create": t("added an expense"),
  "accounts.expense_update": t("changed an expense"),
  "accounts.expense_delete": t("deleted an expense"),
  "accounts.transfer_create": t("recorded a transfer"),
  "accounts.transfer_delete": t("removed a transfer"),
  "accounts.supplier_create": t("added a supplier"),
  "accounts.supplier_update": t("changed a supplier"),
  "accounts.bill_create": t("added a bill"),
  "accounts.bill_update": t("changed a bill"),
  "accounts.bill_delete": t("deleted a bill"),
  "accounts.supplier_payment_create": t("recorded a payment to a supplier"),
  "accounts.supplier_payment_delete": t("deleted a payment to a supplier"),
  "accounts.adjustment_create": t("added an adjustment"),
  "accounts.adjustment_delete": t("deleted an adjustment"),
  "accounts.close": t("closed the books"),
  "accounts.reopen": t("reopened closed months"),
  "accounts.bank_import": t("imported a bank statement"),
  "accounts.bank_match": t("matched a bank statement line"),
  "accounts.bank_unmatch": t("unmatched a bank statement line"),
  "accounts.bank_record": t("recorded a bank statement line"),
  "accounts.bank_line_delete": t("removed a bank statement line"),
  "promotion.create": t("created promotion {target}"),
  "promotion.update": t("changed promotion {target}"),
  "promotion.delete": t("deleted promotion {target}"),
  "coupon.create": t("added code {target}"),
  "coupon.update": t("changed code {target}"),
  "coupon.delete": t("deleted code {target}"),
  "banner.create": t("added banner {target}"),
  "banner.update": t("changed banner {target}"),
  "banner.delete": t("deleted banner {target}"),
  "gift_card.void": t("cancelled gift card {target}"),
  "gift_card.resend": t("emailed gift card {target} again"),
  "content.text": t("changed website text {target}"),
  "content.text_reset": t("put website text {target} back to the original"),
  "content.page_create": t("created page {target}"),
  "content.page_update": t("changed page {target}"),
  "content.page_delete": t("deleted page {target}"),
  "content.media_upload": t("uploaded image {target}"),
  "content.media_delete": t("deleted image {target}"),
  "customer.update": t("changed the details of {target}"),
  "customer.points": t("changed the reward points of {target}"),
  "customer.export": t("downloaded the personal data of {target}"),
  "customer.erase": t("erased the personal data of {target}"),
  "wallet.adjust": t("changed the wallet credit of {target}"),
  "wallet.credit_requested": t("asked to add wallet credit for {target} (needs approval)"),
  "wallet.credit_approved": t("approved wallet credit for {target}"),
  "wallet.credit_rejected": t("turned down wallet credit for {target}"),
  "wallet.withdraw": t("paid back wallet credit to {target}"),
  "review.approved": t("approved a review of {target}"),
  "review.rejected": t("declined a review of {target}"),
  "question.published": t("answered a question about {target}"),
  "question.rejected": t("declined a question about {target}"),
  "staff.invite": t("invited {target}"),
  "staff.update": t("changed the access of {target}"),
  "staff.password_link": t("sent a new password link to {target}"),
  "staff.add": t("added {target} to staff"),
  "staff.password_set": t("set a new password for {target}"),
  "staff.two_step_on": t("switched on two-step sign-in"),
  "staff.two_step_off": t("switched off two-step sign-in"),
  "staff.two_step_reset": t("reset two-step sign-in for {target}"),
  "staff.password_changed": t("changed their own password"),
  "staff.remove": t("removed {target} from staff"),
  "settings.update": t("changed the setting “{target}”"),
  "settings.reset": t("put the setting “{target}” back to the default"),
  "shipping.create": t("added delivery option {target}"),
  "shipping.update": t("changed delivery option {target}"),
  "shipping.delete": t("deleted delivery option {target}"),
  "pickup_points.delete": t("deleted pickup point {target}"),
  "delivery_slots.delete": t("deleted delivery window {target}"),
  "reward_tiers.delete": t("deleted reward level {target}"),
  "pickup_points.create": t("added pickup point {target}"),
  "pickup_points.update": t("changed pickup point {target}"),
  "delivery_slots.create": t("added delivery window {target}"),
  "delivery_slots.update": t("changed delivery window {target}"),
  "reward_tiers.create": t("added reward level {target}"),
  "reward_tiers.update": t("changed reward level {target}"),
  "lenses.package_add": t("added lenses {target}"),
  "lenses.package_edit": t("changed lenses {target}"),
  "lenses.package_delete": t("deleted lenses {target}"),
  "lenses.extra_add": t("added lens treatment {target}"),
  "lenses.extra_edit": t("changed lens treatment {target}"),
  "lenses.extra_delete": t("deleted lens treatment {target}"),
  "lenses.lab_add": t("added lab {target}"),
  "lenses.lab_edit": t("changed lab {target}"),
  "prescription.opened": t("opened the prescription for order {target}"),
  "prescription.file_viewed": t("looked at the prescription the customer sent for order {target}"),
  "prescription.corrected": t("changed the prescription for order {target}"),
  "lab_job.approve": t("approved the prescription for order {target}"),
  "lab_job.ask": t("asked the customer about the prescription for order {target}"),
  "lab_job.send": t("sent the glasses for order {target} to the lab"),
  "lab_job.arrived": t("received the glasses for order {target} from the lab"),
  "lab_job.inspect": t("checked the glasses for order {target}"),
  "tryon.texture": t("changed the try-on look of {target}"),
  "tryon.publish": t("published the try-on ({target})"),
};

function href(kind: string, key: string): string | null {
  const [group, setting] = key.split(":");
  const to: Record<string, string> = {
    order: `/orders/${key}`,
    return: `/returns/${key}`,
    product: `/catalog/products/${key}`,
    option: `/catalog/options?list=${key}`,
    category: "/catalog/categories",
    promotion: `/marketing/promotions/${key}`,
    banner: "/marketing/banners",
    page: `/content/pages/${key}`,
    staff: "/staff",
    customer: `/customers/${key}`,
    delivery: "/settings/delivery",
    reward_level: "/marketing/rewards",
    gift_card: `/marketing/gift-cards?q=${key}`,
    tryon: "/catalog/tryon",
    lab_job: `/glasses/${key}`,
    lenses: "/catalog/lenses",
    setting: `/settings?section=${group}&focus=${setting}`,
    site_text: `/content/text?q=${encodeURIComponent(key)}`,
    review: "/reviews",
    question: "/reviews/questions",
    brand: "/catalog/options?list=brands",
    batch: `/inventory/batches/${key}`,
    message: `/messages?status=all&open=${key}`,
    purchase_order: `/purchase-orders/${key}`,
    supplier_price: "/purchase-orders?tab=prices",
    stock_count: `/inventory/counts/${key}`,
    warehouse: `/inventory/warehouses/${key}`,
    transfer: `/inventory/transfers/${key}`,
  };
  return to[kind] ?? null;
}

/** change_set keys staff may want to see, in words; the rest is already in the sentence or technical. */
const DETAILS: Record<string, string> = {
  tracking_number: t("Waybill number"),
  reason: t("Reason"),
  note: t("Note"),
  delta: t("Boxes (+ add, − remove)"),
  lot: t("Batch"),
  boxes: t("Boxes"),
  status: t("Status"),
  value: t("New value"),
  value_ar: t("Arabic"),
  roles: t("Roles"),
  email: t("Email"),
  to: t("Sent to"),
  points: t("Points"),
  amount: t("Amount"),
  balance: t("Left on it"),
  price_amount: t("Price"),
  compare_at_amount: t("“Was” price"),
  count: t("Items"),
  created: t("Items created"),
  power_from: t("Power from"),
  power_to: t("Power to"),
  shades: t("Shades"),
  version: t("Version"),
  opacity: t("Colour strength"),
  is_active: t("On"),
  base_rate_amount: t("Price"),
  free_shipping_threshold: t("Free from"),
  estimated_days_min: t("Arrives in (from)"),
  estimated_days_max: t("(to)"),
  order_limit: t("Orders a day"),
};
const MONEY = new Set([
  "amount",
  "balance",
  "price_amount",
  "compare_at_amount",
  "base_rate_amount",
  "free_shipping_threshold",
]);

function shown(key: string, value: unknown): string {
  if (value === null || value === undefined || value === "") return "—";
  if (value === true || value === "True") return t("Yes");
  if (value === false || value === "False") return t("No");
  if (MONEY.has(key)) return money(String(value));
  if (key === "opacity") return `${Math.round(Number(value) * 100)}%`;
  if (Array.isArray(value)) return value.every((v) => typeof v !== "object") ? value.join(", ") : String(value.length);
  if (typeof value === "object") return JSON.stringify(value);
  return String(value);
}

const day = new Intl.DateTimeFormat(locale, { timeZone: "Asia/Qatar", weekday: "long", day: "numeric", month: "long" });
const time = new Intl.DateTimeFormat(locale, { timeZone: "Asia/Qatar", hour: "2-digit", minute: "2-digit" });
const dayKey = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Qatar" }); // 2026-11-21, for grouping

function dayLabel(iso: string, today: string, yesterday: string) {
  const k = dayKey.format(new Date(iso));
  return k === today ? t("Today") : k === yesterday ? t("Yesterday") : day.format(new Date(iso));
}

/** One change, as a sentence: who did what to which record, with the details a click away. */
function Entry({ row, texts }: { row: Row; texts: Record<string, string> }) {
  const [open, setOpen] = useState(false);
  const area = areaOf(row.action_code);
  const who = row.actor_name || row.actor || t("The system");
  const template = ACTIONS[row.action_code] ?? `${row.action_code.replaceAll(/[._]/g, " ")} {target}`;
  const [before, after = ""] = template.split("{target}");
  let words = row.target || t("a record");
  if (row.link_kind === "site_text" && texts[row.link_key]) words = `“${texts[row.link_key].slice(0, 60)}”`;
  if (row.action_code.startsWith("content.media_")) words = words.split("/").pop() ?? words;
  const to = row.link_kind ? href(row.link_kind, row.link_key) : null;
  const details = Object.entries(row.change_set && typeof row.change_set === "object" ? row.change_set : {}).filter(
    ([k]) => k in DETAILS,
  );
  return (
    <li className="activity">
      <span className="job-icon small" aria-hidden>
        {area.icon}
      </span>
      <div className="activity__body">
        <p className="activity__what">
          <Tooltip title={row.actor ?? undefined}>
            <strong>{who}</strong>
          </Tooltip>{" "}
          {before}
          {template.includes("{target}") && (to ? <Link to={to}>{words}</Link> : <strong>{words}</strong>)}
          {after}
        </p>
        {open && (
          <dl className="activity__details">
            {details.map(([k, v]) => (
              <Fragment key={k}>
                <dt>{DETAILS[k]}</dt>
                <dd className="num">{shown(k, v)}</dd>
              </Fragment>
            ))}
            {row.ip_address && (
              <>
                <dt>{t("From (internet address)")}</dt>
                <dd className="num">{row.ip_address}</dd>
              </>
            )}
          </dl>
        )}
      </div>
      <Flex vertical align="flex-end" gap={2} style={{ flex: "none" }}>
        <Tooltip title={when(row.created_at)}>
          <Typography.Text type="secondary" className="num">
            {time.format(new Date(row.created_at))}
          </Typography.Text>
        </Tooltip>
        {details.length > 0 && (
          <Button
            type="link"
            size="small"
            style={{ paddingInline: 0 }}
            onClick={() => setOpen((o) => !o)}
            aria-expanded={open}
          >
            {open ? t("Hide details") : t("Details")}
          </Button>
        )}
      </Flex>
    </li>
  );
}

/** Every change made in the admin, newest first, grouped by day: who did what, and when. */
export function Activity() {
  const [params, setParams] = useSearchParams();
  const page = Number(params.get("page") ?? 1);
  const days = params.get("days") ?? "30";
  const query = {
    actor: params.get("actor") || undefined,
    action: params.get("action") || undefined,
    days: days ? Number(days) : undefined,
    page,
  };
  const rows = useQuery({
    queryKey: ["audit", query],
    queryFn: () => unwrap(client.GET("/api/v1/admin/audit", { params: { query } })),
    placeholderData: keepPreviousData,
  });
  // Website text changes show the words themselves, not their key (loaded only when the page lists one).
  const [texts, setTexts] = useState<Record<string, string>>({});
  const needsTexts = rows.data?.results.some((r) => r.link_kind === "site_text");
  useEffect(() => {
    if (needsTexts)
      void import("../content").then((m) =>
        setTexts(Object.fromEntries(m.ENTRIES.map((e) => [e.key, (lang === "ar" && e.ar) || e.en]))),
      );
  }, [needsTexts]);
  const set = (k: string, v: string) => {
    const next = new URLSearchParams(window.location.search);
    if (v || k === "days") next.set(k, v);
    else next.delete(k);
    next.delete("page");
    setParams(next);
  };
  const [now] = useState(() => Date.now());
  const today = dayKey.format(now);
  const yesterday = dayKey.format(now - 86_400_000);
  const results = rows.data?.results ?? [];
  const groups = results.reduce<{ label: string; rows: Row[] }[]>((all, r) => {
    const label = dayLabel(r.created_at, today, yesterday);
    if (all.at(-1)?.label === label) all.at(-1)!.rows.push(r);
    else all.push({ label, rows: [r] });
    return all;
  }, []);

  return (
    <>
      <Typography.Title level={1} style={{ marginTop: 0 }}>
        {t("Activity log")}
      </Typography.Title>
      <Typography.Paragraph type="secondary" className="intro">
        {t("Every change made in this admin: who did what, and when. Click a name to open it.")}
      </Typography.Paragraph>
      <search>
        <Flex wrap gap={8} style={{ marginBottom: 20 }}>
          <Input.Search
            key={params.get("actor") ?? ""}
            aria-label={t("Who")}
            placeholder={t("Who: name or email")}
            allowClear
            defaultValue={params.get("actor") ?? ""}
            onSearch={(v) => set("actor", v.trim())}
            style={{ width: 240 }}
          />
          <Select
            aria-label={t("Area")}
            virtual={false} // a short list: every area is in the page, so it can also be found by scrolling or tests
            value={params.get("action") ?? ""}
            onChange={(v: string) => set("action", v)}
            style={{ width: 220 }}
            options={[{ value: "", label: t("Everything") }, ...AREAS.map((a) => ({ value: a.value, label: a.label }))]}
          />
          <Segmented
            aria-label={t("Period")}
            value={days}
            onChange={(v) => set("days", String(v))}
            options={[
              { label: t("7 days"), value: "7" },
              { label: t("30 days"), value: "30" },
              { label: t("90 days"), value: "90" },
              { label: t("All time"), value: "" },
            ]}
          />
        </Flex>
      </search>
      {rows.error ? (
        <ErrorState error={rows.error} retry={() => rows.refetch()} />
      ) : !rows.data ? (
        <Loading shape="table" />
      ) : results.length === 0 ? (
        <Empty description={t("Nothing changed in this period.")} />
      ) : (
        <div className="activity-days" aria-busy={rows.isFetching}>
          {groups.map((g) => (
            <section key={g.label} aria-label={g.label}>
              <h2 className="activity-day">{g.label}</h2>
              <ul className="plain-list activity-list">
                {g.rows.map((r) => (
                  <Entry key={r.id} row={r} texts={texts} />
                ))}
              </ul>
            </section>
          ))}
          <Pagination
            style={{ marginTop: 20 }}
            current={page}
            pageSize={25}
            total={rows.data.count}
            showSizeChanger={false}
            showTotal={(n) => t("{n} changes", { n })}
            onChange={(p) => {
              const next = new URLSearchParams(window.location.search);
              next.set("page", String(p));
              setParams(next);
            }}
          />
        </div>
      )}
    </>
  );
}
