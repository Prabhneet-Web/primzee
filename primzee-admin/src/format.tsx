import {
  CarOutlined,
  DeleteOutlined,
  CheckCircleOutlined,
  ClockCircleOutlined,
  CloseCircleOutlined,
  DollarOutlined,
  EditOutlined,
  ExperimentOutlined,
  FileSearchOutlined,
  GiftOutlined,
  InboxOutlined,
  MailOutlined,
  QuestionCircleOutlined,
  RollbackOutlined,
  SafetyCertificateOutlined,
  SendOutlined,
  StopOutlined,
  WhatsAppOutlined,
} from "@ant-design/icons";
import { App, Button, Flex, Tag } from "antd";
import dayjs, { type Dayjs } from "dayjs";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { useBlocker } from "react-router";

import { lang, locale, t } from "./i18n";

const qar = new Intl.NumberFormat(locale, { style: "currency", currency: "QAR", maximumFractionDigits: 2 });

/** "129.000" -> "QAR 129.00". Amounts arrive as decimal strings (no float drift on the way in). */
export const money = (amount: string | number | null | undefined) =>
  amount === null || amount === undefined || amount === "" ? "—" : qar.format(Number(amount));

const formats = new Map<string, Intl.NumberFormat>();
/** An amount in a supplier's currency: "EUR 10.00", "USD 3.50" (QAR as money()). */
export const moneyIn = (amount: string | number | null | undefined, currency = "QAR") => {
  if (amount === null || amount === undefined || amount === "") return "—";
  if (!formats.has(currency))
    formats.set(currency, new Intl.NumberFormat(locale, { style: "currency", currency, maximumFractionDigits: 2 }));
  return formats.get(currency)!.format(Number(amount));
};

/** Currencies a supplier can bill in (QAR first; the riyal is pegged to the dollar). */
export const CURRENCIES = ["QAR", "USD", "EUR", "GBP", "AED", "SAR", "KWD", "CNY", "KRW", "JPY", "TRY", "INR"];

/** A headline amount with the currency set small, so the figure itself has the room. */
export function BigMoney({ amount }: { amount: string | number | null | undefined }) {
  if (amount === null || amount === undefined || amount === "") return "—";
  return qar
    .formatToParts(Number(amount))
    .map((part, i) => (part.type === "currency" ? <small key={i}>{part.value}</small> : part.value));
}

const dateTime = new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Qatar" });
const dateOnly = new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeZone: "Asia/Qatar" });

/** Store time (Doha), whatever the staff member's laptop is set to. */
export const when = (iso: string | null | undefined) => (iso ? dateTime.format(new Date(iso)) : "—");
/** Frames don't expire: the API keeps them under the year 9999 (inventory/services.py NO_EXPIRY). */
export const day = (iso: string | null | undefined) =>
  !iso ? "—" : iso.startsWith("9999") ? t("No expiry") : dateOnly.format(new Date(iso));

export const expires = (iso: string) =>
  iso.startsWith("9999") ? t("No expiry") : t("expires {date}", { date: day(iso) });

/** "-2" -> "−2.00", "0" -> "0.00 (no power)". Isolated left-to-right so Arabic text can't flip the sign to the end. */
export function power(value: string | undefined): string {
  const n = Number(value ?? 0);
  if (n === 0) return t("0.00 (no power)");
  return `\u2066${n < 0 ? "−" : "+"}${Math.abs(n).toFixed(2)}\u2069`;
}

export const categoryName = (c: { category_name: string; category_name_ar?: string }) =>
  (lang === "ar" && c.category_name_ar) || c.category_name;

/** What tells one item from the next, as the API names it: "−2.00", "52-18-145", "C · 12 mm". */
export const itemLabel = (label: string) => (label === "0.00" ? power("0") : `\u2066${label}\u2069`);

type Look = { label: string; color: string; icon: ReactNode };

