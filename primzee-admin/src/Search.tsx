import {
  AppstoreOutlined,
  BgColorsOutlined,
  CarOutlined,
  FileTextOutlined,
  FlagOutlined,
  FontSizeOutlined,
  GiftOutlined,
  RollbackOutlined,
  SearchOutlined,
  SettingOutlined,
  ShoppingOutlined,
  TagsOutlined,
  TeamOutlined,
  TrophyOutlined,
  UserOutlined,
  CompassOutlined,
} from "@ant-design/icons";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { AutoComplete, Input, type RefSelectProps } from "antd";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useNavigate } from "react-router";

import { client, unwrap, type Schemas } from "./api";
import { useCan } from "./auth";
import type { TextEntry } from "./content";
import { BANNER_PLACE } from "./format";
import { lang, t } from "./i18n";

type Hit = { id: string; group: string; icon: ReactNode; title: string; subtitle?: string; to: string };
type Place = { title: string; to: string; permission: string; words?: string };

/** Screens and the jobs on them, so "pickup", "receive", "invite" or "jobs" lead straight there. */
const PLACES: Place[] = [
  { title: t("Dashboard"), to: "/", permission: "dashboard.view" },
  { title: t("Jobs to do"), to: "/?view=jobs", permission: "dashboard.view", words: "tasks todo work" },
  { title: t("Reports"), to: "/reports", permission: "reports.view", words: "sales csv export" },
  {
    title: t("Accounts"),
    to: "/reports?tab=overview",
    permission: "reports.finance",
    words: "profit loss balance sheet journal accounting ledger books",
  },
  {
    title: t("Expenses"),
    to: "/reports?tab=spending",
    permission: "reports.finance",
    words: "rent salary costs spend",
  },
  {
    title: t("Bills to pay"),
    to: "/reports?tab=spending",
    permission: "reports.finance",
    words: "bills invoices suppliers payable due overdue",
  },
  {
    title: t("Bank"),
    to: "/reports?tab=bank",
    permission: "reports.finance",
    words: "bank statement reconcile match csv",
  },
  {
    title: t("Month end"),
    to: "/reports?tab=monthend",
    permission: "reports.finance",
    words: "close month lock period reopen",
  },
  {
    title: t("Trial balance"),
    to: "/reports?tab=journal",
    permission: "reports.finance",
    words: "trial balance ledger adjustment journal accountant",
  },
  {
    title: t("Cash with couriers"),
    to: "/reports?tab=cash",
    permission: "reports.finance",
    words: "cod remittance payout bank",
  },
  { title: t("Orders"), to: "/orders", permission: "orders.view" },
  { title: t("Orders to pack"), to: "/orders?status=processing", permission: "orders.view", words: "packing slips" },
  {
    title: t("Glasses to make"),
    to: "/glasses",
    permission: "prescriptions.check",
    words: "optician check prescription lab work order",
  },
  { title: t("Returns"), to: "/returns", permission: "returns.view" },
  { title: t("Refunds"), to: "/refunds", permission: "orders.refund", words: "money back bank transfer" },
  { title: t("Products"), to: "/catalog/products", permission: "catalog.view" },
  { title: t("New product"), to: "/catalog/products/new", permission: "catalog.update", words: "add create" },
  {
    title: t("Categories"),
    to: "/catalog/categories",
    permission: "catalog.view",
    words: "lenses glasses eyelashes lashes frames switch on off sell",
  },
  {
    title: t("Prescription lenses"),
    to: "/catalog/lenses",
    permission: "catalog.view|prescriptions.check",
    words: "glasses lens packages index coatings tints treatments lab",
  },
  { title: t("Stock"), to: "/inventory", permission: "inventory.view", words: "inventory boxes" },
  { title: t("Stock expiring soon"), to: "/inventory?tab=lots", permission: "inventory.view", words: "batches expiry" },
  {
    title: t("Receive stock"),
    to: "/inventory/receive",
    permission: "inventory.update",
    words: "scan delivery supplier",
  },
  { title: t("Colours and options"), to: "/catalog/options", permission: "catalog.view", words: "families colour" },
  { title: t("Try-on"), to: "/catalog/tryon", permission: "tryon.publish", words: "virtual camera" },
  { title: t("Customers"), to: "/customers", permission: "customers.view" },
  { title: t("Wallets"), to: "/wallets", permission: "customers.view", words: "store credit balance expiring" },
  { title: t("Messages"), to: "/messages", permission: "messages.handle", words: "contact complaints inbox support" },
  {
    title: t("Purchase orders"),
    to: "/purchase-orders",
    permission: "inventory.view|reports.finance",
    words: "po buy supplier order deliveries",
  },
  {
    title: t("What to order"),
    to: "/purchase-orders?tab=plan",
    permission: "inventory.view",
    words: "reorder buy plan",
  },
  { title: t("Follow-ups"), to: "/follow-ups", permission: "dashboard.view", words: "tasks to do reminders notes" },
  { title: t("Deliveries"), to: "/deliveries", permission: "orders.view", words: "drivers run sheet same day route" },
  { title: t("Refills due"), to: "/refills", permission: "customers.view", words: "run out reorder lenses remind" },
  { title: t("Stock counts"), to: "/inventory?tab=counts", permission: "inventory.view", words: "stocktake count" },
  {
    title: t("Warehouses"),
    to: "/inventory/warehouses",
    permission: "inventory.view",
    words: "warehouse shelves shelf location aisle rack put away labels",
  },
  { title: t("Transfers"), to: "/inventory/transfers", permission: "inventory.view", words: "transfer move send" },
  {
    title: t("Supplier prices"),
    to: "/purchase-orders?tab=prices",
    permission: "inventory.view",
    words: "cost price list",
  },
  {
    title: t("Sell before expiry"),
    to: "/inventory?tab=radar",
    permission: "inventory.view",
    words: "expiry radar markdown discount batches",
  },
  { title: t("Reviews"), to: "/reviews", permission: "reviews.moderate" },
  { title: t("Questions"), to: "/reviews/questions", permission: "reviews.moderate" },
  { title: t("Promotions"), to: "/marketing/promotions", permission: "marketing.view", words: "discount coupon code" },
  { title: t("New promotion"), to: "/marketing/promotions/new", permission: "marketing.update", words: "discount" },
  { title: t("Banners"), to: "/marketing/banners", permission: "marketing.view", words: "hero announcement" },
  { title: t("Rewards"), to: "/marketing/rewards", permission: "settings.update", words: "points levels tiers" },
  { title: t("Gift cards"), to: "/marketing/gift-cards", permission: "marketing.view" },
  { title: t("Website text"), to: "/content/text", permission: "content.update", words: "words copy translation" },
  {
    title: t("Messages to customers"),
    to: "/content/messages",
    permission: "content.update",
    words: "email whatsapp templates wording",
  },
  { title: t("Pages"), to: "/content/pages", permission: "content.update", words: "faq legal privacy terms" },
  { title: t("Images"), to: "/content/media", permission: "content.update", words: "upload photos pictures" },
  { title: t("Shop settings"), to: "/settings", permission: "settings.update" },
  {
    title: t("Home page and menus"),
    to: "/settings?section=website",
    permission: "settings.update",
    words: "menu links",
  },
  { title: t("Lists"), to: "/settings?section=lists", permission: "settings.update", words: "topics reasons" },
  { title: t("Delivery options"), to: "/settings/delivery", permission: "settings.update", words: "shipping" },
  { title: t("Pickup points"), to: "/settings/delivery", permission: "settings.update", words: "collect" },
  { title: t("Delivery windows"), to: "/settings/delivery", permission: "settings.update", words: "time slots" },
  { title: t("Staff"), to: "/staff", permission: "staff.manage", words: "team users roles" },
  { title: t("Add staff"), to: "/staff", permission: "staff.manage", words: "invite new user" },
  {
    title: t("Set a new password"),
    to: "/staff",
    permission: "staff.manage",
    words: "reset forgot password locked out",
  },
  { title: t("Activity log"), to: "/audit", permission: "audit.view", words: "audit history who changed" },
];

