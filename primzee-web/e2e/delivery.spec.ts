import { readFileSync } from "node:fs";

import { expect, test } from "@playwright/test";

import { API as API_HOST } from "./shopper";

const API = `${API_HOST}/api/v1`; // the API this run uses (the test stack locally), never a fixed port
const SECRET =
  process.env.REVALIDATE_SECRET ?? /REVALIDATE_SECRET=(.+)/.exec(readFileSync(".env.local", "utf8"))?.[1] ?? "";

type Method = { method_code: string; estimated_days_max: number; base_rate_amount: string; is_active: boolean };

// The product page promises only what staff have set in PRIMZEE Admin: same day while that option is on, what
// delivery really costs, and the payment methods switched on. Nothing about delivery is fixed in the site's words.
test("delivery and payment promises follow the admin's delivery options and payment methods", async ({
  page,
  request,
  baseURL,
}) => {
  const admin = { "X-Client": "primzee-admin/0.1.0", Origin: baseURL ?? "" };
  const signedIn = await request.post(`${API}/auth/staff/login`, {
    headers: admin,
    data: { email: "admin@example.com", password: "primzee-dev-admin" },
  });
  expect(signedIn.ok()).toBe(true);
  const refresh = () =>
    request.post("/api/revalidate", { headers: { "X-Revalidate-Secret": SECRET }, data: { tags: ["settings"] } });
  const methods: Method[] = await (await request.get(`${API}/admin/shipping-methods`, { headers: admin })).json();
  const payments = (await (await request.get(`${API}/store/app-config`)).json()).payment_methods as string[];
  const sameDay = methods.filter((m) => m.is_active && m.estimated_days_max === 0);
  const cheapest = methods
    .filter((m) => m.is_active)
    .sort((a, b) => Number(a.base_rate_amount) - Number(b.base_rate_amount));
  const save = (m: Method, change: Partial<Method> & { free_shipping_threshold?: string | null }) =>
    request.put(`${API}/admin/shipping-methods/${m.method_code}`, { headers: admin, data: { ...m, ...change } });
  try {
    for (const m of sameDay) expect((await save(m, { is_active: false })).ok()).toBe(true);
    for (const m of cheapest.filter((x) => !sameDay.includes(x)))
      expect((await save(m, { base_rate_amount: "15.000", free_shipping_threshold: "200.000" })).ok()).toBe(true);
    const only = await request.put(`${API}/admin/settings/payment_methods`, {
      headers: admin,
      data: { value: ["card", "cash_on_delivery"] },
    });
    expect(only.ok()).toBe(true);
    await refresh();

    // Pages other visitors were loading at the moment of the refresh can still hold the old words for a moment.
    const promises = page.locator(".assure").first();
    await expect(async () => {
      await page.goto("/en/p/puralenses-velvet-cocoa");
      await expect(promises).toContainText("Secure checkout: card or cash on delivery", { timeout: 1_000 });
    }).toPass({ timeout: 15_000 });
    await expect(promises).toContainText(/Free delivery on orders of QAR\s?200 or more/);
    await expect(promises).not.toContainText("same-day");
    await page.getByText("Delivery and returns").first().click(); // the streamed page can hold copies a moment
    await expect(
      page
        .locator(".acc__body li")
        .filter({ hasText: /QAR\s?15/ })
        .first(),
    ).toContainText(/free from QAR\s?200/);
  } finally {
    for (const m of methods) await save(m, {});
    await request.put(`${API}/admin/settings/payment_methods`, { headers: admin, data: { value: payments } });
    await refresh();
  }
});
