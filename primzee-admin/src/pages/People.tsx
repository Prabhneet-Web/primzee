import { ClockCircleOutlined, DownloadOutlined, KeyOutlined, PlusOutlined, SafetyOutlined } from "@ant-design/icons";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Alert,
  App,
  Breadcrumb,
  Button,
  Card,
  Checkbox,
  Col,
  Descriptions,
  Drawer,
  Flex,
  Form,
  Input,
  InputNumber,
  Modal,
  Row,
  Select,
  Switch,
  Table,
  Tag,
  Typography,
} from "antd";
import dayjs from "dayjs";
import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate, useParams, useSearchParams } from "react-router";

import { client, unwrap, useCsv, type Schemas } from "../api";
import { PasswordMaker, useCan, useMe } from "../auth";
import {
  BigMoney,
  customerName,
  day,
  DeleteButton,
  MESSAGE_STATUS,
  money,
  power,
  StatusTag,
  WALLET_ENTRY,
  WALLET_SOURCE,
  when,
} from "../format";
import { t } from "../i18n";
import { Loading } from "../loading";
import { RecordNotes } from "../notes";
import { SavedViews } from "../views";
import { ErrorState } from "../states";

type Staff = Schemas["Staff"];

export function Customers() {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const page = Number(params.get("page") ?? 1);
  const query = {
    q: params.get("q") || undefined,
    segment: (params.get("segment") || undefined) as never,
    min_spent: Number(params.get("min_spent")) || undefined,
    marketing: (params.get("marketing") || undefined) as "1" | undefined,
    ordering: (params.get("ordering") || undefined) as "spent" | "last_order" | undefined,
    page,
  };
  const csv = useCsv();
  const set = (changes: Record<string, string | undefined>) => {
    const next = new URLSearchParams(window.location.search); // the address as it is now
    for (const [k, v] of Object.entries(changes)) {
      if (v) next.set(k, v);
      else next.delete(k);
    }
    if (!("page" in changes)) next.delete("page");
    setParams(next, { replace: true });
  };
  const rows = useQuery({
    queryKey: ["customers", query],
    queryFn: () => unwrap(client.GET("/api/v1/admin/customers", { params: { query } })),
    placeholderData: keepPreviousData,
  });
  return (
    <>
      <Typography.Title level={1} style={{ marginTop: 0 }}>
        {t("Customers")}
      </Typography.Title>
      <Typography.Paragraph type="secondary" className="intro">
        {t(
          "Everyone who has ordered or made an account. Open someone to see their orders, addresses, points and wallet.",
        )}
      </Typography.Paragraph>
      <search>
        <Flex wrap gap={8} align="flex-start">
          <Input.Search
            aria-label={t("Search customers")}
            placeholder={t("Name, email or phone")}
            allowClear
            key={params.get("q") ?? ""}
            defaultValue={params.get("q") ?? ""}
            onSearch={(q) => set({ q: q.trim() || undefined })}
            style={{ width: 300, maxWidth: "100%" }}
          />
          <Select
            aria-label={t("Segment")}
            placeholder={t("Everyone")}
            allowClear
            value={params.get("segment") || undefined}
            onChange={(segment?: string) => set({ segment })}
            options={[
              { value: "lapsed", label: t("Lapsed: no order for 90 days") },
              { value: "new", label: t("New: first order this month") },
              { value: "loyal", label: t("Loyal: 3 orders or more") },
              { value: "never_ordered", label: t("Never ordered") },
              { value: "has_credit", label: t("Have wallet credit") },
            ]}
            style={{ width: 240 }}
          />
          <InputNumber
            aria-label={t("Spent at least (QAR)")}
            placeholder={t("Spent at least")}
            min={0}
            precision={0}
            value={Number(params.get("min_spent")) || null}
            onChange={(v) => set({ min_spent: v ? String(v) : undefined })}
            style={{ width: 150 }}
          />
          <Checkbox
            checked={params.get("marketing") === "1"}
            onChange={(e) => set({ marketing: e.target.checked ? "1" : undefined })}
          >
            {t("Agreed to marketing")}
          </Checkbox>
          <Select
            aria-label={t("Sort by")}
            value={params.get("ordering") || "newest"}
            onChange={(o: string) => set({ ordering: o === "newest" ? undefined : o })}
            options={[
              { value: "newest", label: t("Newest first") },
              { value: "spent", label: t("Biggest spenders") },
              { value: "last_order", label: t("Ordered most recently") },
            ]}
            style={{ width: 190 }}
          />
          <Button
            icon={<DownloadOutlined aria-hidden />}
            onClick={() =>
              void csv(
                "/api/v1/admin/customers",
                Object.fromEntries(
                  Object.entries({ ...query, page: undefined })
                    .filter(([, v]) => v !== undefined)
                    .map(([k, v]) => [k, String(v)]),
                ),
                "primzee-customers",
              )
            }
          >
            {t("Download list")}
          </Button>
          <SavedViews />
        </Flex>
      </search>
      {rows.error ? (
        <ErrorState error={rows.error} retry={() => rows.refetch()} />
      ) : (
        <Table<Schemas["CustomerRow"]>
          rowKey="id"
          loading={rows.isFetching}
          dataSource={rows.data?.results}
          scroll={{ x: 760 }}
          locale={{
            emptyText: params.size ? t("No customers match these filters.") : t("No customers yet."),
          }}
          onRow={(c) => ({ onClick: () => navigate(`/customers/${c.id}`) })}
          pagination={{
            current: page,
            pageSize: 25,
            total: rows.data?.count ?? 0,
            showSizeChanger: false,
            onChange: (p) => {
              const next = new URLSearchParams(window.location.search);
              next.set("page", String(p));
              setParams(next);
            },
          }}
          columns={[
            {
              title: t("Customer"),
              render: (_, c) => (
                <Flex vertical>
                  <Link to={`/customers/${c.id}`} onClick={(e) => e.stopPropagation()}>
                    {customerName(c)}
                  </Link>
                  <span style={{ fontSize: 12 }}>{[c.phone_number, c.email].filter(Boolean).join(" · ")}</span>
                </Flex>
              ),
            },
            { title: t("Orders"), dataIndex: "order_count", align: "right", className: "num" },
            { title: t("Spent"), dataIndex: "spent", align: "right", className: "num", render: (v) => money(v ?? 0) },
            {
              title: t("Wallet"),
              dataIndex: "wallet_balance",
              align: "right",
              className: "num",
              render: (v?: string | null) => (v ? money(v) : "—"),
            },
            { title: t("Last order"), dataIndex: "last_order_at", render: when },
            { title: t("Joined"), dataIndex: "created_at", render: when },
            { title: "", render: (_, c) => (c.is_active ? null : <Tag>{t("Disabled")}</Tag>) },
          ]}
        />
      )}
    </>
  );
}