/** What each kind of API hit opens, with its group name and icon. */
const KINDS: Record<string, { group: string; icon: ReactNode; to: (key: string, q: string) => string }> = {
  order: { group: t("Orders"), icon: <ShoppingOutlined />, to: (k) => `/orders/${k}` },
  customer: { group: t("Customers"), icon: <UserOutlined />, to: (k) => `/customers/${k}` },
  product: { group: t("Products"), icon: <AppstoreOutlined />, to: (k) => `/catalog/products/${k}` },
  option: { group: t("Colours and options"), icon: <BgColorsOutlined />, to: (k) => `/catalog/options?list=${k}` },
  return: { group: t("Returns"), icon: <RollbackOutlined />, to: (k) => `/returns/${k}` },
  promotion: { group: t("Promotions"), icon: <TagsOutlined />, to: (k) => `/marketing/promotions/${k}` },
  gift_card: {
    group: t("Gift cards"),
    icon: <GiftOutlined />,
    to: (_, q) => `/marketing/gift-cards?q=${encodeURIComponent(q)}`,
  },
  banner: { group: t("Banners"), icon: <FlagOutlined />, to: () => "/marketing/banners" },
  page: { group: t("Pages"), icon: <FileTextOutlined />, to: (k) => `/content/pages/${k}` },
  staff: { group: t("Staff"), icon: <TeamOutlined />, to: () => "/staff" },
  delivery: { group: t("Delivery options"), icon: <CarOutlined />, to: () => "/settings/delivery" },
  reward_level: { group: t("Rewards"), icon: <TrophyOutlined />, to: () => "/marketing/rewards" },
};

