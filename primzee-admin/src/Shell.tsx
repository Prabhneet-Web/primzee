import {
  AppstoreOutlined,
  AuditOutlined,
  BarChartOutlined,
  BgColorsOutlined,
  CarOutlined,
  CloseOutlined,
  ContainerOutlined,
  DatabaseOutlined,
  DownOutlined,
  ExperimentOutlined,
  EyeOutlined,
  FileSearchOutlined,
  FileTextOutlined,
  FlagOutlined,
  FontSizeOutlined,
  GiftOutlined,
  GlobalOutlined,
  HomeOutlined,
  LockOutlined,
  SafetyOutlined,
  LogoutOutlined,
  MenuOutlined,
  PictureOutlined,
  QuestionCircleOutlined,
  MailOutlined,
  ReloadOutlined,
  CheckSquareOutlined,
  ShoppingCartOutlined,
  RollbackOutlined,
  ScanOutlined,
  SettingOutlined,
  SwapOutlined,
  ShoppingOutlined,
  ShopOutlined,
  StarOutlined,
  TagsOutlined,
  TeamOutlined,
  TrophyOutlined,
  UndoOutlined,
  UserOutlined,
  WalletOutlined,
} from "@ant-design/icons";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { App, Avatar, Badge, Button, Dropdown, Flex, Grid, Layout, Menu, Modal, Typography } from "antd";
import { Suspense, useState, type ReactNode } from "react";
import { Navigate, Outlet, useLocation, useNavigate } from "react-router";

import { ApiFailure, client, hasSession, unwrap, type Schemas } from "./api";
import { ChangePasswordForm, ChooseOwnPassword, MustSetUpTwoStep, TwoStepPanel, useCan, useMe } from "./auth";
import { useLeaveGuard } from "./format";
import { Search } from "./Search";
import { lang, setLang, t } from "./i18n";
import { AppLoading, Loading, TopBar } from "./loading";
import { Logo } from "./Logo";
import { ErrorState, NoAccess } from "./states";

type Todo = Schemas["Todo"];
type Section = {
  path: string;
  label: string;
  icon: ReactNode;
  permission: string;
  badge?: (todo: Todo) => number; // work waiting in that section
};