export function CustomerDetail() {
  const { id = "" } = useParams();
  const can = useCan();
  const queryClient = useQueryClient();
  const { message, modal } = App.useApp();
  const [form] = Form.useForm<Schemas["CustomerEditRequest"]>();
  const customer = useQuery({
    queryKey: ["customer", id],
    queryFn: () =>
      unwrap(client.GET("/api/v1/admin/customers/{user_id}", { params: { path: { user_id: Number(id) } } })),
  });
  const { hash } = useLocation();
  const loaded = Boolean(customer.data);
  useEffect(() => {
    // From Wallets or the facts strip: show the wallet straight away (the router doesn't scroll to #anchors).
    if (loaded && hash === "#wallet") document.getElementById("wallet")?.scrollIntoView({ block: "start" });
  }, [loaded, hash]);
  const save = useMutation({
    mutationFn: (body: Schemas["CustomerEditRequest"]) =>
      unwrap(client.PUT("/api/v1/admin/customers/{user_id}", { params: { path: { user_id: Number(id) } }, body })),
    onSuccess: (data) => {
      queryClient.setQueryData(["customer", id], data);
      void message.success(
        data.is_active ? t("Saved.") : t("Saved. The account is disabled and signed out everywhere."),
      );
    },
  });
  const download = async () => {
    const data = await unwrap(
      client.POST("/api/v1/admin/customers/{user_id}/export", { params: { path: { user_id: Number(id) } } }),
    );
    const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }));
    Object.assign(document.createElement("a"), {
      href: url,
      download: `primzee-customer-${id}.json`,
    }).click();
    URL.revokeObjectURL(url);
  };
  const erase = useMutation({
    mutationFn: () =>
      unwrap(client.POST("/api/v1/admin/customers/{user_id}/erase", { params: { path: { user_id: Number(id) } } })),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["customer", id] });
      void message.success(t("Personal data erased. Their orders stay, anonymously."));
    },
  });
  const crumbs = (
    <Breadcrumb
      style={{ marginBottom: 12 }}
      items={[{ title: <Link to="/customers">{t("Customers")}</Link> }, { title: `#${id}` }]}
    />
  );
  if (customer.error)
    return (
      <>
        {crumbs}
        <ErrorState page error={customer.error} />
      </>
    );
  if (!customer.data)
    return (
      <>
        {crumbs}
        <Loading shape="detail" />
      </>
    );
  const c = customer.data;
  const name = customerName(c);

  return (
    <>
      {crumbs}
      <Typography.Title level={1} style={{ marginTop: 0 }}>
        {name} {!c.is_active && <Tag>{t("Disabled")}</Tag>}
      </Typography.Title>
      <ul className="facts" aria-label={t("At a glance")}>
        <li>
          <span>{t("Orders")}</span>
          <b className="num">{c.order_count}</b>
        </li>
        <li>
          <span>{t("Spent")}</span>
          <b className="num">{money(c.spent ?? 0)}</b>
        </li>
        <li>
          <span>{t("Wallet")}</span>
          <b className="num">
            <a href="#wallet">{money(c.wallet_balance ?? 0)}</a>
          </b>
        </li>
        <li>
          <span>{t("Points")}</span>
          <b className="num">
            {c.points_balance.toLocaleString()} <small>({money(c.points_value)})</small>
          </b>
        </li>
      </ul>
      <Row gutter={16}>
        <Col xs={24} lg={16}>
          <Card
            title={
              <Typography.Title level={2} style={{ fontSize: 15, margin: 0 }}>
                {t("Orders")}
              </Typography.Title>
            }
            style={{ marginBottom: 16 }}
          >
            <Table
              rowKey="order_number"
              size="small"
              pagination={false}
              dataSource={c.orders}
              locale={{ emptyText: t("No orders yet.") }}
              columns={[
                { title: t("Order"), render: (_, o) => <Link to={`/orders/${o.order_number}`}>{o.order_number}</Link> },
                { title: t("Placed"), dataIndex: "placed_at", render: when },
                { title: t("Total"), dataIndex: "total_amount", align: "right", className: "num", render: money },
                { title: t("Status"), render: (_, o) => <StatusTag status={o.order_status} /> },
              ]}
            />
          </Card>
          <Card
            title={
              <Typography.Title level={2} style={{ fontSize: 15, margin: 0 }}>
                {t("Saved addresses")}
              </Typography.Title>
            }
          >
            {c.addresses.length ? (
              <ul style={{ margin: 0, paddingInlineStart: 18 }}>
                {c.addresses.map((a, i) => (
                  <li key={i}>
                    {String(a.recipient_name)} ·{" "}
                    {[a.zone_number, a.street_number, a.building_number, a.city].filter(Boolean).join(", ")} ·{" "}
                    {String(a.phone_number)}
                  </li>
                ))}
              </ul>
            ) : (
              <Typography.Text type="secondary">{t("None saved.")}</Typography.Text>
            )}
          </Card>
          <Card
            title={
              <Typography.Title level={2} style={{ fontSize: 15, margin: 0 }}>
                {t("Saved prescriptions")}
              </Typography.Title>
            }
          >
            {c.prescriptions.length && !can("prescriptions.check") ? (
              <Typography.Text type="secondary">
                {t("{count} saved. Only opticians open prescriptions.", { count: c.prescriptions.length })}
              </Typography.Text>
            ) : c.prescriptions.length ? (
              <ul style={{ margin: 0, paddingInlineStart: 18 }}>
                {c.prescriptions.map((p, i) => (
                  <li key={i}>
                    {String(p.profile_name)} ·{" "}
                    {t("right {power}", { power: p.right_sphere == null ? "—" : power(String(p.right_sphere)) })} ·{" "}
                    {t("left {power}", { power: p.left_sphere == null ? "—" : power(String(p.left_sphere)) })}
                    {p.expires_on ? t(" · valid until {value}", { value: String(p.expires_on) }) : ""}
                  </li>
                ))}
              </ul>
            ) : (
              <Typography.Text type="secondary">{t("None saved.")}</Typography.Text>
            )}
          </Card>
          <PointsCard customer={c} canEdit={can("customers.update")} id={Number(id)} />
          <Card
            title={
              <Typography.Title level={2} style={{ fontSize: 15, margin: 0 }}>
                {t("Reorder reminders")}
              </Typography.Title>
            }
          >
            {c.reorder_plans.length ? (
              <ul style={{ margin: 0, paddingInlineStart: 18 }}>
                {c.reorder_plans.map((p, i) => (
                  <li key={i}>
                    Every {String(p.interval_days)} days · next {String(p.next_due_on)}
                    {p.plan_status === "paused" ? " · paused" : ""}
                  </li>
                ))}
              </ul>
            ) : (
              <Typography.Text type="secondary">{t("None.")}</Typography.Text>
            )}
          </Card>
        </Col>
        <Col xs={24} lg={8}>
          <WalletCard id={Number(id)} canAdjust={can("wallet.adjust")} canPayBack={can("orders.refund")} />
          <RecordNotes type="customer" recordKey={String(id)} />
          {can("messages.handle") && c.messages.length > 0 && (
            <Card
              title={
                <Typography.Title level={2} style={{ fontSize: 15, margin: 0 }}>
                  {t("Messages")}
                </Typography.Title>
              }
              style={{ marginBottom: 16 }}
            >
              <Flex vertical gap={8}>
                {c.messages.map((m) => (
                  <Flex key={m.id} justify="space-between" align="center" gap={8} wrap>
                    <Link to={`/messages?status=all&open=${m.id}`}>{m.topic_label}</Link>
                    <Flex gap={8} align="center">
                      <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                        {when(m.created_at)}
                      </Typography.Text>
                      <StatusTag status={m.message_status} of={MESSAGE_STATUS} />
                    </Flex>
                  </Flex>
                ))}
              </Flex>
            </Card>
          )}
          <Card
            title={
              <Typography.Title level={2} style={{ fontSize: 15, margin: 0 }}>
                {t("Account")}
              </Typography.Title>
            }
            style={{ marginBottom: 16 }}
          >
            <Descriptions
              size="small"
              column={1}
              items={[
                {
                  label: t("Phone"),
                  children: c.phone_number
                    ? c.phone_verified_at
                      ? t("{phone} (verified)", { phone: c.phone_number })
                      : c.phone_number
                    : "—",
                },
                { label: t("Email"), children: c.email ?? "—" },
                { label: t("Signs in with"), children: c.sign_in_methods.join(", ") || "—" },
                {
                  label: t("Marketing emails"),
                  children: c.marketing_opt_in_at
                    ? t("Yes, since {date}", { date: when(c.marketing_opt_in_at) })
                    : t("No"),
                },
                { label: t("Spent"), children: <span className="num">{money(c.spent ?? 0)}</span> },
                { label: t("Joined"), children: when(c.created_at) },
              ]}
            />
            {can("customers.update") && (
              <Form
                form={form}
                layout="vertical"
                style={{ marginTop: 12 }}
                initialValues={c}
                onFinish={(v) => save.mutate(v)}
              >
                <Flex gap={8}>
                  <Form.Item name="first_name" label={t("First name")} style={{ flex: 1 }}>
                    <Input maxLength={80} />
                  </Form.Item>
                  <Form.Item name="last_name" label={t("Last name")} style={{ flex: 1 }}>
                    <Input maxLength={80} />
                  </Form.Item>
                </Flex>
                <Form.Item name="preferred_language" label={t("Language")}>
                  <Select
                    options={[
                      { value: "en", label: t("English") },
                      { value: "ar", label: t("Arabic") },
                    ]}
                  />
                </Form.Item>
                <Form.Item
                  name="is_active"
                  label={t("Account active")}
                  valuePropName="checked"
                  extra={t("Off: signed out everywhere, can't order with this account.")}
                >
                  <Switch />
                </Form.Item>
                <Button htmlType="submit" loading={save.isPending}>
                  {t("Save")}
                </Button>
              </Form>
            )}
          </Card>
          {can("customers.update") && (
            <Card
              title={
                <Typography.Title level={2} style={{ fontSize: 15, margin: 0 }}>
                  {t("Data requests")}
                </Typography.Title>
              }
            >
              <Typography.Paragraph type="secondary">
                {t("Under Qatar's data protection law customers can ask for their data, or for it to be erased.")}
              </Typography.Paragraph>
              <Flex vertical gap={8}>
                <Button icon={<DownloadOutlined aria-hidden />} onClick={() => void download()}>
                  {t("Download their data")}
                </Button>
                <Button
                  danger
                  loading={erase.isPending}
                  onClick={() =>
                    modal.confirm({
                      title: t("Erase this customer's personal data?"),
                      content: t(
                        t(
                          "Name, phone, email, addresses and sign-ins are removed and the account is closed. Orders stay for the accounts, without their details. This can't be undone.",
                        ),
                      ),
                      okText: t("Erase"),
                      okButtonProps: { danger: true },
                      onOk: () => erase.mutateAsync(),
                    })
                  }
                >
                  {t("Erase personal data")}
                </Button>
              </Flex>
            </Card>
          )}
        </Col>
      </Row>
    </>
  );
}