const fold = (s: string) => s.toLocaleLowerCase().normalize("NFKD").replace(/[ً-ٟ]/g, ""); // no Arabic tashkeel
const matches = (q: string, ...texts: (string | undefined)[]) => texts.some((x) => x && fold(x).includes(q));

/** Debounced: the API is asked once typing pauses, not on every key. */
function useSettled(value: string, ms = 250) {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), ms);
    return () => clearTimeout(timer);
  }, [value, ms]);
  return settled;
}

/**
 * One box for everything: orders, customers, products, returns, promotions, staff, delivery… (API), plus every
 * setting, every admin screen and every word of website text (matched here). Ctrl+K or "/" jumps to it.
 */
export function Search({ onDone }: { onDone?: () => void }) {
  const can = useCan();
  const navigate = useNavigate();
  const box = useRef<RefSelectProps>(null);
  const [q, setQ] = useState("");
  const words = useSettled(q.trim());
  const wanted = words.length >= 2;
  const hits = useQuery({
    queryKey: ["search", words],
    queryFn: () => unwrap(client.GET("/api/v1/admin/search", { params: { query: { q: words } } })),
    enabled: wanted,
    placeholderData: keepPreviousData,
    staleTime: 30_000,
  });
  const settings = useQuery({
    queryKey: ["settings"],
    queryFn: () => unwrap(client.GET("/api/v1/admin/settings")),
    enabled: wanted && can("settings.update"),
    staleTime: 5 * 60_000,
  });
  // Website text (both languages) loads the first time someone searches, not with every page.
  const [texts, setTexts] = useState<{ entries: TextEntry[]; sections: Record<string, string> } | null>(null);
  useEffect(() => {
    if (wanted && texts === null && can("content.update"))
      void import("./content").then((m) => setTexts({ entries: m.ENTRIES, sections: m.SECTIONS }));
  }, [wanted, texts, can]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = e.target instanceof HTMLElement && e.target.closest("input, textarea, [contenteditable]");
      if ((e.key === "k" && (e.metaKey || e.ctrlKey)) || (e.key === "/" && !typing)) {
        e.preventDefault();
        box.current?.focus();
      }
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, []);

  const f = fold(words);
  const results: Hit[] = !wanted
    ? []
    : [
        ...(hits.data ?? []).flatMap((h: Schemas["SearchHit"], i) => {
          const kind = KINDS[h.kind];
          return kind
            ? [
                {
                  id: `api-${i}`,
                  group: kind.group,
                  icon: kind.icon,
                  title: h.title,
                  subtitle: h.kind === "banner" ? (BANNER_PLACE[h.subtitle] ?? h.subtitle) : h.subtitle,
                  to: kind.to(h.key, words),
                },
              ]
            : [];
        }),
        ...(settings.data ?? [])
          .filter((s) => matches(f, s.title, s.hint, s.key.replaceAll("_", " ")))
          .slice(0, 6)
          .map((s) => ({
            id: `setting-${s.key}`,
            group: t("Settings"),
            icon: <SettingOutlined />,
            title: s.title,
            subtitle: s.hint,
            to: `/settings?section=${s.group}&focus=${s.key}`,
          })),
        ...PLACES.filter((p) => can(p.permission) && matches(f, p.title, p.words))
          .slice(0, 5)
          .map((p, i) => ({
            id: `place-${i}`,
            group: t("Screens"),
            icon: <CompassOutlined />,
            title: p.title,
            to: p.to,
          })),
        ...(texts?.entries ?? [])
          .filter((e) => matches(f, e.en, e.ar))
          .slice(0, 5)
          .map((e) => ({
            id: `text-${e.key}`,
            group: t("Website text"),
            icon: <FontSizeOutlined />,
            title: lang === "ar" ? e.ar || e.en : e.en || e.ar,
            subtitle: texts?.sections[e.section] ?? e.section, // where on the website, in words
            to: `/content/text?q=${encodeURIComponent(words)}`,
          })),
      ];
  // The full lists, for when the few best matches aren't enough.
  const all = [
    { to: "/orders", label: t("All orders matching “{q}”", { q: words }), permission: "orders.view" },
    { to: "/customers", label: t("All customers matching “{q}”", { q: words }), permission: "customers.view" },
    { to: "/catalog/products", label: t("All products matching “{q}”", { q: words }), permission: "catalog.view" },
  ].filter((x) => wanted && can(x.permission));

  const groups = [...new Set(results.map((r) => r.group))];
  const options = [
    ...groups.map((g) => ({
      label: g,
      options: results
        .filter((r) => r.group === g)
        .map((r) => ({
          value: r.to + "#" + r.id,
          label: (
            <div className="search-hit">
              <span className="search-hit__icon" aria-hidden>
                {r.icon}
              </span>
              <span className="search-hit__text">
                <span>{r.title}</span>
                {r.subtitle && <small>{r.subtitle}</small>}
              </span>
            </div>
          ),
        })),
    })),
    ...(all.length
      ? [
          {
            label: t("See everything"),
            options: all.map((x) => ({
              value: `${x.to}?q=${encodeURIComponent(words)}#all`,
              label: (
                <div className="search-hit">
                  <span className="search-hit__icon" aria-hidden>
                    <SearchOutlined />
                  </span>
                  <span className="search-hit__text">{x.label}</span>
                </div>
              ),
            })),
          },
        ]
      : []),
  ];
  const searching = wanted && (hits.isFetching || words !== q.trim());

  return (
    <search style={{ flex: 1, maxWidth: 520, minWidth: 0 }}>
      <AutoComplete
        ref={box}
        defaultActiveFirstOption // Enter opens the best match; also keeps the list's accessibility pointer valid
        listHeight={Math.min(520, innerHeight - 140)}
        value={q}
        onSearch={setQ}
        options={options}
        onSelect={(value: string) => {
          navigate(value.split("#")[0]);
          setQ("");
          box.current?.blur();
          onDone?.();
        }}
        notFoundContent={
          wanted && !searching
            ? t("Nothing found for “{q}”. Try an order number, phone, name, product or setting.", { q: words })
            : null
        }
        classNames={{ popup: { root: "search-popup" } }}
        style={{ width: "100%" }}
      >
        <Input
          prefix={<SearchOutlined aria-hidden />}
          suffix={<kbd className="search-kbd">{/Mac|iPhone|iPad/.test(navigator.userAgent) ? "⌘K" : "Ctrl K"}</kbd>}
          placeholder={t("Search everything: orders, customers, products, settings…")}
          aria-label={t("Search everything")}
          allowClear
        />
      </AutoComplete>
    </search>
  );
}
