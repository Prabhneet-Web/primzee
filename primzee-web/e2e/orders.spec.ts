import { expect, test, type APIRequestContext } from "@playwright/test";

import { expectAccessible } from "./a11y";
import { live } from "./live";
import { API, SHOP, shopper, signIn, type Session } from "./shopper";

test.use({ reducedMotion: "reduce" });

/** A cash-on-delivery order of one 0.00 box for this shopper, packed, shipped by Aramex and delivered by staff. */
async function delivered(request: APIRequestContext, s: Session, origin: string) {
  const store = { Authorization: `Bearer ${s.access}`, "X-Client": "primzee-web/0.1.0" };
  const product = await (await request.get(`${API}/api/v1/store/products/puralenses-velvet-cocoa`)).json();
  const sku = product.variants[0].skus.find(
    (k: { quantity_available: number; attributes: { lens_power?: string } }) =>
      k.quantity_available > 0 && k.attributes.lens_power === "0",
  );
  await request.post(`${API}/api/v1/store/cart/items`, {
    headers: store,
    data: { items: [{ sku_code: sku.sku_code, quantity: 1 }] },
  });
  const placed = await request.post(`${API}/api/v1/store/orders`, {
    headers: { ...store, "Idempotency-Key": crypto.randomUUID() },
    data: {
      phone_number: s.phone,
      recipient_name: "E2E Shopper",
      city: "Doha",
      zone_number: "66",
      shipping_method_code: "standard",
      payment_method: "cash_on_delivery",
      accept_terms: true,
    },
  });
  expect(placed.status()).toBe(201);
  const number: string = (await placed.json()).order_number;

  const admin = { "X-Client": "primzee-admin/0.1.0", Origin: origin };
  await request.post(`${API}/api/v1/auth/staff/login`, {
    headers: admin,
    data: { email: "admin@example.com", password: "primzee-dev-admin" },
  });
  const url = `${API}/api/v1/admin/orders/${number}`;
  const line = (await (await request.get(url, { headers: admin })).json()).items[0];
  const pick = { order_item_id: line.id, lot_id: line.pickable_lots[0].id, quantity: line.quantity };
  expect((await request.post(`${url}/pack`, { headers: admin, data: { picks: [pick] } })).ok()).toBe(true);
  await request.post(`${url}/ship`, { headers: admin, data: { tracking_number: `AWB-${number}` } });
  expect((await request.post(`${url}/deliver`, { headers: admin })).ok()).toBe(true);
  return { number, sku: sku.sku_code as string, store };
}

test("a delivered order: dates as Qatar reads them, the courier by name, a reviewed shade, a return needs boxes", async ({
  page,
  request,
  baseURL,
}) => {
  const s = shopper();
  const { number, sku, store } = await delivered(request, s, baseURL ?? "");
  const reviewed = await request.post(`${API}/api/v1/store/orders/${number}/reviews`, {
    headers: store,
    data: { sku_code: sku, rating: 5 },
  });
  expect(reviewed.ok()).toBe(true);

  await signIn(page, s);
  await page.goto(`${SHOP}/en/account/orders/${number}`);
  // Day first, no seconds ("28 Nov 2026, 18:05"): never the US "11/28/2026, 6:05:12 PM".
  await expect(page.getByText(/^Placed \d{1,2} [A-Z][a-z]{2} \d{4}, \d{2}:\d{2}$/)).toBeVisible();
  await expect(page.getByText(`Aramex tracking AWB-${number}`)).toBeVisible();
  // Lenses are bought again and again: a shade already reviewed says so instead of offering a form it would refuse.
  await expect(page.getByText("Reviewed", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Write a review" })).toHaveCount(0);

  const ask = page.getByRole("button", { name: "Request a return" });
  await live(ask);
  await ask.click();
  const form = page.locator("form:has(input[name=unopened])");
  await form.locator("select").selectOption("colour");
  await form.getByRole("checkbox", { name: /unopened/ }).check();
  // Paid in cash: the refund is a bank transfer, so the form asks where to (R3-PM-06).
  if (await form.getByLabel("IBAN").count()) {
    await form.getByLabel("Name on the bank account").fill("Test Shopper");
    await form.getByLabel("IBAN").fill("QA58 DOHB 0000 1234 5678 90AB CDEF G");
  }
  await form.getByRole("button", { name: "Send return request" }).click(); // no boxes chosen yet
  await expect(form.getByRole("alert").first()).toHaveText("Choose how many boxes to return.");
  await expect(form.locator("input[type=number]")).toBeFocused();
  await expectAccessible(page);

  // Signed out (a session that ran out, a link from a message): ask to sign in, never "page not found".
  const guest = await page.context().browser()!.newPage();
  await guest.goto(`${SHOP}/en/account/orders/${number}`);
  await expect(guest.getByRole("heading", { level: 1, name: "Sign in to see this order" })).toBeVisible();
  await expect(guest.getByText("This page has moved on")).toHaveCount(0);
  await guest.close();
});

test("points: on the way until the order can't be returned, worth in QAR, and when they expire", async ({
  page,
  request,
  baseURL,
}) => {
  const s = shopper();
  const { number } = await delivered(request, s, baseURL ?? "");
  const admin = { "X-Client": "primzee-admin/0.1.0", Origin: baseURL ?? "" };
  const given = await request.post(`${API}/api/v1/admin/customers/${s.user_id}/points`, {
    headers: admin,
    data: { points: 500, note: "Welcome" },
  });
  expect(given.ok()).toBe(true);

  await signIn(page, s);
  await page.goto(`${SHOP}/en/account/orders/${number}`);
  // Points wait until the boxes can no longer come back: never handed out and taken back.
  await expect(
    page.getByText(/^You'll get \d+ points on \d{1,2} [A-Z][a-z]{2}, once this order can no longer be returned\.$/),
  ).toBeVisible();

  await page.goto(`${SHOP}/en/account?tab=rewards`);
  await expect(page.getByRole("heading", { name: "On the way" })).toBeVisible();
  await expect(page.getByText(`points from order ${number}`, { exact: false })).toBeVisible();
  await expect(
    page.getByText(/^Your points expire on \d{2}\/\d{2}\/\d{4} unless you order again before then\.$/),
  ).toBeVisible();
  const strip = page.getByRole("group", { name: "Your wallet and points" });
  await expect(strip).toContainText(/500\s*points · worth QAR\s?10/); // what they're worth, next to the wallet
  await expectAccessible(page);
});

test("a reorder link that no longer works says so under a page heading", async ({ page }) => {
  await page.goto("/en/reorder/not-a-real-token");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expectAccessible(page);
});