export function StaffList() {
  const me = useMe();
  const [editing, setEditing] = useState<Staff | "new" | null>(null);
  const staff = useQuery({ queryKey: ["staff"], queryFn: () => unwrap(client.GET("/api/v1/admin/staff")) });
  const roles = useQuery({ queryKey: ["roles"], queryFn: () => unwrap(client.GET("/api/v1/admin/roles")) });
  const roleName = (code: string) => t(roles.data?.roles.find((r) => r.role_code === code)?.role_name ?? code);
  return (
    <>
      <Flex justify="space-between" align="center" wrap gap={12} style={{ marginBottom: 12 }}>
        <Typography.Title level={1} style={{ margin: 0 }}>
          {t("Staff")}
        </Typography.Title>
        <Button type="primary" icon={<PlusOutlined aria-hidden />} onClick={() => setEditing("new")}>
          {t("Add staff")}
        </Button>
      </Flex>
      <Typography.Paragraph type="secondary" className="intro">
        {t("The people who can sign in to this admin, and what each one is allowed to do.")}
      </Typography.Paragraph>
      {staff.error ? (
        <ErrorState error={staff.error} retry={() => staff.refetch()} />
      ) : (
        <Table<Staff>
          rowKey="id"
          loading={staff.isPending}
          dataSource={staff.data}
          pagination={false}
          scroll={{ x: 720 }}
          onRow={(s) => ({ onClick: () => setEditing(s) })}
          columns={[
            {
              title: t("Name"),
              render: (_, s) => (
                <Flex vertical>
                  <Button
                    type="link"
                    style={{ padding: 0, height: "auto", justifyContent: "flex-start" }}
                    onClick={() => setEditing(s)}
                  >
                    {[s.first_name, s.last_name].filter(Boolean).join(" ") || s.email}
                  </Button>
                  <span style={{ fontSize: 12 }}>{s.email}</span>
                </Flex>
              ),
            },
            { title: t("Roles"), render: (_, s) => s.roles.map((r) => <Tag key={r}>{roleName(r)}</Tag>) },
            { title: t("Last sign-in"), dataIndex: "last_login", render: (v) => (v ? when(v) : "—") },
            {
              title: t("Status"),
              render: (_, s) =>
                !s.is_active ? (
                  <Tag>{t("Disabled")}</Tag>
                ) : !s.has_password ? (
                  <Tag color="warning">{t("No password yet")}</Tag>
                ) : s.must_change_password ? (
                  <Tag icon={<KeyOutlined aria-hidden />}>{t("Temporary password")}</Tag>
                ) : (
                  <Flex gap={4} wrap>
                    <Tag color="success">{t("Active")}</Tag>
                    {s.two_step_on && <Tag icon={<SafetyOutlined aria-hidden />}>{t("Two-step on")}</Tag>}
                  </Flex>
                ),
            },
          ]}
        />
      )}
      {editing && roles.data && (
        <StaffDrawer
          member={editing === "new" ? null : editing}
          roles={roles.data}
          isMe={editing !== "new" && editing.email === me.data?.email}
          onClose={() => setEditing(null)}
        />
      )}
    </>
  );
}

