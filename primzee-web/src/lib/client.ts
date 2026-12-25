"use client";

import createClient, { type Middleware } from "openapi-fetch";

import type { components, paths } from "./api-schema";

export type Cart = components["schemas"]["Cart"];
export type Order = components["schemas"]["Order"];
export type PlacedOrder = components["schemas"]["PlacedOrder"];
export type Me = components["schemas"]["Me"];
export type ApiError = {
  error: {
    code: string;
    message: string;
    fields: Record<string, string[]>; // stable codes, for programs
    field_messages: Record<string, string>; // one sentence per field, shown to people
    request_id: string;
  };
};

const CART_KEY = "primzee-cart-token";
const API = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";

/** Guest cart token: per-browser, safe to lose (a new bag starts). */
export const cartToken = {
  get: (): string | null => {
    try {
      return localStorage.getItem(CART_KEY);
    } catch {
      return null;
    }
  },
  set: (token: string | null) => {
    try {
      if (token) localStorage.setItem(CART_KEY, token);
      else localStorage.removeItem(CART_KEY);
    } catch {
      /* private mode */
    }
  },
};

/** For what a shopper waits on to add to the bag: a connection that hangs counts as none after 15 s, so they are told and
 *  can try again. */
export const inTime = (ms = 15_000) => AbortSignal.timeout(ms);

const REF_KEY = "primzee-ref";

/** A friend's referral code from a shared link (?ref=CODE), kept in this browser until checkout applies it. */
export const referral = {
  keep: (code: string) => {
    try {
      localStorage.setItem(REF_KEY, code.toUpperCase().slice(0, 30));
    } catch {
      /* private mode: the friend can still type the code */
    }
  },
  take: (): string | null => {
    try {
      const code = localStorage.getItem(REF_KEY);
      localStorage.removeItem(REF_KEY);
      return code;
    } catch {
      return null;
    }
  },
};

/** The typed contact and address for this tab: stepping back to the bag, or switching language, no longer empties the
 * form, as in the app. Kept over the saved address once typed; removed once an order is placed. Storage can be off. */
export const draft = {
  key: "primzee_checkout_draft",
  get(): Record<string, string> {
    try {
      return JSON.parse(sessionStorage.getItem(this.key) ?? "{}") as Record<string, string>;
    } catch {
      return {};
    }
  },
  set(values: Record<string, string> | null) {
    try {
      if (values) sessionStorage.setItem(this.key, JSON.stringify(values));
      else sessionStorage.removeItem(this.key);
    } catch {
      // private browsing: nothing kept
    }
  },
};

/** The API's readable "a session may exist" cookie (tokens stay httpOnly): signed-out visitors skip /me and refresh. */
export const hasSession = () => /(?:^|; )primzee_session=/.test(document.cookie);

let refreshing: Promise<boolean> | null = null;

/** One shared refresh at a time, across tabs too (Web Locks): the API rotates refresh tokens and treats a replay
 * as theft, so two tabs renewing at once with the same token signed the shopper out. The tab that waits renews with
 * the new cookie the first one left. */
function refreshSession(): Promise<boolean> {
  const renew = () =>
    fetch(`${API}/api/v1/auth/token/refresh`, {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json", "X-Client": "primzee-web/0.1.0" },
      body: "{}",
    })
      .then((r) => r.ok)
      .catch(() => false);
  // `await` unwraps the lock's promise (the callback's own promise is resolved before it).
  const locked = async () =>
    navigator.locks ? await navigator.locks.request("primzee-refresh", renew) : await renew();
  refreshing ??= locked().finally(() => {
    refreshing = null;
  });
  return refreshing;
}

// A pristine copy of each request, taken before fetch consumes its body, so a 401 can be replayed once.
const replays = new WeakMap<Request, Request>();

function noConnection() {
  const ar = document.documentElement.lang === "ar";
  const message = ar
    ? "لا يوجد اتصال بالإنترنت. تحقّقي منه وحاولي مرة أخرى."
    : "No connection. Check your internet and try again.";
  return Response.json({ error: { code: "network", message } }, { status: 503 });
}

const session: Middleware = {
  onRequest({ request }) {
    const token = cartToken.get();
    if (token) request.headers.set("X-Cart-Token", token);
    request.headers.set("X-Client", "primzee-web/0.1.0");
    request.headers.set("Accept-Language", document.documentElement.lang || "en");
    replays.set(request, request.clone());
    return request;
  },
  async onResponse({ request, response }) {
    const token = response.headers.get("X-Cart-Token");
    if (token) cartToken.set(token);
    // Access tokens live 15 minutes: refresh once, then replay the request.
    const copy = replays.get(request);
    if (response.status !== 401 || !copy || request.url.includes("/auth/") || !hasSession()) return response;
    // A request's time limit (inTime) counts for this wait too. The renewal itself goes on: stopped half way and sent
    // again, it would look like a stolen token.
    const late = new Promise<false>((stop) => request.signal.addEventListener("abort", () => stop(false)));
    if (await Promise.race([refreshSession(), late])) return fetch(copy).catch(noConnection);
    return request.signal.aborted ? noConnection() : response;
  },
  // No connection (a phone losing signal for a moment): an error reply like any other, so every caller shows a
  // message and frees its button instead of the fetch throwing past it.
  onError: () => noConnection(),
};

export const client = createClient<paths>({ baseUrl: API, credentials: "include" });
client.use(session);

/** The API's error envelope message (already localized and written for shoppers). */
export function messageOf(error: unknown, fallback: string): string {
  return (error as ApiError | undefined)?.error?.message || fallback;
}
