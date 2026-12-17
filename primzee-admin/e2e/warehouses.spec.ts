import { expect, test } from "@playwright/test";

import { expectAccessible } from "./a11y.ts";
import { API, paidOrder } from "./shop.ts";

test.use({ storageState: "e2e/.auth/admin.json" });
const admin = { headers: { "X-Client": "primzee-admin/0.1.0" } };

test("find where an item is, move it to another shelf, then send a box to another warehouse", async ({ page }) => {
  const warehouses = await (await page.request.get(`${API}/admin/warehouses`, admin)).json();
  const doha = warehouses.find((w: { warehouse_code: string }) => w.warehouse_code === "DOH-01");
  const wakrah = warehouses.find((w: { warehouse_code: string }) => w.warehouse_code === "WAK-01");
  const detail = await (await page.request.get(`${API}/admin/warehouses/${doha.id}`, admin)).json();
  const lot = detail.lots.find((l: { shelf_id: number | null; boxes: number }) => l.shelf_id && l.boxes > 2);
  const from = detail.shelves.find((s: { id: number }) => s.id === lot.shelf_id).code;

  await page.goto(`/inventory/warehouses/${doha.id}`);
  await page.getByLabel("Find in this warehouse").fill(lot.lot_number);
  const row = page.getByRole("row").filter({ hasText: from }).filter({ hasText: lot.lot_number });
  await expect(row.getByText(from)).toBeVisible();
  await expectAccessible(page);

  await row.getByRole("button", { name: "Move" }).click();
  const dialog = page.getByRole("dialog", { name: "Move to another shelf" });
  await dialog.getByLabel("To shelf").fill("C-06-4");
  await dialog.getByLabel("To shelf").press("Enter");
  await dialog.getByLabel("Boxes").fill("1");
  await dialog.getByRole("button", { name: "Move 1 box" }).click();
  await expect(page.getByText("1 box is on C-06-4 now.")).toBeVisible();

  await page.goto(`/inventory/transfers/new?from=${doha.id}&to=${wakrah.id}`);
  await page.getByLabel("Scan the barcode or type the item code").fill(lot.sku_code);
  await page.getByLabel("Scan the barcode or type the item code").press("Enter");
  await page.getByLabel(`Boxes to send of batch ${lot.lot_number}`).first().fill("1");
  await expectAccessible(page);
  await page.getByRole("button", { name: "Send 1 box" }).click();
  await expect(page.getByRole("heading", { level: 1, name: /Transfer TR-/ })).toBeVisible();
  await expect(page.getByText("On the way", { exact: true })).toBeVisible();

  await page.getByLabel(`Shelf for batch ${lot.lot_number}`).fill("A-01-1");
  await page.getByLabel(`Shelf for batch ${lot.lot_number}`).press("Enter");
  await expectAccessible(page);
  await page.getByRole("button", { name: "Confirm what arrived" }).click();
  await expect(page.getByText("Received. The boxes are on the shelves you chose.")).toBeVisible();
  await expect(page.getByRole("cell", { name: "A-01-1" }).last()).toBeVisible();
});

test("boxes with no shelf yet go on one shelf together", async ({ page }) => {
  const warehouses = await (await page.request.get(`${API}/admin/warehouses`, admin)).json();
  const doha = warehouses.find((w: { warehouse_code: string }) => w.warehouse_code === "DOH-01");
  const stock = await (await page.request.get(`${API}/admin/inventory?page_size=2`, admin)).json();
  const lot = `E2EPUT${Date.now().toString().slice(-6)}`;
  const expiry = new Date(Date.now() + 400 * 864e5).toISOString().slice(0, 10);
  const lines = stock.results.map((r: { sku_code: string }) => ({
    code: r.sku_code,
    quantity: 2,
    lot_number: lot,
    expiry_date: expiry,
  }));
  const got = await page.request.post(`${API}/admin/inventory/receipts`, {
    headers: { ...admin.headers, Origin: "http://localhost:5173" },
    data: { warehouse_id: doha.id, lines },
  });
  expect(got.status()).toBe(201); // received with no shelf

  await page.goto(`/inventory/warehouses/${doha.id}?tab=unshelved`);
  await page.getByLabel("Find in this warehouse").fill(lot);
  await page.locator(".ant-table-thead").getByRole("checkbox").check(); // every batch Find still shows
  await expect(page.getByText("2 batches ticked")).toBeVisible();
  await page.getByRole("button", { name: "Put them on one shelf" }).click();
  const dialog = page.getByRole("dialog", { name: "Put 2 batches on one shelf" });
  await dialog.getByLabel("To shelf").fill("B-02-3");
  await page.locator(".ant-select-item-option", { hasText: "B-02-3" }).click(); // once the shelves have loaded
  await expectAccessible(page, ".ant-modal");
  await dialog.getByRole("button", { name: "Move 4 boxes" }).click();
  await expect(page.getByText("2 batches are on B-02-3 now.")).toBeVisible();
  await expect(page.getByRole("row").filter({ hasText: lot })).toHaveCount(0);
});

test("with one warehouse, packing still says where", async ({ page }) => {
  await page.route(`${API}/admin/warehouses`, async (route) => {
    const res = await route.fetch();
    await route.fulfill({ response: res, json: (await res.json()).slice(0, 1) }); // as a shop with one warehouse
  });
  const number = await paidOrder(page.request);
  await page.goto(`/orders/${number}`);
  await page.getByRole("button", { name: "Pack", exact: true }).click();
  const drawer = page.getByRole("dialog", { name: `Pack ${number}` });
  await expect(drawer.getByLabel("Pack in")).toBeVisible();
  await expect(drawer.getByText("Doha main warehouse")).toBeVisible();
});

test("packing asks which warehouse the order is packed in", async ({ page }) => {
  const number = await paidOrder(page.request);
  await page.goto(`/orders/${number}`);
  await page.getByRole("button", { name: "Pack", exact: true }).click();
  const drawer = page.getByRole("dialog", { name: `Pack ${number}` });
  await expect(drawer.getByLabel("Pack in")).toBeVisible();
  await expect(drawer.getByText("Doha main warehouse")).toBeVisible(); // where the boxes are
  await expect(drawer.getByText("1 of 1 boxes")).toBeVisible();
  await expectAccessible(page, ".ant-drawer");
});