type StaffForm = Staff & { password?: string; choose_own?: boolean };

/** The roles to tick. Only value, change and id pass through: AntD's aria-required isn't allowed on a group. */
function RolePicker({
  roles,
  id,
  value,
  onChange,
}: {
  roles: Schemas["Roles"];
  id?: string;
  value?: string[];
  onChange?: (v: string[]) => void;
}) {
  return (
    <div id={id}>
      <Checkbox.Group value={value} onChange={onChange} style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        {roles.roles.map((r) => (
          <Checkbox key={r.role_code} value={r.role_code}>
            <b>{t(r.role_name)}</b>
            <Typography.Text type="secondary" style={{ display: "block", fontSize: 12 }}>
              {r.permissions.map((p) => t(roles.permissions.find((x) => x.code === p)?.description ?? p)).join(" · ")}
            </Typography.Text>
          </Checkbox>
        ))}
      </Checkbox.Group>
    </div>
  );
}

/** "Ask them to choose their own": on by default, so the password an owner knows only works once. */
const ChooseOwn = () => (
  <Form.Item name="choose_own" valuePropName="checked" style={{ marginBottom: 0 }}>
    <Checkbox>{t("Ask them to choose their own password when they next sign in")}</Checkbox>
  </Form.Item>
);

function StaffDrawer({
  member,
  roles,
  isMe,
  onClose,
}: {
  member: Staff | null;
  roles: Schemas["Roles"];
  isMe: boolean;
  onClose: () => void;
}) {
  const [form] = Form.useForm<StaffForm>();
  const queryClient = useQueryClient();
  const { message, modal } = App.useApp();
  const [resetting, setResetting] = useState(false);
  const save = useMutation({
    mutationFn: (v: StaffForm) => {
      const body = { ...v, choose_own: v.choose_own ?? true };
      return member
        ? unwrap(client.PUT("/api/v1/admin/staff/{user_id}", { params: { path: { user_id: member.id } }, body }))
        : unwrap(client.POST("/api/v1/admin/staff", { body }));
    },
    onSuccess: (s) => {
      void queryClient.invalidateQueries({ queryKey: ["staff"] });
      void message.success(
        member ? t("Saved.") : t("{email} can sign in now with the password you set.", { email: s.email }),
      );
      onClose();
    },
    onError: (error) =>
      form.setFields(
        Object.keys(error.fields).map((name) => ({ name: name as keyof StaffForm, errors: [error.message] })),
      ),
  });
  return (
    <Drawer
      open
      size="large"
      title={member ? member.email : t("Add staff")}
      onClose={onClose}
      footer={
        <Flex justify="space-between">
          {member ? (
            <Flex gap={8} wrap>
              {!isMe && (
                <Button
                  icon={<KeyOutlined aria-hidden />}
                  onClick={() => setResetting(true)}
                  disabled={!member.is_active}
                >
                  {t("Set a new password")}
                </Button>
              )}
              {!isMe && member.two_step_on && (
                <Button
                  icon={<SafetyOutlined aria-hidden />}
                  onClick={() =>
                    modal.confirm({
                      title: t("Switch off two-step sign-in for {name}?", { name: member.email }),
                      content: t(
                        "For a lost or new phone. They're signed out everywhere, sign in with their password, and set it up again.",
                      ),
                      okText: t("Switch it off"),
                      onOk: () =>
                        unwrap(
                          client.DELETE("/api/v1/admin/staff/{user_id}/two-step", {
                            params: { path: { user_id: member.id } },
                          }),
                        ).then(() => {
                          void queryClient.invalidateQueries({ queryKey: ["staff"] });
                          void message.success(t("Two-step sign-in switched off for them."));
                          onClose();
                        }),
                    })
                  }
                >
                  {t("Reset two-step")}
                </Button>
              )}
              {!isMe && (
                <DeleteButton
                  name={[member.first_name, member.last_name].filter(Boolean).join(" ") || member.email}
                  label={t("Remove from staff")}
                  question={t("Remove {name} from staff?", {
                    name: [member.first_name, member.last_name].filter(Boolean).join(" ") || member.email,
                  })}
                  detail={t(
                    "They're signed out at once and can't sign in again. Their name stays in the Activity log. You can add them again later.",
                  )}
                  onDelete={() =>
                    unwrap(client.DELETE("/api/v1/admin/staff/{user_id}", { params: { path: { user_id: member.id } } }))
                  }
                  onDone={() => {
                    void queryClient.invalidateQueries({ queryKey: ["staff"] });
                    onClose();
                  }}
                />
              )}
            </Flex>
          ) : (
            <span />
          )}
          <Button type="primary" loading={save.isPending} onClick={() => form.submit()}>
            {member ? t("Save") : t("Add staff")}
          </Button>
        </Flex>
      }
    >
      {save.error && !Object.keys(save.error.fields).length && (
        <Alert type="error" showIcon title={save.error.message} style={{ marginBottom: 12 }} role="alert" />
      )}
      <Form<StaffForm>
        form={form}
        layout="vertical"
        initialValues={member ?? { roles: [], is_active: true, choose_own: true }}
        onFinish={(v) => save.mutate(v)}
      >
        <Form.Item
          name="email"
          label={t("Work email")}
          rules={[{ required: true, type: "email", message: t("Enter their work email.") }]}
          extra={member ? t("Their sign-in; can't be changed here.") : t("They sign in with this email.")}
        >
          <Input disabled={!!member} type="email" />
        </Form.Item>
        <Flex gap={8}>
          <Form.Item name="first_name" label={t("First name")} style={{ flex: 1 }}>
            <Input maxLength={80} />
          </Form.Item>
          <Form.Item name="last_name" label={t("Last name")} style={{ flex: 1 }}>
            <Input maxLength={80} />
          </Form.Item>
        </Flex>
        {!member && (
          <>
            <Form.Item
              name="password"
              label={t("Password")}
              rules={[{ required: true, min: 10, message: t("Use at least 10 characters, or make one.") }]}
              extra={t("Give it to them yourself, in person or by message: no email is sent.")}
            >
              <PasswordMaker />
            </Form.Item>
            <div style={{ marginBottom: 24 }}>
              <ChooseOwn />
            </div>
          </>
        )}
        <Form.Item
          name="roles"
          label={t("Roles")}
          rules={[{ required: true, message: t("Give at least one role.") }]}
          extra={isMe ? t("You can't remove your own staff management access.") : undefined}
        >
          <RolePicker roles={roles} />
        </Form.Item>
        {member && (
          <Form.Item
            name="is_active"
            label={t("Can sign in")}
            valuePropName="checked"
            extra={t("Off: signed out at once, can't sign in.")}
          >
            <Switch disabled={isMe} />
          </Form.Item>
        )}
        {isMe && (
          <Typography.Paragraph type="secondary">
            {t("To change your own password, use Change password in your account menu (top corner).")}
          </Typography.Paragraph>
        )}
      </Form>
      {member && resetting && <NewPasswordModal member={member} onClose={() => setResetting(false)} />}
    </Drawer>
  );
}