/** The menu, grouped the way a shop owner thinks about the business. Each item needs its permission. */
const GROUPS: { title?: string; items: Section[] }[] = [
  {
    items: [
      { path: "/", label: t("Dashboard"), icon: <HomeOutlined aria-hidden />, permission: "dashboard.view" },
      {
        path: "/follow-ups",
        label: t("Follow-ups"),
        icon: <CheckSquareOutlined aria-hidden />,
        permission: "dashboard.view",
        badge: (d) => d.follow_ups,
      },
      { path: "/reports", label: t("Reports"), icon: <BarChartOutlined aria-hidden />, permission: "reports.view" },
    ],
  },
  {
    title: t("Sales"),
    items: [
      {
        path: "/orders",
        label: t("Orders"),
        icon: <ShoppingOutlined aria-hidden />,
        permission: "orders.view",
        badge: (d) => d.to_pack + d.to_ship,
      },
      {
        path: "/glasses",
        label: t("Glasses to make"),
        icon: <FileSearchOutlined aria-hidden />,
        permission: "prescriptions.check",
        badge: (d) => d.glasses,
      },
      { path: "/deliveries", label: t("Deliveries"), icon: <CarOutlined aria-hidden />, permission: "orders.view" },
      {
        path: "/returns",
        label: t("Returns"),
        icon: <RollbackOutlined aria-hidden />,
        permission: "returns.view",
        badge: (d) => d.returns,
      },
      {
        path: "/refunds",
        label: t("Refunds"),
        icon: <UndoOutlined aria-hidden />,
        permission: "orders.refund",
        badge: (d) => d.refunds,
      },
    ],
  },
  {
    title: t("Products and stock"),
    items: [
      {
        path: "/catalog/products",
        label: t("Products"),
        icon: <AppstoreOutlined aria-hidden />,
        permission: "catalog.view",
      },
      {
        path: "/catalog/categories",
        label: t("Categories"),
        icon: <ShopOutlined aria-hidden />,
        permission: "catalog.view",
      },
      {
        path: "/catalog/lenses",
        label: t("Prescription lenses"),
        icon: <ExperimentOutlined aria-hidden />,
        permission: "catalog.view",
      },
      { path: "/inventory", label: t("Stock"), icon: <DatabaseOutlined aria-hidden />, permission: "inventory.view" },
      {
        path: "/inventory/receive",
        label: t("Receive stock"),
        icon: <ScanOutlined aria-hidden />,
        permission: "inventory.update",
      },
      {
        path: "/inventory/warehouses",
        label: t("Warehouses"),
        icon: <ContainerOutlined aria-hidden />,
        permission: "inventory.view",
      },
      {
        path: "/inventory/transfers",
        label: t("Transfers"),
        icon: <SwapOutlined aria-hidden />,
        permission: "inventory.view",
        badge: (d) => d.transfers,
      },
      {
        path: "/purchase-orders",
        label: t("Purchase orders"),
        icon: <ShoppingCartOutlined aria-hidden />,
        permission: "inventory.view|reports.finance",
        badge: (d) => d.late_deliveries,
      },
      {
        path: "/catalog/options",
        label: t("Colours and options"),
        icon: <BgColorsOutlined aria-hidden />,
        permission: "catalog.view",
      },
      { path: "/catalog/tryon", label: t("Try-on"), icon: <EyeOutlined aria-hidden />, permission: "tryon.publish" },
    ],
  },
  {
    title: t("Customers"),
    items: [
      { path: "/customers", label: t("Customers"), icon: <UserOutlined aria-hidden />, permission: "customers.view" },
      {
        path: "/refills",
        label: t("Refills due"),
        icon: <ReloadOutlined aria-hidden />,
        permission: "customers.view",
      },
      {
        path: "/messages",
        label: t("Messages"),
        icon: <MailOutlined aria-hidden />,
        permission: "messages.handle",
        badge: (d) => d.messages,
      },
      { path: "/wallets", label: t("Wallets"), icon: <WalletOutlined aria-hidden />, permission: "customers.view" },
      {
        path: "/reviews",
        label: t("Reviews"),
        icon: <StarOutlined aria-hidden />,
        permission: "reviews.moderate",
        badge: (d) => d.reviews,
      },
      {
        path: "/reviews/questions",
        label: t("Questions"),
        icon: <QuestionCircleOutlined aria-hidden />,
        permission: "reviews.moderate",
        badge: (d) => d.questions,
      },
    ],
  },
  {
    title: t("Marketing"),
    items: [
      {
        path: "/marketing/promotions",
        label: t("Promotions"),
        icon: <TagsOutlined aria-hidden />,
        permission: "marketing.view",
      },
      {
        path: "/marketing/banners",
        label: t("Banners"),
        icon: <FlagOutlined aria-hidden />,
        permission: "marketing.view",
      },
      {
        path: "/marketing/rewards",
        label: t("Rewards"),
        icon: <TrophyOutlined aria-hidden />,
        permission: "settings.update",
      },
      {
        path: "/marketing/gift-cards",
        label: t("Gift cards"),
        icon: <GiftOutlined aria-hidden />,
        permission: "marketing.view",
      },
    ],
  },
  {
    title: t("Website"),
    items: [
      {
        path: "/content/text",
        label: t("Website text"),
        icon: <FontSizeOutlined aria-hidden />,
        permission: "content.update",
      },
      {
        path: "/content/messages",
        label: t("Messages to customers"),
        icon: <MailOutlined aria-hidden />,
        permission: "content.update",
      },
      {
        path: "/content/pages",
        label: t("Pages"),
        icon: <FileTextOutlined aria-hidden />,
        permission: "content.update",
      },
      {
        path: "/content/media",
        label: t("Images"),
        icon: <PictureOutlined aria-hidden />,
        permission: "content.update",
      },
    ],
  },
  {
    title: t("Settings"),
    items: [
      {
        path: "/settings",
        label: t("Shop settings"),
        icon: <SettingOutlined aria-hidden />,
        permission: "settings.update",
      },
      {
        path: "/settings/delivery",
        label: t("Delivery options"),
        icon: <CarOutlined aria-hidden />,
        permission: "settings.update",
      },
      { path: "/staff", label: t("Staff"), icon: <TeamOutlined aria-hidden />, permission: "staff.manage" },
      { path: "/audit", label: t("Activity log"), icon: <AuditOutlined aria-hidden />, permission: "audit.view" },
    ],
  },
];

