import { expect, test } from "@playwright/test";

import { expectAccessible } from "./a11y.ts";
import { API } from "./shop.ts";

const ADMIN = { "X-Client": "primzee-admin/0.1.0", Origin: "http://localhost:5173" };
test.use({ storageState: "e2e/.auth/admin.json" });

test("catalogue spreadsheet: upload a price change, see it first, apply it, then put it back", async ({ page }) => {
  await page.goto("/catalog/products");
  await expect(page.getByRole("button", { name: "Upload spreadsheet" })).toBeVisible();
  const stock = await (await page.request.get(`${API}/admin/inventory?page_size=1`, { headers: ADMIN })).json();
  const code = stock.results[0].sku_code;
  const detail = await (await page.request.get(`${API}/admin/catalog/sheet`, { headers: ADMIN })).text();
  const line = detail.split(/\r?\n/).find((l) => l.startsWith(`${code},`)) ?? "";
  const price = Number(line.split(",")[5]);
  const upload = async (value: number, before: number) => {
    await page.getByRole("button", { name: "Upload spreadsheet" }).click();
    const dialog = page.getByRole("dialog");
    await dialog.locator('input[type="file"]').setInputFiles({
      name: "prices.csv",
      mimeType: "text/csv",
      buffer: Buffer.from(`sku_code,price\n${code},${value}\n`),
    });
    await expect(dialog.getByText("1 item changes")).toBeVisible();
    await expect(dialog.locator(".ant-table-tbody")).toContainText(
      `Price: QAR ${before.toFixed(2)} → QAR ${value.toFixed(2)}`,
    );
    return dialog;
  };
  try {
    const dialog = await upload(price + 1, price);
    await expectAccessible(page, ".ant-modal");
    await dialog.getByRole("button", { name: "Apply 1 change" }).click();
    await expect(page.getByText("1 item updated.")).toBeVisible();
  } finally {
    // The original price back, whatever happened above (a failed check mustn't leave the shop changed).
    const back = await page.request.post(`${API}/admin/catalog/sheet/import`, {
      headers: ADMIN,
      data: { rows: [{ line: 2, sku_code: code, price: String(price) }], apply: true },
    });
    expect(back.status()).toBe(200);
  }
});

test("customers: pick a segment, sort, and download the list", async ({ page }) => {
  await page.goto("/customers");
  await page.getByLabel("Segment").click();
  await page.locator(".ant-select-item-option", { hasText: "Never ordered" }).click();
  await expect(page).toHaveURL(/segment=never_ordered/);
  await page.getByText("Agreed to marketing").click();
  await expect(page).toHaveURL(/marketing=1/);
  await expectAccessible(page);
  const file = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download list" }).click();
  expect((await file).suggestedFilename()).toBe("primzee-customers.csv");
});

test("deliveries, refills and wallet approvals open, accessible", async ({ page }) => {
  await page.goto("/deliveries");
  await expect(page.getByRole("heading", { level: 1, name: /^Deliveries/ })).toBeVisible();
  await expectAccessible(page);
  await page.goto("/refills");
  await expect(page.getByRole("heading", { level: 1, name: "Refills due" })).toBeVisible();
  await expectAccessible(page);
  await page.goto("/wallets?tab=approvals");
  await expect(page.getByRole("tab", { name: "Waiting for approval" })).toHaveAttribute("aria-selected", "true");
  await expectAccessible(page);
});
