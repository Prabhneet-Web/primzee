import { App } from "antd";
import createClient, { type Middleware } from "openapi-fetch";

import type { components, paths } from "./api-schema";
import { lang, t } from "./i18n";

export type Schemas = components["schemas"];

const API = import.meta.env.VITE_API_URL ?? "http://localhost:8000";
const CLIENT = "primzee-admin/0.1.0"; // the API keeps admin sessions in their own cookies

/** The API's readable "a staff session may exist" cookie; the tokens themselves are httpOnly. */
export const hasSession = () => /(?:^|; )primzee_admin_session=/.test(document.cookie);

let refreshing: Promise<boolean> | null = null;

/** One refresh at a time, across tabs too (Web Locks): the API rotates refresh tokens and treats a replayed one as
 * theft, so opening Orders, Customers and Stock at once signed staff out. The waiting tab renews with the new cookie. */
function refreshSession(): Promise<boolean> {
  const renew = () =>
    fetch(`${API}/api/v1/auth/token/refresh`, {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json", "X-Client": CLIENT },
      body: "{}",
    })
      .then((r) => r.ok)
      .catch(() => false);
  // `await` unwraps the lock's promise (the callback's own promise is resolved before it).
  const locked = async () =>
    navigator.locks ? await navigator.locks.request("primzee-admin-refresh", renew) : await renew();
  refreshing ??= locked().finally(() => {
    refreshing = null;
  });
  return refreshing;
}

const replays = new WeakMap<Request, Request>(); // pristine copies, so a 401 can be replayed once after refresh

const session: Middleware = {
  onRequest({ request }) {
    request.headers.set("X-Client", CLIENT);
    request.headers.set("Accept-Language", lang); // API messages and setting names in the admin's language
    replays.set(request, request.clone());
    return request;
  },
  async onResponse({ request, response }) {
    const copy = replays.get(request);
    if (response.status === 401 && copy && !request.url.includes("/auth/") && hasSession() && (await refreshSession()))
      return fetch(copy);
    return response;
  },
};

export const client = createClient<paths>({ baseUrl: API, credentials: "include" });
client.use(session);

/** An API error envelope as a thrown Error: `message` is written for people and shown as is. */
export class ApiFailure extends Error {
  status: number;
  fields: Record<string, string>; // field -> a sentence saying what to fix
  code: string; // the API's error code, e.g. "two_step_needed"

  constructor(status: number, message: string, fields: Record<string, string> = {}, code = "") {
    super(message);
    this.status = status;
    this.fields = fields;
    this.code = code;
  }
}

// Every query and mutation error is an ApiFailure (unwrap guarantees it).
declare module "@tanstack/react-query" {
  interface Register {
    defaultError: ApiFailure;
  }
}

type Envelope = { error?: { code?: string; message?: string; field_messages?: Record<string, string> } };

/** openapi-fetch result -> data, or a thrown ApiFailure (what TanStack Query expects). */
export async function unwrap<T>(call: Promise<{ data?: T; error?: unknown; response: Response }>): Promise<T> {
  const { data, error, response } = await call.catch(() => {
    throw new ApiFailure(0, t("Can't reach PRIMZEE. Check your connection and try again."));
  });
  if (response.ok) return data as T;
  const body = (error as Envelope | undefined)?.error;
  throw new ApiFailure(
    response.status,
    body?.message ?? t("Something went wrong. Try again."),
    body?.field_messages,
    body?.code ?? "",
  );
}

/** Downloads a table as CSV with the staff session (a plain link wouldn't carry the admin cookie's header). */
export function useCsv() {
  const { message } = App.useApp();
  return async (
    path:
      | "/api/v1/admin/reports/sales"
      | "/api/v1/admin/reports/payments"
      | "/api/v1/admin/reports/stock"
      | "/api/v1/admin/reports/wallet"
      | "/api/v1/admin/wallets"
      | "/api/v1/admin/catalog/sheet"
      | "/api/v1/admin/customers",
    query: Record<string, string>,
    name: string,
  ) => {
    const { data, error } = await client.GET(path, { params: { query: { ...query, export: "csv" } }, parseAs: "blob" });
    if (error || !data) return void message.error(t("The report couldn't be downloaded. Try again."));
    const url = URL.createObjectURL(data as Blob);
    Object.assign(document.createElement("a"), { href: url, download: `${name}.csv` }).click();
    URL.revokeObjectURL(url);
  };
}
