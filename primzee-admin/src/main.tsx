import "./index.css";

import { MutationCache, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { CompassOutlined } from "@ant-design/icons";
import { App as AntApp, Button, ConfigProvider } from "antd";
import arEG from "antd/locale/ar_EG";
import enGB from "antd/locale/en_GB";
import dayjs from "dayjs";
import "dayjs/locale/ar";
import { lazy, StrictMode, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { createBrowserRouter, Link, RouterProvider } from "react-router";

import { ApiFailure } from "./api";
import { Login, useCan } from "./auth";
import { lang, t } from "./i18n";
// Pages load on first visit: the dashboard's chart library never reaches the orders screens.
const Dashboard = lazy(() => import("./pages/Dashboard").then((m) => ({ default: m.Dashboard })));
const Orders = lazy(() => import("./pages/Orders").then((m) => ({ default: m.Orders })));
const PackingSlips = lazy(() => import("./pages/OrdersBulk").then((m) => ({ default: m.PackingSlips })));
const OrderDetail = lazy(() => import("./pages/OrderDetail").then((m) => ({ default: m.OrderDetail })));
const SiteText = lazy(() => import("./pages/SiteText").then((m) => ({ default: m.SiteText })));
const MessageWording = lazy(() => import("./pages/MessageWording").then((m) => ({ default: m.MessageWording })));
const ContentPages = lazy(() => import("./pages/ContentPages").then((m) => ({ default: m.ContentPages })));
const ContentPageEditor = lazy(() => import("./pages/ContentPages").then((m) => ({ default: m.ContentPageEditor })));
const Media = lazy(() => import("./pages/Media").then((m) => ({ default: m.Media })));
const Products = lazy(() => import("./pages/Products").then((m) => ({ default: m.Products })));
const ProductEditor = lazy(() => import("./pages/ProductEditor").then((m) => ({ default: m.ProductEditor })));
const Categories = lazy(() => import("./pages/Categories").then((m) => ({ default: m.Categories })));
const Options = lazy(() => import("./pages/Options").then((m) => ({ default: m.Options })));
const Stock = lazy(() => import("./pages/Inventory").then((m) => ({ default: m.Stock })));
const Receive = lazy(() => import("./pages/Inventory").then((m) => ({ default: m.Receive })));
const BatchPage = lazy(() => import("./pages/Batches").then((m) => ({ default: m.BatchPage })));
const StockCountPage = lazy(() => import("./pages/Counts").then((m) => ({ default: m.StockCountPage })));
const Warehouses = lazy(() => import("./pages/Warehouses").then((m) => ({ default: m.Warehouses })));
const WarehousePage = lazy(() => import("./pages/Warehouses").then((m) => ({ default: m.WarehousePage })));
const ShelfLabels = lazy(() => import("./pages/Warehouses").then((m) => ({ default: m.ShelfLabels })));
const Transfers = lazy(() => import("./pages/Transfers").then((m) => ({ default: m.Transfers })));
const NewTransfer = lazy(() => import("./pages/Transfers").then((m) => ({ default: m.NewTransfer })));
const TransferPage = lazy(() => import("./pages/Transfers").then((m) => ({ default: m.TransferPage })));
const Messages = lazy(() => import("./pages/Messages").then((m) => ({ default: m.Messages })));
const FollowUps = lazy(() => import("./pages/FollowUps").then((m) => ({ default: m.FollowUps })));
const GlassesQueue = lazy(() => import("./pages/Glasses").then((m) => ({ default: m.GlassesQueue })));
const GlassesJob = lazy(() => import("./pages/Glasses").then((m) => ({ default: m.GlassesJob })));
const LensSetup = lazy(() => import("./pages/Glasses").then((m) => ({ default: m.LensSetup })));
const Refills = lazy(() => import("./pages/Refills").then((m) => ({ default: m.Refills })));
const Deliveries = lazy(() => import("./pages/Deliveries").then((m) => ({ default: m.Deliveries })));
const PurchaseOrders = lazy(() => import("./pages/Purchasing").then((m) => ({ default: m.PurchaseOrders })));
const PurchaseOrderPage = lazy(() => import("./pages/Purchasing").then((m) => ({ default: m.PurchaseOrderPage })));
const Returns = lazy(() => import("./pages/Returns").then((m) => ({ default: m.Returns })));
const ReturnDetail = lazy(() => import("./pages/Returns").then((m) => ({ default: m.ReturnDetail })));
const Refunds = lazy(() => import("./pages/Returns").then((m) => ({ default: m.Refunds })));
const Customers = lazy(() => import("./pages/People").then((m) => ({ default: m.Customers })));
const CustomerDetail = lazy(() => import("./pages/People").then((m) => ({ default: m.CustomerDetail })));
const StaffList = lazy(() => import("./pages/People").then((m) => ({ default: m.StaffList })));
const AuditLog = lazy(() => import("./pages/Activity").then((m) => ({ default: m.Activity })));
const Reviews = lazy(() => import("./pages/Reviews").then((m) => ({ default: m.Reviews })));
const RewardTiers = lazy(() => import("./pages/Loyalty").then((m) => ({ default: m.RewardTiers })));
const GiftCards = lazy(() => import("./pages/Loyalty").then((m) => ({ default: m.GiftCards })));
const Wallets = lazy(() => import("./pages/Wallets").then((m) => ({ default: m.Wallets })));
const Questions = lazy(() => import("./pages/Questions").then((m) => ({ default: m.Questions })));
const Reports = lazy(() => import("./pages/Reports").then((m) => ({ default: m.Reports })));
const Settings = lazy(() => import("./pages/Settings").then((m) => ({ default: m.Settings })));
const ShippingMethods = lazy(() => import("./pages/Settings").then((m) => ({ default: m.ShippingMethods })));
const TryOn = lazy(() => import("./pages/TryOn").then((m) => ({ default: m.TryOn })));
const Banners = lazy(() => import("./pages/Marketing").then((m) => ({ default: m.Banners })));
const Promotions = lazy(() => import("./pages/Marketing").then((m) => ({ default: m.Promotions })));
const PromotionEditor = lazy(() => import("./pages/Marketing").then((m) => ({ default: m.PromotionEditor })));
import { Shell } from "./Shell";
import { NoAccess, State } from "./states";
import { primzeeTheme } from "./theme";

if (lang === "ar") dayjs.locale("ar");

// Reports keep a minute's answer between tab switches (staleTime on each). Any save anywhere can change the books
// (an order, refund, cost or expense), so every successful save marks them out of date.
const REPORT = /^(analytics-|accounts-overview$|trial-balance$|campaigns$)/;
// Tables, once per frame after the page changes or resizes:
// - AntD copies each column title (select-all checkboxes too) into a hidden row it measures widths with; inert keeps
//   keyboard focus out of that copy (axe: aria-hidden-focus). ponytail: drop once antd stops copying controls.
// - A table that has to scroll sideways (a phone, a narrow window, 200% zoom) becomes one Tab stop, so it can be
//   scrolled with the arrow keys; one that fits gets no extra stop (axe: scrollable-region-focusable).
// - Tabs too many for the width: AntD puts its "…" button inside role=tablist, where only tabs may be; the role moves
//   to the inner list that holds just the tabs (axe: aria-required-children).
let queued = false;
const tidyTables = () => {
  queued = false;
  document.querySelectorAll(".ant-tabs-nav[role=tablist]").forEach((nav) => {
    const list = nav.querySelector(".ant-tabs-nav-list");
    if (!list) return;
    for (const { name, value } of [...nav.attributes].filter((a) => a.name === "role" || a.name.startsWith("aria-"))) {
      list.setAttribute(name, value); // role and its aria-* (orientation…) travel together
      nav.removeAttribute(name);
    }
  });
  document.querySelectorAll(".ant-table-measure-row:not([inert])").forEach((row) => row.setAttribute("inert", ""));
  document.querySelectorAll<HTMLElement>(".ant-table-content, .ant-table-wrapper").forEach((box) => {
    const scrolls = box.scrollWidth > box.clientWidth;
    if (scrolls && !box.hasAttribute("tabindex")) {
      box.tabIndex = 0;
      box.setAttribute("role", "region");
      box.setAttribute("aria-label", t("Table: scroll sideways to see more"));
    } else if (!scrolls && box.getAttribute("role") === "region") {
      box.removeAttribute("tabindex");
      box.removeAttribute("role");
      box.removeAttribute("aria-label");
    }
  });
};
const tidySoon = () => {
  if (!queued) {
    queued = true;
    requestAnimationFrame(tidyTables);
  }
};
new MutationObserver(tidySoon).observe(document.body, { childList: true, subtree: true });
addEventListener("resize", tidySoon);

// Number boxes (every InputNumber) take what an Arabic keyboard types: ٠-٩ and ۰-۹ become 0-9 and ٫ a decimal point,
// before AntD reads the box (it drops what it can't parse, so "١٢٫٥" would empty the box or turn into 125).
// ٠ is U+0660 and ۰ U+06F0, so % 16 is the digit. The prototype setter skips React's copy of the old value, so React
// still sees a change.
const setBoxValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
addEventListener(
  "input",
  (e) => {
    const box = e.target as HTMLInputElement;
    if (box.getAttribute("role") !== "spinbutton" || !/[٠-٩۰-۹٫]/.test(box.value)) return;
    const caret = box.selectionStart;
    setBoxValue.call(
      box,
      box.value.replace(/[٠-٩۰-۹٫]/g, (c) => (c === "٫" ? "." : String(c.charCodeAt(0) % 16))),
    );
    box.setSelectionRange(caret, caret); // same length, so the caret stays put
  },
  true, // capture: before React's own listener
);

const queryClient: QueryClient = new QueryClient({
  mutationCache: new MutationCache({
    onSuccess: () => queryClient.invalidateQueries({ predicate: (q) => REPORT.test(String(q.queryKey[0])) }),
  }),
  defaultOptions: {
    // Client errors (4xx) won't fix themselves: show them at once. Network and 5xx get two retries.
    queries: {
      retry: (n, error) => !(error instanceof ApiFailure && error.status >= 400 && error.status < 500) && n < 2,
    },
    // Offline, a save fails at once with "Can't reach PRIMZEE…" instead of waiting silently for the network
    // (TanStack's default), which lost the change for staff who gave up and closed the tab.
    mutations: { networkMode: "always" },
  },
});

/** A page the role can't use says so (the API refuses it anyway). */
function Allowed({ permission, children }: { permission: string; children: ReactNode }) {
  const can = useCan();
  return can(permission) ? children : <NoAccess />;
}

const router = createBrowserRouter([
  { path: "/login", element: <Login /> },
  {
    path: "/",
    element: <Shell />,
    children: [
      {
        index: true,
        element: (
          <Allowed permission="dashboard.view">
            <Dashboard />
          </Allowed>
        ),
      },
      {
        path: "orders",
        element: (
          <Allowed permission="orders.view">
            <Orders />
          </Allowed>
        ),
      },
      {
        path: "orders/print",
        element: (
          <Allowed permission="orders.view">
            <PackingSlips />
          </Allowed>
        ),
      },
      {
        path: "orders/:number",
        element: (
          <Allowed permission="orders.view">
            <OrderDetail />
          </Allowed>
        ),
      },
      {
        path: "content/text",
        element: (
          <Allowed permission="content.update">
            <SiteText />
          </Allowed>
        ),
      },
      {
        path: "content/messages",
        element: (
          <Allowed permission="content.update">
            <MessageWording />
          </Allowed>
        ),
      },
      {
        path: "content/pages",
        element: (
          <Allowed permission="content.update">
            <ContentPages />
          </Allowed>
        ),
      },
      {
        path: "content/pages/:slug",
        element: (
          <Allowed permission="content.update">
            <ContentPageEditor />
          </Allowed>
        ),
      },
      {
        path: "content/media",
        element: (
          <Allowed permission="content.update">
            <Media />
          </Allowed>
        ),
      },
      {
        path: "marketing/banners",
        element: (
          <Allowed permission="marketing.view">
            <Banners />
          </Allowed>
        ),
      },
      {
        path: "marketing/promotions",
        element: (
          <Allowed permission="marketing.view">
            <Promotions />
          </Allowed>
        ),
      },
      {
        path: "marketing/promotions/:id",
        element: (
          <Allowed permission="marketing.view">
            <PromotionEditor />
          </Allowed>
        ),
      },
      {
        path: "marketing/rewards",
        element: (
          <Allowed permission="settings.update">
            <RewardTiers />
          </Allowed>
        ),
      },
      {
        path: "marketing/gift-cards",
        element: (
          <Allowed permission="marketing.view">
            <GiftCards />
          </Allowed>
        ),
      },
      {
        path: "settings",
        element: (
          <Allowed permission="settings.update">
            <Settings />
          </Allowed>
        ),
      },
      {
        path: "settings/delivery",
        element: (
          <Allowed permission="settings.update">
            <ShippingMethods />
          </Allowed>
        ),
      },
      {
        path: "catalog/products",
        element: (
          <Allowed permission="catalog.view">
            <Products />
          </Allowed>
        ),
      },
      {
        path: "catalog/products/:id",
        element: (
          <Allowed permission="catalog.view">
            <ProductEditor />
          </Allowed>
        ),
      },
      {
        path: "catalog/categories",
        element: (
          <Allowed permission="catalog.view">
            <Categories />
          </Allowed>
        ),
      },
      {
        path: "catalog/lenses",
        element: (
          <Allowed permission="catalog.view|prescriptions.check">
            <LensSetup />
          </Allowed>
        ),
      },
      {
        path: "glasses",
        element: (
          <Allowed permission="prescriptions.check">
            <GlassesQueue />
          </Allowed>
        ),
      },
      {
        path: "glasses/:id",
        element: (
          <Allowed permission="prescriptions.check">
            <GlassesJob />
          </Allowed>
        ),
      },
      {
        path: "catalog/options",
        element: (
          <Allowed permission="catalog.view">
            <Options />
          </Allowed>
        ),
      },
      {
        path: "catalog/tryon",
        element: (
          <Allowed permission="tryon.publish">
            <TryOn />
          </Allowed>
        ),
      },
      {
        path: "inventory",
        element: (
          <Allowed permission="inventory.view">
            <Stock />
          </Allowed>
        ),
      },
      {
        path: "inventory/receive",
        element: (
          <Allowed permission="inventory.update">
            <Receive />
          </Allowed>
        ),
      },
      {
        path: "purchase-orders",
        element: (
          <Allowed permission="inventory.view|reports.finance">
            <PurchaseOrders />
          </Allowed>
        ),
      },
      {
        path: "purchase-orders/:id",
        element: (
          <Allowed permission="inventory.view|reports.finance">
            <PurchaseOrderPage />
          </Allowed>
        ),
      },
      {
        path: "inventory/counts/:id",
        element: (
          <Allowed permission="inventory.view">
            <StockCountPage />
          </Allowed>
        ),
      },
      {
        path: "inventory/warehouses",
        element: (
          <Allowed permission="inventory.view">
            <Warehouses />
          </Allowed>
        ),
      },
      {
        path: "inventory/warehouses/:id",
        element: (
          <Allowed permission="inventory.view">
            <WarehousePage />
          </Allowed>
        ),
      },
      {
        path: "inventory/warehouses/:id/labels",
        element: (
          <Allowed permission="inventory.view">
            <ShelfLabels />
          </Allowed>
        ),
      },
      {
        path: "inventory/transfers",
        element: (
          <Allowed permission="inventory.view">
            <Transfers />
          </Allowed>
        ),
      },
      {
        path: "inventory/transfers/new",
        element: (
          <Allowed permission="inventory.update">
            <NewTransfer />
          </Allowed>
        ),
      },
      {
        path: "inventory/transfers/:id",
        element: (
          <Allowed permission="inventory.view">
            <TransferPage />
          </Allowed>
        ),
      },
      {
        path: "inventory/batches/:id",
        element: (
          <Allowed permission="inventory.view">
            <BatchPage />
          </Allowed>
        ),
      },
      {
        path: "deliveries",
        element: (
          <Allowed permission="orders.view">
            <Deliveries />
          </Allowed>
        ),
      },
      {
        path: "refills",
        element: (
          <Allowed permission="customers.view">
            <Refills />
          </Allowed>
        ),
      },
      {
        path: "follow-ups",
        element: (
          <Allowed permission="dashboard.view">
            <FollowUps />
          </Allowed>
        ),
      },
      {
        path: "messages",
        element: (
          <Allowed permission="messages.handle">
            <Messages />
          </Allowed>
        ),
      },
      {
        path: "returns",
        element: (
          <Allowed permission="returns.view">
            <Returns />
          </Allowed>
        ),
      },
      {
        path: "returns/:number",
        element: (
          <Allowed permission="returns.view">
            <ReturnDetail />
          </Allowed>
        ),
      },
      {
        path: "refunds",
        element: (
          <Allowed permission="orders.refund">
            <Refunds />
          </Allowed>
        ),
      },
      {
        path: "customers",
        element: (
          <Allowed permission="customers.view">
            <Customers />
          </Allowed>
        ),
      },
      {
        path: "customers/:id",
        element: (
          <Allowed permission="customers.view">
            <CustomerDetail />
          </Allowed>
        ),
      },
      {
        path: "wallets",
        element: (
          <Allowed permission="customers.view">
            <Wallets />
          </Allowed>
        ),
      },
      {
        path: "staff",
        element: (
          <Allowed permission="staff.manage">
            <StaffList />
          </Allowed>
        ),
      },
      {
        path: "audit",
        element: (
          <Allowed permission="audit.view">
            <AuditLog />
          </Allowed>
        ),
      },
      {
        path: "reviews",
        element: (
          <Allowed permission="reviews.moderate">
            <Reviews />
          </Allowed>
        ),
      },
      {
        path: "reviews/questions",
        element: (
          <Allowed permission="reviews.moderate">
            <Questions />
          </Allowed>
        ),
      },
      {
        path: "reports",
        element: (
          <Allowed permission="reports.view">
            <Reports />
          </Allowed>
        ),
      },
      {
        path: "*",
        element: (
          <State
            icon={<CompassOutlined />}
            title={t("This page doesn't exist.")}
            actions={
              <Link to="/">
                <Button type="primary">{t("Go to the dashboard")}</Button>
              </Link>
            }
          >
            {t("The link may be old or mistyped. Everything is in the menu.")}
          </State>
        ),
      },
    ],
  },
]);

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <ConfigProvider
      theme={primzeeTheme}
      locale={lang === "ar" ? arEG : enGB}
      direction={lang === "ar" ? "rtl" : "ltr"}
      drawer={{ mask: { closable: false } }} // a stray click outside never throws away what was typed;
      modal={{ mask: { closable: false } }} // Escape, the X and Cancel still close on purpose
      tag={{ variant: "filled" }} // soft tinted pills, no outline
    >
      <AntApp>
        <QueryClientProvider client={queryClient}>
          <RouterProvider router={router} />
        </QueryClientProvider>
      </AntApp>
    </ConfigProvider>
  </StrictMode>,
);