// Status is never colour alone: every tag has a label and an icon.
export const ORDER_STATUS: Record<string, Look> = {
  pending_payment: { label: t("Awaiting payment"), color: "warning", icon: <ClockCircleOutlined aria-hidden /> },
  paid: { label: t("Paid"), color: "processing", icon: <DollarOutlined aria-hidden /> },
  processing: { label: t("To pack"), color: "blue", icon: <InboxOutlined aria-hidden /> },
  packed: { label: t("Packed"), color: "geekblue", icon: <GiftOutlined aria-hidden /> },
  shipped: { label: t("Shipped"), color: "purple", icon: <CarOutlined aria-hidden /> },
  delivered: { label: t("Delivered"), color: "success", icon: <CheckCircleOutlined aria-hidden /> },
  cancelled: { label: t("Cancelled"), color: "default", icon: <StopOutlined aria-hidden /> },
  payment_failed: { label: t("Payment failed"), color: "error", icon: <CloseCircleOutlined aria-hidden /> },
  returned: { label: t("Returned"), color: "default", icon: <RollbackOutlined aria-hidden /> },
  partially_returned: { label: t("Partly returned"), color: "default", icon: <RollbackOutlined aria-hidden /> },
};

export const PAYMENT_STATUS: Record<string, Look> = {
  unpaid: { label: t("Unpaid"), color: "warning", icon: <ClockCircleOutlined aria-hidden /> },
  paid: { label: t("Paid"), color: "success", icon: <CheckCircleOutlined aria-hidden /> },
  refunded: { label: t("Refunded"), color: "default", icon: <RollbackOutlined aria-hidden /> },
  partially_refunded: { label: t("Partly refunded"), color: "default", icon: <RollbackOutlined aria-hidden /> },
  failed: { label: t("Failed"), color: "error", icon: <CloseCircleOutlined aria-hidden /> },
};

export const SHIPMENT_STATUS: Record<string, Look> = {
  label_created: { label: t("Packed, not collected"), color: "geekblue", icon: <GiftOutlined aria-hidden /> },
  in_transit: { label: t("In transit"), color: "purple", icon: <CarOutlined aria-hidden /> },
  delivered: { label: t("Delivered"), color: "success", icon: <CheckCircleOutlined aria-hidden /> },
  returned_to_sender: { label: t("Back in stock"), color: "default", icon: <RollbackOutlined aria-hidden /> },
};

/** Where a banner shows (the API's placement codes). */
export const BANNER_PLACE: Record<string, string> = {
  home_hero: t("Home: hero slides"),
  home_strip: t("Announcement strip (top of every page)"),
  category_top: t("Shop: header"),
  app_welcome: t("App: welcome slides (first open)"),
};

/** Where an order was placed. */
export const CHANNEL: Record<string, string> = { web: t("Website"), app: t("App") };

export const PAYMENT_METHOD: Record<string, string> = {
  card: t("Card"),
  apple_pay: t("Apple Pay"),
  google_pay: t("Google Pay"),
  cash_on_delivery: t("Cash on delivery"),
  gift_card: t("Gift card"),
  wallet: t("Wallet"),
};

/** Presets most people mean by "a period", plus any range. */
export function periodPresets(): { value: string; label: string; from: Dayjs; to: Dayjs }[] {
  const today = dayjs();
  const q = Math.floor(today.month() / 3) * 3;
  return [
    { value: "month", label: t("This month"), from: today.startOf("month"), to: today },
    {
      value: "last_month",
      label: t("Last month"),
      from: today.subtract(1, "month").startOf("month"),
      to: today.subtract(1, "month").endOf("month"),
    },
    { value: "quarter", label: t("This quarter"), from: today.month(q).startOf("month"), to: today },
    { value: "year", label: t("This year"), from: today.startOf("year"), to: today },
    { value: "12m", label: t("Last 12 months"), from: today.subtract(1, "year").add(1, "day"), to: today },
  ];
}

/** Where wallet credit came from. Promo, goodwill and bonus are what PRIMZEE gave; the rest is the customer's own
 * money. */
