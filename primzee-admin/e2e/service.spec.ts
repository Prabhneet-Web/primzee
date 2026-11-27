import { expect, test } from "@playwright/test";

import { expectAccessible } from "./a11y.ts";
import { API } from "./shop.ts";

const ADMIN = { "X-Client": "primzee-admin/0.1.0", Origin: "http://localhost:5173" };
const APP = { "X-Client": "primzee-app/1.0.0 (ios)" };
test.use({ storageState: "e2e/.auth/admin.json" });

test("messages: one sent from the contact page is taken by opening it, noted and closed", async ({ page }) => {
  const name = `E2E Sender ${Date.now().toString().slice(-6)}`;
  const sent = await page.request.post(`${API}/store/contact`, {
    headers: APP,
    data: { name, email: "e2e-sender@example.com", phone_number: "55551234", topic: "delivery", message: "Where?" },
  });
  expect(sent.status()).toBe(202);

  await page.goto("/messages");
  await page.getByRole("button", { name, exact: true }).click();
  const drawer = page.getByRole("dialog");
  await expect(drawer.getByText("Where?")).toBeVisible();
  await expect(drawer.getByRole("link", { name: "WhatsApp" })).toHaveAttribute("href", "https://wa.me/97455551234");
  await expect(drawer.getByText("Being answered", { exact: true })).toBeVisible(); // opening it took it
  await expectAccessible(page);

  await drawer.getByLabel("Add a note").fill("Sent the tracking link.");
  await drawer.getByRole("button", { name: "Add note" }).click();
  await expect(drawer.getByText("Sent the tracking link.")).toBeVisible();
  await drawer.getByRole("button", { name: "Mark done" }).click();
  await expect(page.getByText("Marked done.")).toBeVisible();
  await page.keyboard.press("Escape");
  await page.getByRole("tab", { name: /^Done/ }).click();
  await expect(page.getByRole("button", { name, exact: true })).toBeVisible();
});

test("a batch near its sell-by date: mark it down from the radar, end it, then recall the batch and lift it", async ({
  page,
}) => {
  const lot = `E2ER${Date.now().toString().slice(-6)}`;
  const stock = await (await page.request.get(`${API}/admin/inventory?page_size=50`, { headers: ADMIN })).json();
  const sku = stock.results.find((r: { product_name: string }) => !r.product_name.includes("Velvet Cocoa"));
  const expiry = new Date(Date.now() + 200 * 864e5).toISOString().slice(0, 10); // sold for 20 more days
  const got = await page.request.post(`${API}/admin/inventory/receipts`, {
    headers: ADMIN,
    data: { lines: [{ code: sku.barcode, quantity: 3, lot_number: lot, expiry_date: expiry, unit_cost: "900" }] },
  });
  expect(got.status()).toBe(201);

  await page.goto("/inventory?tab=radar");
  const row = page.getByRole("row").filter({ hasText: lot });
  await expect(row).toBeVisible();
  await expectAccessible(page);
  await row.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Mark down 1 item" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByLabel("Percent off")).toHaveValue("20");
  await expect(dialog.getByRole("list", { name: "New prices" })).toContainText("→");
  await expectAccessible(page);
  await dialog.getByRole("button", { name: "Mark down" }).click();
  await expect(page.getByText("1 item marked down.", { exact: false })).toBeVisible();
  await expect(row.getByText(/20% off until/)).toBeVisible();
  const live = page
    .locator(".ant-card")
    .filter({ hasText: "Marked down now" })
    .getByRole("row", { name: sku.sku_code });
  await live.getByRole("button", { name: "End now" }).click();
  await expect(page.getByText("Markdown ended. The regular price is back.")).toBeVisible();
  await expect(row.getByText(/% off until/)).toHaveCount(0);

  await row.getByRole("link", { name: lot }).click();
  await expect(page.getByRole("heading", { level: 1, name: `Batch ${lot}` })).toBeVisible();
  await expect(page.getByText("No boxes from this batch have gone to an order yet.")).toBeVisible();
  await expectAccessible(page);
  await page.getByRole("button", { name: "Recall this batch" }).click();
  await expect(page.getByRole("button", { name: "Recall", exact: true })).toBeDisabled(); // a reason first
  await page.getByLabel("Why").fill("E2E supplier notice");
  await page.getByRole("button", { name: "Recall", exact: true }).click();
  await expect(page.getByText(`Batch ${lot} recalled: off sale now.`)).toBeVisible();
  await expect(page.getByRole("alert").filter({ hasText: "E2E supplier notice" })).toBeVisible();
  await expectAccessible(page);
  await page.getByRole("button", { name: "Lift recall" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Lift recall" }).click();
  await expect(page.getByText("Recall lifted. The boxes are back on sale.")).toBeVisible();

  // Leave the shared demo stock as it was.
  const lotId = Number(page.url().split("/").pop());
  const tidy = await page.request.post(`${API}/admin/inventory/adjustments`, {
    headers: ADMIN,
    data: { lot_id: lotId, quantity_delta: -3, reason: "count_correction", note: "E2E clean-up" },
  });
  expect(tidy.status()).toBe(200);
});