/** Counts behind the menu badges and the dashboard's "Jobs to do"; refreshed every minute. */
export function useBadges(enabled: boolean) {
  return useQuery({
    queryKey: ["badges"],
    queryFn: () => unwrap(client.GET("/api/v1/admin/badges")),
    enabled,
    refetchInterval: 60_000,
  });
}

export function Shell() {
  useLeaveGuard();
  const me = useMe();
  const can = useCan();
  const location = useLocation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const screens = Grid.useBreakpoint();
  const [narrow, setNarrow] = useState(false); // below 992px the menu slides over the page
  const [open, setOpen] = useState(false);
  const [changing, setChanging] = useState(false); // the "Change password" dialog
  const { message } = App.useApp();
  const badges = useBadges(can("dashboard.view") && !me.data?.must_change_password && !me.data?.must_set_up_two_step);
  const [twoStep, setTwoStep] = useState(false); // the "Two-step sign-in" dialog
  const next = encodeURIComponent(location.pathname + location.search);

  if (!hasSession() || (me.error instanceof ApiFailure && me.error.status === 401))
    return <Navigate to={`/login?next=${next}`} replace />;
  if (me.isPending) return <AppLoading />;
  const signOut = async () => {
    await client.POST("/api/v1/auth/logout").catch(() => undefined); // offline: still leave for the sign-in page
    queryClient.clear();
    navigate("/login", { replace: true });
  };
  if (me.error)
    return (
      <ErrorState
        page
        error={me.error}
        retry={() => me.refetch()}
        actions={<Button onClick={() => void signOut()}>{t("Sign out")}</Button>}
      />
    );
  if (me.data.must_change_password) return <ChooseOwnPassword onSignOut={() => void signOut()} />;
  if (me.data.must_set_up_two_step) return <MustSetUpTwoStep onSignOut={() => void signOut()} />;

  // Staff who see the money get the full books; the rest only sales and stock reports.
  const named = (s: Section) => (s.path === "/reports" && can("reports.finance") ? { ...s, label: t("Accounts") } : s);
  const groups = GROUPS.map((g) => ({ ...g, items: g.items.filter((s) => can(s.permission)).map(named) })).filter(
    (g) => g.items.length,
  );
  const sections = groups.flatMap((g) => g.items);
  // The most specific section wins: /settings/delivery is "Delivery options", not "Shop settings".
  const current = sections
    .filter((s) => (s.path === "/" ? location.pathname === "/" : location.pathname.startsWith(s.path)))
    .sort((a, b) => b.path.length - a.path.length)[0];
  const item = (s: Section) => {
    const n = badges.data && s.badge ? s.badge(badges.data) : 0;
    return {
      key: s.path,
      icon: s.icon,
      label: (
        <Flex justify="space-between" align="center" gap={8}>
          <span>{s.label}</span>
          {n > 0 && (
            <Badge count={n} overflowCount={99} aria-label={t("{n} waiting", { n })} style={{ boxShadow: "none" }} />
          )}
        </Flex>
      ),
    };
  };
  const name = [me.data.first_name, me.data.last_name].filter(Boolean).join(" ") || me.data.email;
  const roles = me.data.roles.map((r) => t(r)).join(", ") || t("No role");

  return (
    <Layout style={{ minHeight: "100dvh" }}>
      <TopBar />
      <a href="#main" className="skip-link">
        {t("Skip to content")}
      </a>
      {narrow && open && (
        <div
          aria-hidden
          onClick={() => setOpen(false)}
          style={{ position: "fixed", inset: 0, background: "rgba(10,10,11,.45)", zIndex: 99 }}
        />
      )}
      <Layout.Sider
        id="sections"
        breakpoint="lg"
        collapsedWidth={0}
        width={248}
        trigger={null}
        theme="dark"
        collapsed={narrow && !open}
        onBreakpoint={(below) => {
          setNarrow(below);
          setOpen(false);
        }}
        className="sider"
        style={
          narrow
            ? { position: "fixed", insetBlock: 0, zIndex: 100, overflowY: "auto" }
            : { position: "sticky", top: 0, height: "100dvh", overflowY: "auto" }
        }
        onKeyDown={(e) => e.key === "Escape" && setOpen(false)}
      >
        <div className="sider-brand">
          <Logo tone="white" />
          <small>{t("ADMIN")}</small>
        </div>
        <nav aria-label={t("Sections")}>
          <Menu
            theme="dark"
            mode="inline"
            selectedKeys={current ? [current.path] : []}
            items={groups.map((g, i) =>
              g.title
                ? { type: "group" as const, key: `g${i}`, label: g.title, children: g.items.map(item) }
                : { type: "group" as const, key: `g${i}`, children: g.items.map(item) },
            )}
            onClick={({ key }) => {
              setOpen(false);
              navigate(key);
            }}
          />
        </nav>
      </Layout.Sider>
      <Layout>
        <Layout.Header className="topbar">
          <Flex align="center" gap={12} style={{ height: "100%" }}>
            {narrow && (
              <Button
                icon={open ? <CloseOutlined aria-hidden /> : <MenuOutlined aria-hidden />}
                aria-label={open ? t("Close menu") : t("Open menu")}
                aria-expanded={open}
                aria-controls="sections"
                onClick={() => setOpen((o) => !o)}
              />
            )}
            <Search />
            <Flex align="center" gap={8} style={{ marginInlineStart: "auto" }}>
              <Button
                icon={<GlobalOutlined aria-hidden />}
                onClick={() => setLang(lang === "ar" ? "en" : "ar")}
                aria-label={lang === "ar" ? "Switch to English" : "التبديل إلى العربية"}
              >
                {screens.sm && <span lang={lang === "ar" ? "en" : "ar"}>{lang === "ar" ? "English" : "العربية"}</span>}
              </Button>
              <Dropdown
                trigger={["click"]}
                menu={{
                  items: [
                    {
                      key: "who",
                      disabled: true,
                      label: (
                        <Flex vertical style={{ color: "#1B181B", cursor: "default" }}>
                          <strong>{name}</strong>
                          <span style={{ color: "#625D63" }}>{me.data.email}</span>
                          <span style={{ color: "#625D63" }}>{roles}</span>
                        </Flex>
                      ),
                    },
                    { type: "divider" },
                    {
                      key: "password",
                      icon: <LockOutlined aria-hidden />,
                      label: t("Change password"),
                      onClick: () => setChanging(true),
                    },
                    {
                      key: "two-step",
                      icon: <SafetyOutlined aria-hidden />,
                      label: me.data.two_step_on ? t("Two-step sign-in (on)") : t("Set up two-step sign-in"),
                      onClick: () => setTwoStep(true),
                    },
                    { key: "out", icon: <LogoutOutlined aria-hidden />, label: t("Sign out"), onClick: signOut },
                  ],
                }}
              >
                <Button
                  type="text"
                  aria-label={screens.md ? undefined : t("Your account")} // wide: named by the name it shows
                  style={{ paddingInline: 6, height: 44 }}
                >
                  <Flex align="center" gap={8}>
                    <Avatar size={32} style={{ background: "#5A2D4E" }} aria-hidden>
                      {name.slice(0, 1).toUpperCase()}
                    </Avatar>
                    {screens.md && (
                      <Typography.Text ellipsis style={{ maxWidth: 160 }}>
                        {name}
                      </Typography.Text>
                    )}
                    <DownOutlined aria-hidden style={{ fontSize: 10 }} />
                  </Flex>
                </Button>
              </Dropdown>
            </Flex>
          </Flex>
        </Layout.Header>
        <Layout.Content style={{ padding: screens.md ? "28px 32px" : "20px 16px" }}>
          {/* Layout.Content is the page's one main landmark; this is only the skip link's target. */}
          <div id="main" tabIndex={-1} style={{ maxWidth: 1440, marginInline: "auto", outline: "none" }}>
            {sections.length ? (
              <Suspense fallback={<Loading shape="page" />}>
                <Outlet />
              </Suspense>
            ) : (
              <NoAccess title={t("Your account has no admin role yet. Ask the owner to give you one.")} />
            )}
          </div>
        </Layout.Content>
      </Layout>
      <Modal
        open={twoStep}
        title={t("Two-step sign-in")}
        onCancel={() => setTwoStep(false)}
        footer={null}
        destroyOnHidden
      >
        <TwoStepPanel onDone={() => setTwoStep(false)} />
      </Modal>
      <Modal
        open={changing}
        title={t("Change password")}
        onCancel={() => setChanging(false)}
        footer={null}
        destroyOnHidden
      >
        <Typography.Paragraph>{t("Your other devices are signed out; this one stays signed in.")}</Typography.Paragraph>
        <ChangePasswordForm
          submit={t("Save password")}
          onDone={() => {
            setChanging(false);
            void message.success(t("Password changed."));
          }}
        />
      </Modal>
    </Layout>
  );
}