export const WALLET_SOURCE: Record<string, string> = {
  promo: t("Promotion credit"),
  goodwill: t("From PRIMZEE"),
  bonus: t("Wallet bonus"),
  gift_card: t("Gift card"),
  refund: t("Refund"),
  top_up: t("Card top-up"),
};

/** Where a contact message is. */
export const MESSAGE_STATUS: Record<string, Look> = {
  new: { label: t("New"), color: "processing", icon: <MailOutlined aria-hidden /> },
  open: { label: t("Being answered"), color: "warning", icon: <ClockCircleOutlined aria-hidden /> },
  done: { label: t("Done"), color: "success", icon: <CheckCircleOutlined aria-hidden /> },
};

/** Where a purchase order is. */
export const PO_STATUS: Record<string, Look> = {
  draft: { label: t("Draft"), color: "default", icon: <EditOutlined aria-hidden /> },
  sent: { label: t("Sent, waiting"), color: "processing", icon: <SendOutlined aria-hidden /> },
  partly_received: { label: t("Partly received"), color: "warning", icon: <InboxOutlined aria-hidden /> },
  received: { label: t("Received"), color: "success", icon: <CheckCircleOutlined aria-hidden /> },
  cancelled: { label: t("Cancelled"), color: "default", icon: <StopOutlined aria-hidden /> },
};

/** What happened to wallet credit. */
export const WALLET_ENTRY: Record<string, string> = {
  credited: t("Added"),
  spent: t("Spent"),
  restored: t("Given back (order cancelled)"),
  refunded: t("Given back (return)"),
  expired: t("Expired"),
  withdrawn: t("Paid back"),
  adjusted: t("Taken back by staff"),
};

/** A customer's name, or how to reach them when there isn't one. */
export const customerName = (c: {
  id?: number;
  user_id?: number;
  first_name?: string;
  last_name?: string;
  phone_number?: string | null;
  email?: string | null;
}) => [c.first_name, c.last_name].filter(Boolean).join(" ") || c.phone_number || c.email || `#${c.id ?? c.user_id}`;

/** Why boxes come back (the shopper picks one; their own words, if any, are shown beside it). */
/** wa.me wants the number in digits only. */
export const whatsapp = (phone: string) => `https://wa.me/${phone.replace(/\D/g, "")}`;

/** A mobile to call, plus a WhatsApp chat with it. */
export function Phone({ number }: { number: string | null | undefined }) {
  if (!number) return <>—</>;
  return (
    <Flex gap={12} wrap align="center">
      <a href={`tel:${number}`}>{number}</a>
      <a href={whatsapp(number)} target="_blank" rel="noreferrer">
        <WhatsAppOutlined aria-hidden /> {t("Message on WhatsApp")}
      </a>
    </Flex>
  );
}

export const RETURN_REASON: Record<string, string> = {
  colour: t("Colour not as expected"),
  comfort: t("Not comfortable"),
  wrong_power: t("Ordered the wrong power"),
  damaged: t("Arrived damaged"),
  wrong_item: t("Sent the wrong item"),
  changed_mind: t("Changed their mind"),
  other: t("Something else"),
};

/** Where a pair of prescription glasses is, for staff (optical.models.JobStatus). */
export const JOB_STATUS: Record<string, Look> = {
  check: { label: t("To check"), color: "warning", icon: <FileSearchOutlined aria-hidden /> },
  question: { label: t("Waiting for the customer"), color: "default", icon: <QuestionCircleOutlined aria-hidden /> },
  approved: { label: t("To send to the lab"), color: "processing", icon: <SendOutlined aria-hidden /> },
  at_lab: { label: t("At the lab"), color: "purple", icon: <ExperimentOutlined aria-hidden /> },
  quality: { label: t("Back: quality check"), color: "warning", icon: <SafetyCertificateOutlined aria-hidden /> },
  ready: { label: t("Ready to pack"), color: "success", icon: <CheckCircleOutlined aria-hidden /> },
  cancelled: { label: t("Cancelled"), color: "default", icon: <StopOutlined aria-hidden /> },
};

