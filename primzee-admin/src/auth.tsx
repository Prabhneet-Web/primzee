import { CopyOutlined, LockOutlined, MailOutlined, ReloadOutlined, SafetyOutlined } from "@ant-design/icons";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Alert, App, Button, Card, Flex, Form, Input, QRCode, Space, Typography, type InputRef } from "antd";
import { useEffect, useRef, useState, type ReactNode } from "react";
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
  const [asked, setAsked] = useState(false); // the password was right; now the authenticator code
  const codeField = useRef<InputRef>(null);
  useEffect(() => {
    if (asked) codeField.current?.focus(); // the new field, ready to type into
  }, [asked]);
  const signIn = useMutation({
    mutationFn: (body: { email: string; password: string; code?: string }) =>
      unwrap(client.POST("/api/v1/auth/staff/login", { body: { ...body, code: body.code ?? "" } })),
    onError: (e) => {
      if (e.code === "two_step_needed") setAsked(true);
    },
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
        {signIn.error && signIn.error.code !== "two_step_needed" && (
          <Alert type="error" showIcon title={signIn.error.message} style={{ marginBottom: 16 }} role="alert" />
        )}
        <Form
          layout="vertical"
          requiredMark
          onFinish={(v: { email: string; password: string; code?: string }) => signIn.mutate(v)}
        >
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
          {asked && (
            <Form.Item
              label={t("Code from your authenticator app")}
              name="code"
              extra={t("Lost your phone? Type one of your recovery codes instead, or ask an owner.")}
              rules={[{ required: true, message: t("Enter the 6-digit code.") }]}
            >
              <Input
                prefix={<SafetyOutlined aria-hidden />}
                autoComplete="one-time-code"
                inputMode="numeric"
                maxLength={20}
                ref={codeField}
              />
            </Form.Item>
          )}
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

/**
 * Setting up two-step sign-in: scan the QR code with an authenticator app (Google Authenticator, Microsoft
 * Authenticator, 1Password...), type its first code, then keep the recovery codes shown once.
 */
export function TwoStepSetup({ onDone }: { onDone: () => void }) {
  const queryClient = useQueryClient();
  const { message } = App.useApp();
  const [code, setCode] = useState("");
  const start = useMutation({ mutationFn: () => unwrap(client.POST("/api/v1/admin/me/two-step")) });
  const confirm = useMutation({
    mutationFn: () => unwrap(client.PUT("/api/v1/admin/me/two-step", { body: { code: code.trim() } })),
  });
  const codes = confirm.data?.recovery_codes;
  if (codes)
    return (
      <Flex vertical gap={12}>
        <Alert
          type="success"
          showIcon
          title={t("Two-step sign-in is on.")}
          description={t(
            "Keep these recovery codes somewhere safe, away from your phone. Each one signs you in once if you lose it. They won't be shown again.",
          )}
        />
        <pre className="recovery-codes" aria-label={t("Recovery codes")}>
          {codes.join("\n")}
        </pre>
        <Flex gap={8} wrap>
          <Button
            icon={<CopyOutlined aria-hidden />}
            onClick={() =>
              void navigator.clipboard.writeText(codes.join("\n")).then(() => message.success(t("Copied.")))
            }
          >
            {t("Copy codes")}
          </Button>
          <Button
            type="primary"
            onClick={() => {
              void queryClient.invalidateQueries({ queryKey: ["me"] });
              onDone();
            }}
          >
            {t("I've kept them")}
          </Button>
        </Flex>
      </Flex>
    );
  if (!start.data)
    return (
      <Flex vertical gap={12}>
        <Typography.Paragraph style={{ margin: 0 }}>
          {t(
            "Each time you sign in, you'll also type a 6-digit code from an app on your phone, so a stolen password alone can't open the admin.",
          )}
        </Typography.Paragraph>
        {start.error && <Alert type="error" showIcon role="alert" title={start.error.message} />}
        <Button type="primary" loading={start.isPending} onClick={() => start.mutate()} style={{ alignSelf: "start" }}>
          {t("Set it up")}
        </Button>
      </Flex>
    );
  return (
    <Flex vertical gap={12}>
      <Typography.Paragraph style={{ margin: 0 }}>
        {t("1. Open an authenticator app on your phone and scan this code (or type the key under it).")}
      </Typography.Paragraph>
      <Flex vertical align="center" gap={8}>
        <QRCode
          value={start.data.uri}
          size={180}
          bordered={false}
          aria-label={t("QR code to scan with your authenticator app")}
        />
        <Typography.Text copyable code style={{ wordBreak: "break-all", textAlign: "center" }}>
          {start.data.secret}
        </Typography.Text>
      </Flex>
      <Form layout="vertical" requiredMark={false} onFinish={() => confirm.mutate()}>
        <Form.Item
          label={t("2. Type the 6-digit code the app shows")}
          htmlFor="two-step-code"
          validateStatus={confirm.error ? "error" : undefined}
          help={confirm.error?.message}
        >
          <Input
            id="two-step-code"
            value={code}
            onChange={(e) => setCode(e.target.value)}
            autoComplete="one-time-code"
            inputMode="numeric"
            maxLength={6}
          />
        </Form.Item>
        <Button type="primary" htmlType="submit" loading={confirm.isPending} disabled={code.trim().length !== 6}>
          {t("Switch it on")}
        </Button>
      </Form>
    </Flex>
  );
}

/** The shop requires two-step sign-in and this person hasn't set it up: nothing else opens until they do. */
export function MustSetUpTwoStep({ onSignOut }: { onSignOut: () => void }) {
  return (
    <AuthCard title={t("Set up two-step sign-in")}>
      <Typography.Paragraph type="secondary">
        {t("The shop requires it for every staff member. It takes a minute.")}
      </Typography.Paragraph>
      <TwoStepSetup onDone={() => undefined} />
      <Typography.Paragraph style={{ marginTop: 16, marginBottom: 0 }}>
        <Button type="link" style={{ padding: 0 }} onClick={onSignOut}>
          {t("Sign out")}
        </Button>
      </Typography.Paragraph>
    </AuthCard>
  );
}

/** Your own two-step sign-in from the account menu: set it up, or switch it off with a code. */
export function TwoStepPanel({ onDone }: { onDone: () => void }) {
  const queryClient = useQueryClient();
  const { message } = App.useApp();
  const [code, setCode] = useState("");
  const state = useQuery({ queryKey: ["two-step"], queryFn: () => unwrap(client.GET("/api/v1/admin/me/two-step")) });
  const off = useMutation({
    mutationFn: () => unwrap(client.POST("/api/v1/admin/me/two-step/off", { body: { code: code.trim() } })),
    onSuccess: () => {
      for (const key of [["two-step"], ["me"]]) void queryClient.invalidateQueries({ queryKey: key });
      void message.success(t("Two-step sign-in is off."));
      onDone();
    },
  });
  if (!state.data) return null;
  if (!state.data.on) return <TwoStepSetup onDone={onDone} />;
  return (
    <Flex vertical gap={12}>
      <Alert
        type="success"
        showIcon
        title={t("Two-step sign-in is on.")}
        description={t("{n} recovery codes left.", { n: state.data.recovery_left })}
      />
      {state.data.enforced ? (
        <Typography.Paragraph type="secondary" style={{ margin: 0 }}>
          {t("The shop requires it, so it stays on. New phone? Ask an owner to reset it, then set it up again.")}
        </Typography.Paragraph>
      ) : (
        <Form layout="vertical" requiredMark={false} onFinish={() => off.mutate()}>
          <Form.Item
            label={t("To switch it off, type a code from your app")}
            htmlFor="two-step-off"
            validateStatus={off.error ? "error" : undefined}
            help={off.error?.message}
          >
            <Input
              id="two-step-off"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              autoComplete="one-time-code"
              inputMode="numeric"
              maxLength={20}
            />
          </Form.Item>
          <Button danger htmlType="submit" loading={off.isPending} disabled={!code.trim()}>
            {t("Switch it off")}
          </Button>
        </Form>
      )}
    </Flex>
  );
}
