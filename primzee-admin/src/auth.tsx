import { CopyOutlined, LockOutlined, MailOutlined, ReloadOutlined } from "@ant-design/icons";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Alert, App, Button, Card, Flex, Form, Input, Space, Typography } from "antd";
import { type ReactNode } from "react";
import { Navigate, useNavigate, useSearchParams } from "react-router";

import { client, hasSession, unwrap } from "./api";
import { t } from "./i18n";

export function useMe() {
  return useQuery({
    queryKey: ["me"],
    queryFn: () => unwrap(client.GET("/api/v1/admin/me")),
    enabled: hasSession(),
    retry: false,
    staleTime: 5 * 60_000,
  });
}

/** `can("orders.update")`: hide what a role can't do (the API enforces it regardless). */
/** `can("orders.view")`; `can("inventory.view|reports.finance")` is either. */
export function useCan() {
  const { data } = useMe();
  return (permission: string) => permission.split("|").some((p) => Boolean(data?.permissions.includes(p)));
}

/** Only same-site paths after sign-in: `?next=https://evil.example` must not become a redirect. */
const safeNext = (next: string | null) => (next?.startsWith("/") && !next.startsWith("//") ? next : "/");

export function Login() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const queryClient = useQueryClient();
  const signIn = useMutation({
    mutationFn: (body: { email: string; password: string }) =>
      unwrap(client.POST("/api/v1/auth/staff/login", { body })),
    onSuccess: async () => {
      await queryClient.resetQueries({ queryKey: ["me"] });
      navigate(safeNext(params.get("next")), { replace: true });
    },
  });

  if (hasSession() && !signIn.isPending && !signIn.isSuccess)
    return <Navigate to={safeNext(params.get("next"))} replace />;

  return (
    <Flex justify="center" align="center" style={{ minHeight: "100dvh", padding: 16, background: "#0A0A0B" }}>
      <Card style={{ width: "100%", maxWidth: 400 }}>
        <Flex vertical gap={4} style={{ marginBottom: 24 }}>
          <span className="wordmark" style={{ fontSize: 28 }}>
            PRIMZEE
          </span>
          <Typography.Title level={1} style={{ fontSize: 18, margin: 0 }}>
            {t("Admin sign in")}
          </Typography.Title>
          <Typography.Text type="secondary">{t("For PRIMZEE staff accounts.")}</Typography.Text>
        </Flex>
        {signIn.error && (
          <Alert type="error" showIcon title={signIn.error.message} style={{ marginBottom: 16 }} role="alert" />
        )}
        <Form layout="vertical" requiredMark onFinish={(v: { email: string; password: string }) => signIn.mutate(v)}>
          <Form.Item
            label={t("Email")}
            name="email"
            rules={[
              { required: true, message: t("Enter your work email.") },
              { type: "email", message: t("Enter a valid email, for example name@primzee.com.") },
            ]}
          >
            <Input prefix={<MailOutlined aria-hidden />} type="email" autoComplete="username" inputMode="email" />
          </Form.Item>
          <Form.Item
            label={t("Password")}
            name="password"
            rules={[{ required: true, message: t("Enter your password.") }]}
          >
            <Input.Password prefix={<LockOutlined aria-hidden />} autoComplete="current-password" />
          </Form.Item>
          <Button type="primary" htmlType="submit" block size="large" loading={signIn.isPending}>
            {t("Sign in")}
          </Button>
        </Form>
        <Typography.Paragraph type="secondary" style={{ marginTop: 16, marginBottom: 0, fontSize: 12 }}>
          {t("Forgot your password? Ask an owner to set a new one for you in People.")}{" "}
          {t("Sign-in locks for 15 minutes after repeated failures.")}
        </Typography.Paragraph>
      </Card>
    </Flex>
  );
}

function AuthCard({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Flex justify="center" align="center" style={{ minHeight: "100dvh", padding: 16, background: "#0A0A0B" }}>
      <Card style={{ width: "100%", maxWidth: 400 }}>
        <Flex vertical gap={4} style={{ marginBottom: 24 }}>
          <span className="wordmark" style={{ fontSize: 28 }}>
            PRIMZEE
          </span>
          <Typography.Title level={1} style={{ fontSize: 18, margin: 0 }}>
            {title}
          </Typography.Title>
        </Flex>
        {children}
      </Card>
    </Flex>
  );
}