/** What the glasses are for (optical.models.LensUse). */
export const LENS_USE: Record<string, string> = {
  distance: t("Distance"),
  reading: t("Reading"),
  computer: t("Computer (arm's length)"),
  bifocal: t("Bifocal"),
  progressive: t("Progressive"),
  office: t("Office (desk and near)"),
};

/** How the lenses are made (optical.models.Vision). */
export const VISION: Record<string, string> = {
  single: t("Single vision"),
  bifocal: t("Bifocal"),
  progressive: t("Progressive"),
  office: t("Office"),
};

export const CARRIER: Record<string, string> = {
  aramex: t("Aramex"),
  primzee: t("PRIMZEE's own drivers"),
  pickup: t("Customer collects (pickup)"),
};

export function StatusTag({ status, of = ORDER_STATUS }: { status: string; of?: Record<string, Look> }) {
  const look = of[status] ?? { label: status.replaceAll("_", " "), color: "default", icon: null };
  return (
    <Tag color={look.color} icon={look.icon}>
      {look.label}
    </Tag>
  );
}

/**
 * Delete, after asking. When the API refuses (the record is still used somewhere), its message says where and
 * what to do instead, e.g. "12 orders used this… Switch it off instead."
 */
export function DeleteButton({
  name,
  onDelete,
  onDone,
  label = t("Delete"),
  question,
  detail = t("This can't be undone."),
  iconOnly = false,
}: {
  name: string;
  onDelete: () => Promise<unknown>;
  onDone?: () => void;
  label?: string;
  question?: string;
  detail?: string;
  iconOnly?: boolean;
}) {
  const { modal, message } = App.useApp();
  return (
    <Button
      danger
      icon={<DeleteOutlined aria-hidden />}
      aria-label={iconOnly ? t("{action} “{name}”", { action: label, name }) : undefined}
      onClick={() =>
        modal.confirm({
          title: question ?? t("Delete “{name}”?", { name }),
          content: detail,
          okText: label,
          okButtonProps: { danger: true },
          cancelText: t("Keep it"),
          onOk: async () => {
            try {
              await onDelete();
              void message.success(t("Done."));
              onDone?.();
            } catch (error) {
              modal.warning({ title: t("“{name}” wasn't deleted", { name }), content: (error as Error).message });
            }
          },
        })
      }
    >
      {iconOnly ? null : label}
    </Button>
  );
}

/** Screens with unsaved edits; the shell's one router blocker reads this (a router allows only one blocker). */
const unsaved = new Set<symbol>();

/** [dirty, setDirty] for a form: while dirty, leaving the screen or closing the tab asks first. */
export function useUnsaved() {
  const [dirty, setState] = useState(false);
  const [id] = useState(() => Symbol("unsaved"));
  const setDirty = useCallback(
    (value: boolean) => {
      if (value) unsaved.add(id);
      else unsaved.delete(id);
      setState(value);
    },
    [id],
  );
  useEffect(() => () => void unsaved.delete(id), [id]);
  return [dirty, setDirty] as const;
}

/** Called once, in the shell: "Leave without saving?" before another screen opens or the tab closes. */
export function useLeaveGuard() {
  const { modal } = App.useApp();
  const blocker = useBlocker(({ currentLocation, nextLocation }) => {
    return unsaved.size > 0 && currentLocation.pathname !== nextLocation.pathname;
  });
  const asking = useRef(false);
  useEffect(() => {
    if (blocker.state !== "blocked" || asking.current) return;
    asking.current = true;
    modal.confirm({
      title: t("Leave without saving?"),
      content: t("Your changes on this screen will be lost."),
      okText: t("Leave"),
      okButtonProps: { danger: true },
      cancelText: t("Stay"),
      onOk: () => {
        unsaved.clear();
        blocker.proceed();
      },
      onCancel: () => blocker.reset(),
      afterClose: () => void (asking.current = false),
    });
  }, [blocker, modal]);
  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => {
      if (unsaved.size) event.preventDefault();
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, []);
}
