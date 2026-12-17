/**
 * When there's nothing to show, one look everywhere (ui-ux-pro-max: error-clarity, error-recovery, empty-states):
 * an icon in a soft tile, what happened in plain words, what to do about it, and the button that does it.
 * - <State>: the layout, for any message (no access, nothing to print...).
 * - <ErrorState>: a failed load, worded from what failed: no internet, the server not answering, no access, not
 *   found, the server's own fault, or the API's sentence for anything else.
 * - page: the whole screen (the admin couldn't even load who you are), with the logo above it.
 */
import { CompassOutlined, DisconnectOutlined, LockOutlined, WarningOutlined, WifiOutlined } from "@ant-design/icons";
import { Button, Flex } from "antd";
import { useState, useSyncExternalStore, type ReactNode } from "react";
import { Link } from "react-router";

import { ApiFailure } from "./api";
import { t } from "./i18n";
import { Logo } from "./Logo";

type Tone = "plain" | "danger" | "warning";

export function State({
  icon,
  title,
  children,
  actions,
  tone = "plain",
  alert = false,
  page = false,
  heading = false,
}: {
  icon: ReactNode;
  title: string;
  children?: ReactNode;
  actions?: ReactNode;
  tone?: Tone;
  alert?: boolean; // announced at once (a failure), not just shown
  page?: boolean;
  heading?: boolean; // the title is the screen's heading (it stands in for the page)
}) {
  const body = (
    <section className={`state state--${tone}${page ? " state--page" : ""}`} role={alert ? "alert" : undefined}>
      <span className="state__icon" aria-hidden>
        {icon}
      </span>
      {page || heading ? <h1 className="state__title">{title}</h1> : <p className="state__title">{title}</p>}
      {children && <div className="state__text">{children}</div>}
      {actions && (
        <Flex gap={8} wrap justify="center" className="state__actions">
          {actions}
        </Flex>
      )}
    </section>
  );
  if (!page) return body;
  return (
    <div className="state-screen">
      <Logo />
      <main>{body}</main>
    </div>
  );
}

const subscribe = (changed: () => void) => {
  addEventListener("online", changed);
  addEventListener("offline", changed);
  return () => {
    removeEventListener("online", changed);
    removeEventListener("offline", changed);
  };
};
/** Whether the device has a network at all (it can't tell whether PRIMZEE answers). */
const useOnline = () => useSyncExternalStore(subscribe, () => navigator.onLine);

/** A role without this section. */
export function NoAccess({ title = t("Your role doesn't include this section.") }: { title?: string }) {
  return (
    <State icon={<LockOutlined />} title={title} heading>
      {t("An owner can add it to your role in Staff.")}
    </State>
  );
}

export function ErrorState({
  error,
  retry,
  title,
  page = false,
  actions,
}: {
  error: Error; // an ApiFailure from unwrap(), or anything else thrown
  retry?: () => unknown;
  title?: string; // for "not found": what wasn't found ("There's no order PRZ-1")
  page?: boolean;
  actions?: ReactNode; // more ways out, after Try again
}) {
  const online = useOnline();
  const [busy, setBusy] = useState(false);
  const status = error instanceof ApiFailure ? error.status : -1;
  const again = retry && (
    <Button
      type="primary"
      loading={busy}
      onClick={async () => {
        setBusy(true);
        try {
          await retry();
        } finally {
          setBusy(false);
        }
      }}
    >
      {t("Try again")}
    </Button>
  );
  const shared = {
    page,
    actions: (again || actions) && (
      <>
        {again}
        {actions}
      </>
    ),
  };
  if (status === 0)
    return online ? (
      <State {...shared} alert icon={<DisconnectOutlined />} title={t("Can't reach PRIMZEE")}>
        <p>{t("The PRIMZEE server didn't answer. It may be restarting, or this network may be blocking it.")}</p>
        <p className="state__hint">
          {t("Try again in a minute. If it keeps happening, tell whoever looks after the website.")}
        </p>
      </State>
    ) : (
      <State {...shared} alert icon={<WifiOutlined />} title={t("You're offline")}>
        <p>{t("This device has lost its internet connection.")}</p>
        <p className="state__hint">{t("The admin tries again by itself as soon as you're back online.")}</p>
      </State>
    );
  if (status === 403)
    return (
      <State page={page} actions={actions} icon={<LockOutlined />} title={error.message}>
        {t("An owner can add it to your role in Staff.")}
      </State>
    );
  if (status === 404)
    return (
      <State
        page={page}
        icon={<CompassOutlined />}
        title={title ?? error.message}
        actions={
          actions ?? (
            <Link to="/">
              <Button>{t("Go to the dashboard")}</Button>
            </Link>
          )
        }
      >
        {t("It may have been deleted, or the link may be wrong.")}
      </State>
    );
  if (status >= 500)
    return (
      <State {...shared} alert tone="danger" icon={<WarningOutlined />} title={t("Something went wrong on our side")}>
        <p>{t("It isn't anything you did. Try again; if it keeps happening, tell whoever looks after the website.")}</p>
      </State>
    );
  return <State {...shared} alert tone="warning" icon={<WarningOutlined />} title={error.message} />;
}