/** An owner sets a new password for someone who forgot theirs (or to lock out a lost phone): signed out everywhere. */
function NewPasswordModal({ member, onClose }: { member: Staff; onClose: () => void }) {
  const [form] = Form.useForm<{ password: string; choose_own: boolean }>();
  const queryClient = useQueryClient();
  const { message } = App.useApp();
  const name = [member.first_name, member.last_name].filter(Boolean).join(" ") || member.email;
  const set = useMutation({
    mutationFn: (body: { password: string; choose_own: boolean }) =>
      unwrap(client.POST("/api/v1/admin/staff/{user_id}/password", { params: { path: { user_id: member.id } }, body })),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["staff"] });
      void message.success(t("New password set for {name}. Give it to them yourself.", { name }));
      onClose();
    },
    onError: (error) =>
      form.setFields(
        Object.keys(error.fields).map((field) => ({ name: field as "password", errors: [error.message] })),
      ),
  });
  return (
    <Modal
      open
      title={t("Set a new password for {name}", { name })}
      onCancel={onClose}
      okText={t("Set password")}
      confirmLoading={set.isPending}
      onOk={() => form.submit()}
      destroyOnHidden
    >
      <Typography.Paragraph>
        {t("They're signed out on every device and sign in again with this password. No email is sent.")}
      </Typography.Paragraph>
      {set.error && !Object.keys(set.error.fields).length && (
        <Alert type="error" showIcon title={set.error.message} style={{ marginBottom: 12 }} role="alert" />
      )}
      <Form form={form} layout="vertical" initialValues={{ choose_own: true }} onFinish={(v) => set.mutate(v)}>
        <Form.Item
          name="password"
          label={t("New password")}
          rules={[{ required: true, min: 10, message: t("Use at least 10 characters, or make one.") }]}
        >
          <PasswordMaker />
        </Form.Item>
        <ChooseOwn />
      </Form>
    </Modal>
  );
}