/** A strong password for an owner to hand over: four groups of four, no look-alikes (0/O, 1/l/I). */
export function newPassword(): string {
  const letters = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ23456789";
  const picks = crypto.getRandomValues(new Uint32Array(16));
  return Array.from(picks, (n, i) => (i && i % 4 === 0 ? "-" : "") + letters[n % letters.length]).join("");
}

/** A password field for owners: type one or make one, then copy it to give to the person. Shown, not hidden. */
export function PasswordMaker({
  id,
  value,
  onChange,
}: {
  id?: string;
  value?: string;
  onChange?: (v: string) => void;
}) {
  const { message } = App.useApp();
  return (
    <Space.Compact style={{ width: "100%" }}>
      <Input
        id={id}
        value={value}
        onChange={(e) => onChange?.(e.target.value)}
        autoComplete="new-password"
        spellCheck={false}
        maxLength={128}
        style={{ fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace" }}
      />
      <Button icon={<ReloadOutlined aria-hidden />} onClick={() => onChange?.(newPassword())}>
        {t("Make one")}
      </Button>
      <Button
        icon={<CopyOutlined aria-hidden />}
        aria-label={t("Copy the password")}
        disabled={!value}
        onClick={() =>
          void navigator.clipboard.writeText(value ?? "").then(
            () => message.success(t("Password copied.")),
            () => message.error(t("Couldn't copy: select it and copy it yourself.")),
          )
        }
      />
    </Space.Compact>
  );
}

/** Change your own password: the current one, then a new one twice. Your other devices are signed out. */
export function ChangePasswordForm({ onDone, submit }: { onDone: () => void; submit: string }) {
  const queryClient = useQueryClient();
  const [form] = Form.useForm();
  const change = useMutation({
    mutationFn: (v: { current_password: string; new_password: string }) =>
      unwrap(client.POST("/api/v1/admin/me/password", { body: v })),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["me"] });
      onDone();
    },
    onError: (error) => form.setFields(Object.keys(error.fields).map((name) => ({ name, errors: [error.message] }))),
  });
  return (
    <Form
      form={form}
      layout="vertical"
      onFinish={(v: { current_password: string; new_password: string }) =>
        change.mutate({ current_password: v.current_password, new_password: v.new_password })
      }
    >
      {change.error && !Object.keys(change.error.fields).length && (
        <Alert type="error" showIcon title={change.error.message} style={{ marginBottom: 12 }} role="alert" />
      )}
      <Form.Item
        label={t("Current password")}
        name="current_password"
        rules={[{ required: true, message: t("Type the password you signed in with.") }]}
      >
        <Input.Password autoComplete="current-password" />
      </Form.Item>
      <Form.Item
        label={t("New password")}
        name="new_password"
        extra={t("At least 10 characters. A short phrase is easiest to remember.")}
        rules={[{ required: true, min: 10, message: t("Use at least 10 characters.") }]}
      >
        <Input.Password autoComplete="new-password" />
      </Form.Item>
      <Form.Item
        label={t("Type it again")}
        name="again"
        dependencies={["new_password"]}
        rules={[
          { required: true, message: t("Type the password again.") },
          ({ getFieldValue }) => ({
            validator: (_, value) =>
              value === getFieldValue("new_password")
                ? Promise.resolve()
                : Promise.reject(new Error(t("The two passwords don't match."))),
          }),
        ]}
      >
        <Input.Password autoComplete="new-password" />
      </Form.Item>
      <Button type="primary" htmlType="submit" block size="large" loading={change.isPending}>
        {submit}
      </Button>
    </Form>
  );
}

/** After signing in with a password an owner set: choose your own before anything else (the API insists too). */
export function ChooseOwnPassword({ onSignOut }: { onSignOut: () => void }) {
  const { message } = App.useApp();
  return (
    <AuthCard title={t("Choose your own password")}>
      <Typography.Paragraph type="secondary">
        {t("You signed in with a password someone set for you. Choose one only you know to carry on.")}
      </Typography.Paragraph>
      <ChangePasswordForm
        submit={t("Save and continue")}
        onDone={() => void message.success(t("Password saved. Use it next time you sign in."))}
      />
      <Typography.Paragraph style={{ marginTop: 16, marginBottom: 0 }}>
        <Button type="link" style={{ padding: 0 }} onClick={onSignOut}>
          {t("Sign out")}
        </Button>
      </Typography.Paragraph>
    </AuthCard>
  );
}
