import { DownloadOutlined, KeyOutlined, PlusOutlined } from "@ant-design/icons";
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
  Result,
  Row,
  Select,
  Switch,
  Table,
  Tag,
  Typography,
} from "antd";
import { useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router";

import { client, unwrap, type Schemas } from "../api";
import { PasswordMaker, useCan, useMe } from "../auth";
import { DeleteButton, money, power, StatusTag, when } from "../format";
import { t } from "../i18n";
import { Loading } from "../loading";

type Staff = Schemas["Staff"];

export function Customers() {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const page = Number(params.get("page") ?? 1);
  const query = { q: params.get("q") || undefined, page };
  const rows = useQuery({
    queryKey: ["customers", query],
    queryFn: () => unwrap(client.GET("/api/v1/admin/customers", { params: { query } })),
    placeholderData: keepPreviousData,
  });
  return (
    <>
      <Typography.Title level={1} style={{ fontSize: 26, marginTop: 0 }}>
        {t("Customers")}
      </Typography.Title>
      <Typography.Paragraph type="secondary" className="intro">
        {t(
          "Everyone who has ordered or made an account. Open someone to see their orders, addresses, points and wallet.",
        )}
      </Typography.Paragraph>
      <search>
        <Input.Search
          aria-label={t("Search customers")}
          placeholder={t("Name, email or phone")}
          allowClear
          key={params.get("q") ?? ""}
          defaultValue={params.get("q") ?? ""}
          onSearch={(q) => setParams(q.trim() ? { q: q.trim() } : {})}
          style={{ width: 300, maxWidth: "100%", marginBottom: 12 }}
        />
      </search>
      {rows.error ? (
        <Result
          status="error"
          title={rows.error.message}
          extra={<Button onClick={() => rows.refetch()}>{t("Retry")}</Button>}
        />
      ) : (
        <Table<Schemas["CustomerRow"]>
          rowKey="id"
          loading={rows.isFetching}
          dataSource={rows.data?.results}
          scroll={{ x: 760 }}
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
                    {[c.first_name, c.last_name].filter(Boolean).join(" ") || c.phone_number || c.email || `#${c.id}`}
                  </Link>
                  <span style={{ fontSize: 12 }}>{[c.phone_number, c.email].filter(Boolean).join(" · ")}</span>
                </Flex>
              ),
            },
            { title: t("Orders"), dataIndex: "order_count", align: "right", className: "num" },
            { title: t("Spent"), dataIndex: "spent", align: "right", className: "num", render: (v) => money(v ?? 0) },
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
        <Result status={customer.error.status === 404 ? "404" : "error"} title={customer.error.message} />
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
  const name = [c.first_name, c.last_name].filter(Boolean).join(" ") || c.phone_number || c.email || `#${c.id}`;

  return (
    <>
      {crumbs}
      <Typography.Title level={1} style={{ fontSize: 26, marginTop: 0 }}>
        {name} {!c.is_active && <Tag>{t("Disabled")}</Tag>}
      </Typography.Title>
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
            {c.prescriptions.length ? (
              <ul style={{ margin: 0, paddingInlineStart: 18 }}>
                {c.prescriptions.map((p, i) => (
                  <li key={i}>
                    {String(p.profile_name)} · right {p.right_sphere == null ? "—" : power(String(p.right_sphere))} ·
                    left {p.left_sphere == null ? "—" : power(String(p.left_sphere))}
                    {p.expires_on ? t(" · valid until {value}", { value: String(p.expires_on) }) : ""}
                  </li>
                ))}
              </ul>
            ) : (
              <Typography.Text type="secondary">{t("None saved.")}</Typography.Text>
            )}
          </Card>
          <WalletCard id={Number(id)} canAdjust={can("wallet.adjust")} canPayBack={can("orders.refund")} />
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
        <Typography.Title level={1} style={{ fontSize: 26, margin: 0 }}>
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
        <Result
          status="error"
          title={staff.error.message}
          extra={<Button onClick={() => staff.refetch()}>{t("Retry")}</Button>}
        />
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
                  <Tag color="success">{t("Active")}</Tag>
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
  const { message } = App.useApp();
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
  earned: t("Earned (order delivered)"),
  redeemed: t("Used at checkout"),
  restored: t("Given back (order cancelled)"),
  reversed: t("Taken back (boxes returned)"),
  referral: t("Friend referral"),
  adjusted: t("Adjusted by staff"),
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
        points
      </Typography.Paragraph>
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

const LOT_SOURCE: Record<string, string> = {
  promo: t("Promotion credit"),
  goodwill: t("From PRIMZEE"),
  gift_card: t("Gift card"),
  refund: t("Refund"),
  top_up: t("Card top-up"),
};

const WALLET_ENTRY: Record<string, string> = {
  credited: t("Added"),
  spent: t("Spent"),
  restored: t("Given back (order cancelled)"),
  refunded: t("Refunded"),
  expired: t("Expired"),
  withdrawn: t("Paid back"),
  adjusted: t("Adjusted by staff"),
};

/** The customer's wallet: balance by source, lots and their expiry, activity, and staff changes (audited). */
function WalletCard({ id, canAdjust, canPayBack }: { id: number; canAdjust: boolean; canPayBack: boolean }) {
  const queryClient = useQueryClient();
  const { message, modal } = App.useApp();
  const [form] = Form.useForm<{ amount: string; note: string; expires_on?: string }>();
  const wallet = useQuery({
    queryKey: ["customer-wallet", id],
    queryFn: () =>
      unwrap(client.GET("/api/v1/admin/customers/{user_id}/wallet", { params: { path: { user_id: id } } })),
  });
  const done = (data: Schemas["CustomerWallet"], text: string) => {
    queryClient.setQueryData(["customer-wallet", id], data);
    void message.success(text);
  };
  const adjust = useMutation({
    mutationFn: (body: { amount: string; note: string; expires_on?: string | null }) =>
      unwrap(client.POST("/api/v1/admin/customers/{user_id}/wallet", { params: { path: { user_id: id } }, body })),
    onSuccess: (data) => {
      form.resetFields();
      done(data, t("Wallet updated. Balance: {amount}.", { amount: money(data.balance) }));
    },
    onError: (e) => void message.error(e.message),
  });
  const payBack = useMutation({
    mutationFn: (lotId: number) =>
      unwrap(client.POST("/api/v1/admin/wallet-lots/{lot_id}/withdraw", { params: { path: { lot_id: lotId } } })),
    onSuccess: (data) => done(data, t("Refund created. Send it from Refunds.")),
    onError: (e) => void message.error(e.message),
  });
  const w = wallet.data;
  return (
    <Card
      title={
        <Typography.Title level={2} style={{ fontSize: 15, margin: 0 }}>
          {t("Wallet")}
        </Typography.Title>
      }
      extra={w ? <span className="num">{money(w.balance)}</span> : null}
    >
      {wallet.error ? (
        <Result status="error" title={wallet.error.message} />
      ) : !w ? (
        <Loading shape="rows" />
      ) : (
        <Flex vertical gap={12}>
          <Table
            rowKey="id"
            size="small"
            pagination={false}
            dataSource={w.lots}
            locale={{ emptyText: t("Nothing in the wallet.") }}
            columns={[
              { title: t("From"), render: (_, l) => LOT_SOURCE[l.source] ?? l.source },
              { title: t("Left"), align: "right", className: "num", render: (_, l) => money(l.balance_amount) },
              { title: t("Of"), align: "right", className: "num", render: (_, l) => money(l.initial_amount) },
              { title: t("Expires"), render: (_, l) => l.expires_on ?? t("Never") },
              { title: t("Note"), dataIndex: "note" },
              {
                title: "",
                render: (_, l) =>
                  canPayBack && l.source === "top_up" && Number(l.balance_amount) > 0 ? (
                    <Button
                      size="small"
                      danger
                      onClick={() =>
                        modal.confirm({
                          title: t("Pay back {amount} to the customer's card?", { amount: money(l.balance_amount) }),
                          content: t("It leaves the wallet now; finance sends the refund from Refunds."),
                          okText: t("Pay back"),
                          okButtonProps: { danger: true },
                          onOk: () => payBack.mutateAsync(l.id),
                        })
                      }
                    >
                      {t("Pay back")}
                    </Button>
                  ) : null,
              },
            ]}
          />
          {w.transactions.length > 0 && (
            <ul style={{ margin: 0, paddingInlineStart: 18 }}>
              {w.transactions.slice(0, 10).map((e) => (
                <li key={e.id}>
                  <span className="num">{Number(e.amount) > 0 ? `+${money(e.amount)}` : money(e.amount)}</span> ·{" "}
                  {WALLET_ENTRY[e.entry_type] ?? e.entry_type} · {LOT_SOURCE[e.lot_source] ?? e.lot_source}
                  {e.order_number ? ` · ${e.order_number}` : ""}
                  {e.note ? ` · ${e.note}` : ""}
                  {e.by ? ` · ${t("by {name}", { name: e.by })}` : ""} · {when(e.created_at)}
                </li>
              ))}
            </ul>
          )}
          {canAdjust && (
            <Form
              form={form}
              layout="inline"
              style={{ rowGap: 8 }}
              onFinish={(v) => adjust.mutate({ ...v, expires_on: v.expires_on || null })}
            >
              <Form.Item
                name="amount"
                rules={[{ required: true, message: t("Amount to add (50) or remove (-50).") }]}
                style={{ width: 160 }}
              >
                <InputNumber
                  placeholder={t("+50 or -50")}
                  aria-label={t("QAR to add or remove")}
                  stringMode
                  suffix="QAR"
                />
              </Form.Item>
              <Form.Item
                name="note"
                rules={[{ required: true, message: t("Say why: the customer sees it.") }]}
                style={{ flex: 1, minWidth: 180 }}
              >
                <Input placeholder={t("Reason (the customer sees it)")} aria-label={t("Reason")} maxLength={255} />
              </Form.Item>
              <Form.Item name="expires_on" style={{ width: 170 }}>
                <Input type="date" aria-label={t("Credit expires on (optional)")} />
              </Form.Item>
              <Button htmlType="submit" loading={adjust.isPending}>
                {t("Save")}
              </Button>
            </Form>
          )}
        </Flex>
      )}
    </Card>
  );
}