const POINTS_TYPE: Record<string, string> = {
  earned: t("Earned (order can no longer be returned)"),
  redeemed: t("Used at checkout"),
  restored: t("Given back (order cancelled)"),
  reversed: t("Taken back (boxes returned)"),
  referral: t("Friend referral"),
  adjusted: t("Adjusted by staff"),
  expired: t("Expired (no order for a while)"),
};

function PointsCard({ customer: c, canEdit, id }: { customer: Schemas["Customer"]; canEdit: boolean; id: number }) {
  const queryClient = useQueryClient();
  const { message } = App.useApp();
  const [form] = Form.useForm<{ points: number; note: string }>();
  const adjust = useMutation({
    mutationFn: (body: { points: number; note: string }) =>
      unwrap(client.POST("/api/v1/admin/customers/{user_id}/points", { params: { path: { user_id: id } }, body })),
    onSuccess: (data) => {
      queryClient.setQueryData(["customer", String(id)], data);
      form.resetFields();
      void message.success(t("Points updated. Balance: {value}.", { value: data.points_balance.toLocaleString() }));
    },
    onError: (e) =>
      form.setFields(Object.entries(e.fields).map(([name, text]) => ({ name: name as "points", errors: [text] }))),
  });
  return (
    <Card
      title={
        <Typography.Title level={2} style={{ fontSize: 15, margin: 0 }}>
          {t("Rewards points")}
        </Typography.Title>
      }
      extra={c.reward_tier ? <Tag color="purple">{c.reward_tier}</Tag> : null}
    >
      <Typography.Paragraph>
        <span className="num" style={{ fontSize: 20, fontWeight: 600 }}>
          {c.points_balance.toLocaleString()}
        </span>{" "}
        {t("points, worth {value}", { value: money(c.points_value) })}
      </Typography.Paragraph>
      {c.points_on_the_way > 0 && (
        <Typography.Paragraph type="secondary">
          {t("{n} more on the way: they're added once the order can no longer be returned.", {
            n: c.points_on_the_way.toLocaleString(),
          })}
        </Typography.Paragraph>
      )}
      {c.points_expire_on && (
        <Typography.Paragraph type="secondary">
          {t("Expire on {date} unless they order before then.", { date: day(c.points_expire_on) })}
        </Typography.Paragraph>
      )}
      {c.points_history.length > 0 && (
        <ul style={{ margin: "0 0 12px", paddingInlineStart: 18 }}>
          {c.points_history.map((h, i) => (
            <li key={i}>
              <span className="num">{Number(h.points) > 0 ? `+${String(h.points)}` : String(h.points)}</span> ·{" "}
              {POINTS_TYPE[String(h.entry_type)] ?? String(h.entry_type)}
              {h.note ? ` · ${String(h.note)}` : ""} · {when(String(h.created_at))}
            </li>
          ))}
        </ul>
      )}
      {canEdit && (
        <Form form={form} layout="inline" onFinish={(v) => adjust.mutate(v)} style={{ rowGap: 8 }}>
          <Form.Item
            name="points"
            rules={[{ required: true, message: t("Points to add (200) or take away (-200).") }]}
            style={{ width: 150 }}
          >
            <InputNumber placeholder={t("+200 or -200")} aria-label={t("Points to add or take away")} precision={0} />
          </Form.Item>
          <Form.Item
            name="note"
            rules={[{ required: true, message: t("Say why: the customer sees it.") }]}
            style={{ flex: 1, minWidth: 180 }}
          >
            <Input placeholder={t("Reason (the customer sees it)")} aria-label={t("Reason")} maxLength={255} />
          </Form.Item>
          <Button htmlType="submit" loading={adjust.isPending}>
            {t("Adjust")}
          </Button>
        </Form>
      )}
    </Card>
  );
}

/** The customer's wallet: what they can spend, whose money it is, each piece of credit and when it expires, and the
 * latest changes. Finance and owners add credit or take back what PRIMZEE gave (promo and goodwill); refund and top-up
 * credit is the customer's money, so it is paid back instead. Every change is in the Activity log. */
