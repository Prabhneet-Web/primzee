import { expect, test, type Locator, type Page } from "@playwright/test";

import { expectAccessible } from "./a11y.ts";
import { API } from "./shop.ts";

const ADMIN = { "X-Client": "primzee-admin/0.1.0", Origin: "http://localhost:5173" };
test.use({ storageState: "e2e/.auth/admin.json" });

/** Type into an antd select, wait for the matching option to show, take it. */
async function pick(page: Page, field: Locator, text: string, option: string | RegExp = text) {
  await field.fill(text);
  await expect(page.locator(".ant-select-item-option", { hasText: option }).first()).toBeVisible();
  await field.press("Enter");
}

test("purchase order: price a product, draft an order, send it, receive the boxes with shipping spread", async ({
  page,
}) => {
  test.setTimeout(60_000); // the whole journey, from price list to received
  await page.goto("/purchase-orders?tab=prices"); // signed in (the app refreshes the session) before the API calls
  await expect(page.getByRole("heading", { level: 1, name: "Purchase orders" })).toBeVisible();
  const stamp = Date.now().toString().slice(-6);
  const supplierName = `E2E Lens Supplier ${stamp}`;
  const made = await page.request.post(`${API}/admin/accounts/suppliers`, {
    headers: ADMIN,
    data: { name: supplierName, contact: "+974 5555 0000" },
  });
  expect(made.status()).toBe(201);
  const supplier = await made.json();
  const stock = await (await page.request.get(`${API}/admin/inventory?page_size=50`, { headers: ADMIN })).json();
  const sku = stock.results.find((r: { product_name: string }) => !r.product_name.includes("Velvet Cocoa"));

  // Supplier prices: what a box costs from them
  await page.reload();
  await page.getByRole("button", { name: "Add a price" }).click();
  const priceDialog = page.getByRole("dialog");
  await pick(page, priceDialog.getByLabel("Supplier", { exact: true }), supplierName);
  await pick(page, priceDialog.getByLabel("Product"), sku.product_name);
  await priceDialog.getByLabel("Cost a box, in the supplier's currency").fill("40");
  await priceDialog.getByLabel("Delivery (days)").fill("7");
  await expectAccessible(page, ".ant-modal");
  await priceDialog.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Price saved.")).toBeVisible();
  await expect(page.getByRole("row", { name: new RegExp(supplierName) })).toBeVisible();

  // A draft, filled in by searching for the item, then sent
  await page.goto("/purchase-orders");
  await page.getByRole("button", { name: "New purchase order" }).click();
  await pick(page, page.getByRole("dialog").getByLabel("Supplier", { exact: true }), supplierName);
  await page.getByRole("button", { name: "Make draft" }).click();
  await expect(page.getByRole("heading", { level: 1, name: /^PO-\d{5}$/ })).toBeVisible();
  const number = await page.getByRole("heading", { level: 1 }).innerText();
  await pick(page, page.getByLabel("Add an item"), sku.sku_code);
  await page.getByLabel(`Boxes of ${sku.sku_code}`).fill("4");
  await expect(page.getByRole("button", { name: "Send" })).toBeDisabled(); // save first
  await expectAccessible(page);
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Saved.")).toBeVisible();
  await expect(page.getByText("QAR 160.00").first()).toBeVisible(); // 4 boxes at the supplier's 40
  await page.getByRole("button", { name: "Send", exact: true }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Send" }).click();
  await expect(page.getByText("Sent. Print it or copy it to the supplier.")).toBeVisible();
  await expect(page.getByText("Sent, waiting")).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0); // the confirmation has closed, overlay and all
  await expectAccessible(page);

  // The delivery: batch, expiry and shipping, then the order is received
  await page.getByRole("button", { name: "Receive a delivery" }).click();
  const receive = page.getByRole("dialog");
  await receive.getByLabel("Batch number on the boxes").fill(`E2EPO${stamp}`);
  await receive.getByLabel("Expiry date", { exact: true }).fill("31 Dec 2029");
  await receive.getByLabel("Expiry date", { exact: true }).press("Enter");
  await receive.getByLabel("Shipping and customs for this delivery (QAR)").fill("8");
  await expectAccessible(page, ".ant-modal");
  await receive.getByRole("button", { name: "Receive 4 boxes" }).click();
  await expect(page.getByText("4 boxes received. They're on sale now.")).toBeVisible();
  await expect(page.getByText("Received", { exact: true }).first()).toBeVisible();
  const deliveries = page.locator(".ant-card").filter({ hasText: "Deliveries" });
  await expect(deliveries.getByRole("link", { name: `E2EPO${stamp}` })).toBeVisible();
  await expect(deliveries.getByText("QAR 2.00")).toBeVisible(); // 8 over 4 boxes

  // The supplier's invoice: billed for 5 boxes, 4 came, so it's flagged before anyone pays it
  const invoice = page.locator(".ant-card").filter({ hasText: "Supplier invoice" });
  await invoice.getByLabel("Invoice number").fill(`INV-${stamp}`);
  await invoice.getByLabel("Invoice total (QAR)").fill("200");
  await invoice.getByRole("button", { name: "Save invoice" }).click();
  await expect(invoice.getByText("Billed QAR 40.00 more than what arrived. Check before paying.")).toBeVisible();
  await expectAccessible(page);

  // The forwarder's bill for that shipping, as finance records it: the books' "costs to spread" come back to zero
  const bill = await page.request.post(`${API}/admin/accounts/bills`, {
    headers: ADMIN,
    data: {
      supplier_id: supplier.id,
      bill_date: new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Qatar" }),
      category: "landed",
      description: "E2E freight",
      amount: "8",
    },
  });
  expect(bill.status()).toBe(201);

  // The list finds it; leave the shared demo stock as it was
  await page.goto(`/purchase-orders?status=all&q=${number}`);
  await expect(page.getByRole("link", { name: number })).toBeVisible();
  await expectAccessible(page);
  const lots = await (await page.request.get(`${API}/admin/inventory/${sku.sku_code}`, { headers: ADMIN })).json();
  const lot = lots.lots.find((l: { lot_number: string }) => l.lot_number === `E2EPO${stamp}`);
  expect(lot).toBeTruthy();
  const tidy = await page.request.post(`${API}/admin/inventory/adjustments`, {
    headers: ADMIN,
    data: { lot_id: lot.id, quantity_delta: -4, reason: "count_correction", note: "E2E clean-up" },
  });
  expect(tidy.status()).toBe(200);
});
