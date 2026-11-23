import { expect, test } from "@playwright/test";

import { expectAccessible } from "./a11y.ts";

const API = "http://localhost:8000/api/v1";
test.use({ storageState: "e2e/.auth/admin.json" });

test("receive a delivery by scanning, then adjust it and see the history", async ({ page }) => {
  const lot = `E2E${Date.now().toString().slice(-7)}`;
  // Admin calls need the admin client header: the API keeps admin sessions in their own cookies.
  const admin = { headers: { "X-Client": "primzee-admin/0.1.0" } };
  const found = await (await page.request.get(`${API}/admin/inventory?q=Velvet%20Cocoa&page_size=1`, admin)).json();
  const sku = found.results[0];

  await page.goto("/inventory/receive");
  await expect(page.getByLabel("Scan the barcode or type the item code")).toBeFocused(); // ready for the scanner
  await page.getByLabel("Batch number on the boxes").fill(lot);
  await page.getByLabel("Expiry date").fill("31 Dec 2028");
  await page.getByLabel("Expiry date").press("Enter");
  for (let i = 0; i < 2; i++) {
    await page.getByLabel("Scan the barcode or type the item code").fill(sku.barcode);
    await page.getByLabel("Scan the barcode or type the item code").press("Enter");
  }
  await expect(page.getByLabel(`Boxes of ${sku.sku_code}`)).toHaveValue("2"); // a second scan is a second box
  await page.getByLabel("Scan the barcode or type the item code").fill("NOT-A-CODE");
  await page.getByLabel("Scan the barcode or type the item code").press("Enter");
  await expect(page.getByText("Nothing has the code NOT-A-CODE.", { exact: false })).toBeVisible();
  await expectAccessible(page);
  await page.getByRole("button", { name: "Receive 2 boxes" }).click();
  await expect(page.getByText("2 boxes received for 1 items. They're on sale now.")).toBeVisible();

  await page.goto(`/inventory?q=${sku.sku_code}`);
  await page
    .getByRole("button", { name: new RegExp(sku.variant_name) })
    .first()
    .click();
  const drawer = page.getByRole("dialog");
  await expect(drawer.getByRole("cell", { name: lot })).toBeVisible();
  await drawer.getByLabel("Batch", { exact: true }).fill(lot);
  await drawer.getByLabel("Batch", { exact: true }).press("Enter");
  await drawer.getByLabel("Boxes (+ add, − remove)").fill("-1");
  await drawer.getByLabel("Reason").fill("Damaged");
  await drawer.getByLabel("Reason").press("Enter");
  await drawer.getByRole("button", { name: "Save adjustment" }).click();
  await expect(page.getByText("Stock adjusted.")).toBeVisible();
  await expect(drawer.getByText(new RegExp(`Adjusted -1 · batch ${lot}`))).toBeVisible();
  await expectAccessible(page);
});

test("stock grid shows a product's shades by power", async ({ page }) => {
  await page.goto("/inventory?tab=grid");
  await page.getByRole("combobox", { name: "Product", exact: true }).fill("Velvet Cocoa");
  await expect(page.locator(".ant-select-item-option", { hasText: "Velvet Cocoa" })).toBeVisible(); // list loaded
  await page.getByRole("combobox", { name: "Product", exact: true }).press("Enter");
  await expect(
    page.getByRole("table").filter({ hasText: "Boxes available" }).getByRole("rowheader").first(),
  ).toBeVisible();
  await expect(page.getByRole("columnheader", { name: "−2.00" })).toBeVisible();
  await expectAccessible(page);
});

test("reports: sales grouped by power with a chart and a table; CSV downloads", async ({ page }) => {
  await page.goto("/reports?tab=sales"); // finance staff land on Accounts' overview; sales is its own tab
  await page.getByRole("radiogroup", { name: "Group sales" }).getByText("By power").click();
  await expect(page).toHaveURL(/group=power/);
  await expect(page.getByRole("columnheader", { name: "Power" })).toBeVisible();
  await expectAccessible(page);
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download CSV" }).click();
  expect((await download).suggestedFilename()).toMatch(/^primzee-sales-power-.*\.csv$/);
  await page.getByRole("tab", { name: "Cash", exact: true }).click();
  await expect(page.getByText("Cash couriers still hold")).toBeVisible();
});