function WalletCard({ id, canAdjust, canPayBack }: { id: number; canAdjust: boolean; canPayBack: boolean }) {
  const queryClient = useQueryClient();
  const { message, modal } = App.useApp();
  const [open, setOpen] = useState<"add" | "take" | null>(null);
  const wallet = useQuery({
    queryKey: ["customer-wallet", id],
    queryFn: () =>
      unwrap(client.GET("/api/v1/admin/customers/{user_id}/wallet", { params: { path: { user_id: id } } })),
  });
  const done = (data: Schemas["CustomerWallet"], text: string) => {
    queryClient.setQueryData(["customer-wallet", id], data);
    for (const key of [["customer", String(id)], ["wallets"], ["wallet-activity"]])
      void queryClient.invalidateQueries({ queryKey: key });
    void message.success(text);
  };
  const [bank] = Form.useForm<{ refund_account_name: string; refund_iban: string }>();
  const payBack = useMutation({
    mutationFn: ({ lotId, body }: { lotId: number; body?: { refund_account_name: string; refund_iban: string } }) =>
      unwrap(client.POST("/api/v1/admin/wallet-lots/{lot_id}/withdraw", { params: { path: { lot_id: lotId } }, body })),
    onSuccess: (data) => done(data, t("Refund created. Send it from Refunds.")),
    onError: (e) => {
      // A refused bank account says why on its own field; anything else as a message.
      const bad = (["refund_account_name", "refund_iban"] as const).filter((name) => e.fields[name]);
      if (bad.length) bank.setFields(bad.map((name) => ({ name, errors: [e.fields[name]] })));
      else void message.error(e.message);
    },
  });
  const w = wallet.data;
  const soon = dayjs().add(7, "day");
  const lots = (w?.lots ?? []).filter((l) => l.lot_status === "active" && Number(l.balance_amount) > 0);
  return (
    <Card
      id="wallet"
      style={{ marginBottom: 16, scrollMarginTop: 72 }}
      title={
        <Typography.Title level={2} style={{ fontSize: 15, margin: 0 }}>
          {t("Wallet")}
        </Typography.Title>
      }
    >
      {wallet.error ? (
        <ErrorState error={wallet.error} />
      ) : !w ? (
        <Loading shape="rows" />
      ) : (
        <Flex vertical gap={14}>
          {w.waiting.map((r) => (
            <Alert
              key={r.id}
              type="info"
              showIcon
              title={t("{amount} waits for a second person's approval", { amount: money(r.amount) })}
              description={`${r.note}${r.requested_by ? ` · ${r.requested_by}` : ""}`}
            />
          ))}
          <div>
            <Typography.Text type="secondary">{t("Can spend now")}</Typography.Text>
            <div className="num" style={{ fontSize: 28, fontWeight: 600, lineHeight: 1.2 }}>
              <BigMoney amount={w.balance} />
            </div>
          </div>
          <Flex vertical gap={4}>
            <Flex justify="space-between" gap={8}>
              <span>{t("Given by PRIMZEE")}</span>
              <span className="num">{money(w.removable)}</span>
            </Flex>
            <Flex justify="space-between" gap={8}>
              <span>{t("Their own money")}</span>
              <span className="num">{money(Number(w.balance) - Number(w.removable))}</span>
            </Flex>
          </Flex>
          {canAdjust && (
            <Flex gap={8} wrap>
              <Button type="primary" icon={<PlusOutlined aria-hidden />} onClick={() => setOpen("add")}>
                {t("Add credit")}
              </Button>
              <Button onClick={() => setOpen("take")}>{t("Take back")}</Button>
            </Flex>
          )}
          {Number(w.expiring_amount) > 0 && (
            <Alert
              type="warning"
              showIcon
              title={t("{amount} expires on {date}", { amount: money(w.expiring_amount), date: day(w.expiring_on) })}
            />
          )}
          <div>
            <Typography.Title level={3} style={{ fontSize: 13, margin: "0 0 6px" }}>
              {t("Credit")}
            </Typography.Title>
            {lots.length ? (
              <ul className="plain-list">
                {lots.map((l) => (
                  <li key={l.id}>
                    <Flex justify="space-between" align="center" wrap gap={8}>
                      <span>
                        <Tag>{WALLET_SOURCE[l.source] ?? l.source}</Tag>
                        <span className="num">{money(l.balance_amount)}</span>{" "}
                        <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                          {t("of {amount}", { amount: money(l.initial_amount) })}
                        </Typography.Text>
                      </span>
                      {canPayBack && l.can_pay_back && (
                        <Button
                          size="small"
                          danger
                          onClick={() => {
                            bank.resetFields();
                            modal.confirm({
                              title: t("Pay back {amount} to the customer?", { amount: money(l.balance_amount) }),
                              content: l.pays_back_by_bank ? (
                                // A cash order: finance sends it by bank transfer, so it needs somewhere to go.
                                <Form form={bank} layout="vertical" requiredMark={false} style={{ marginTop: 8 }}>
                                  <Typography.Paragraph type="secondary">
                                    {t("They paid cash, so finance sends it by bank transfer from Refunds.")}
                                  </Typography.Paragraph>
                                  <Form.Item
                                    name="refund_account_name"
                                    label={t("Name on the bank account")}
                                    rules={[
                                      {
                                        required: true,
                                        whitespace: true,
                                        message: t("Enter the name on the account."),
                                      },
                                    ]}
                                  >
                                    <Input maxLength={120} autoComplete="off" />
                                  </Form.Item>
                                  <Form.Item
                                    name="refund_iban"
                                    label={t("IBAN")}
                                    rules={[{ required: true, whitespace: true, message: t("Enter their IBAN.") }]}
                                  >
                                    <Input maxLength={40} autoComplete="off" dir="ltr" placeholder="QA58 DOHB …" />
                                  </Form.Item>
                                </Form>
                              ) : (
                                t(
                                  "It leaves the wallet now. Finance sends it from Refunds: back to their card, or by bank transfer if they paid cash.",
                                )
                              ),
                              okText: t("Pay back"),
                              okButtonProps: { danger: true },
                              onOk: async () =>
                                payBack.mutateAsync({
                                  lotId: l.id,
                                  body: l.pays_back_by_bank ? await bank.validateFields() : undefined,
                                }),
                            });
                          }}
                        >
                          {t("Pay back")}
                        </Button>
                      )}
                    </Flex>
                    <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                      {l.expires_on ? (
                        dayjs(l.expires_on).isBefore(soon) ? (
                          <Tag color="warning" icon={<ClockCircleOutlined aria-hidden />} style={{ marginTop: 4 }}>
                            {t("Expires {date}", { date: day(l.expires_on) })}
                          </Tag>
                        ) : (
                          t("Expires {date}", { date: day(l.expires_on) })
                        )
                      ) : (
                        t("Never expires")
                      )}
                      {l.note ? ` · ${l.note}` : ""}
                    </Typography.Text>
                  </li>
                ))}
              </ul>
            ) : (
              <Typography.Text type="secondary">{t("Nothing to spend right now.")}</Typography.Text>
            )}
          </div>
          {w.transactions.length > 0 && (
            <div>
              <Typography.Title level={3} style={{ fontSize: 13, margin: "0 0 6px" }}>
                {t("Latest changes")}
              </Typography.Title>
              <ul className="plain-list">
                {w.transactions.slice(0, 5).map((e) => (
                  <li key={e.id}>
                    <Flex justify="space-between" gap={8}>
                      <span>{WALLET_ENTRY[e.entry_type] ?? e.entry_type}</span>
                      <Typography.Text strong className="num">
                        {Number(e.amount) > 0 ? `+${money(e.amount)}` : money(e.amount)}
                      </Typography.Text>
                    </Flex>
                    <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                      {[
                        WALLET_SOURCE[e.lot_source] ?? e.lot_source,
                        e.order_number,
                        e.note,
                        e.by && t("by {name}", { name: e.by }),
                        when(e.created_at),
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </Typography.Text>
                  </li>
                ))}
              </ul>
              <Link to={`/wallets?tab=activity&customer=${id}`}>{t("See every change")}</Link>
            </div>
          )}
        </Flex>
      )}
      {w && open && (
        <AdjustWallet
          id={id}
          take={open === "take"}
          removable={w.removable}
          onDone={done}
          onClose={() => setOpen(null)}
        />
      )}
    </Card>
  );
}

/** Add credit (goodwill, optionally with an expiry), or take back promo and goodwill credit, always with a reason. */
function AdjustWallet({
  id,
  take,
  removable,
  onDone,
  onClose,
}: {
  id: number;
  take: boolean;
  removable: string;
  onDone: (data: Schemas["CustomerWallet"], text: string) => void;
  onClose: () => void;
}) {
  const [form] = Form.useForm<{ amount: number; note: string; expires_on?: string }>();
  const max = Number(removable);
  const save = useMutation({
    mutationFn: (v: { amount: number; note: string; expires_on?: string }) =>
      unwrap(
        client.POST("/api/v1/admin/customers/{user_id}/wallet", {
          params: { path: { user_id: id } },
          body: {
            amount: String(take ? -v.amount : v.amount),
            note: v.note,
            expires_on: take ? null : v.expires_on || null,
          },
        }),
      ),
    onSuccess: (data, v) => {
      const waits = !take && data.waiting.some((w) => Number(w.amount) === v.amount && w.note === v.note);
      onDone(
        data,
        take
          ? t("Credit taken back. Balance: {amount}.", { amount: money(data.balance) })
          : waits
            ? t("Sent for approval: credit this large needs a second person before it's added.")
            : t("Credit added. Balance: {amount}.", { amount: money(data.balance) }),
      );
      onClose();
    },
  });
  return (
    <Modal
      open
      title={take ? t("Take back credit") : t("Add credit")}
      okText={take ? t("Take back") : t("Add credit")}
      okButtonProps={{ danger: take, loading: save.isPending, disabled: take && max <= 0 }}
      onOk={() => form.submit()}
      onCancel={onClose}
    >
      {take && (
        <Typography.Paragraph type="secondary">
          {max > 0
            ? t(
                "Up to {amount}: the promo and goodwill credit left. Refund, top-up and gift card credit is the customer's own money; pay refunds and top-ups back instead.",
                { amount: money(max) },
              )
            : t("Nothing to take back: this wallet holds no promo or goodwill credit.")}
        </Typography.Paragraph>
      )}
      {save.error && (
        <Alert type="error" showIcon title={save.error.message} role="alert" style={{ marginBottom: 12 }} />
      )}
      <Form form={form} name="wallet" layout="vertical" requiredMark={false} onFinish={(v) => save.mutate(v)}>
        <Form.Item
          name="amount"
          label={t("Amount (QAR)")}
          rules={[
            { required: true, message: t("Enter an amount.") },
            ...(take ? [{ type: "number" as const, max, message: t("Up to {amount}.", { amount: money(max) }) }] : []),
          ]}
        >
          <InputNumber min={0.01} max={take ? max : undefined} step={10} precision={2} style={{ width: "100%" }} />
        </Form.Item>
        <Form.Item
          name="note"
          label={t("Reason")}
          extra={t("The customer sees it in their wallet.")}
          rules={[{ required: true, message: t("Say why: the customer sees it.") }]}
        >
          <Input maxLength={255} />
        </Form.Item>
        {!take && (
          <Form.Item
            name="expires_on"
            label={t("Expires on (optional)")}
            extra={t("Leave it empty and it never expires.")}
          >
            <Input type="date" min={dayjs().add(1, "day").format("YYYY-MM-DD")} />
          </Form.Item>
        )}
      </Form>
    </Modal>
  );
}
