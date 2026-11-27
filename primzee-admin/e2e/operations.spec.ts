import { expect, test, type Locator, type Page } from "@playwright/test";

import { expectAccessible } from "./a11y.ts";
import { API } from "./shop.ts";

const ADMIN = { "X-Client": "primzee-admin/0.1.0", Origin: "http://localhost:5173" };
test.use({ storageState: "e2e/.auth/admin.json" });

/** Type into a searchable antd select, or open a plain one, then take the option showing `text`. */
async function pick(page: Page, field: Locator, text: string) {
  if (await field.isEditable()) await field.fill(text);
  else await field.click();
  await page.locator(".ant-select-item-option", { hasText: text }).first().click();
}

test("orders: group by payment, filter to a group, save that view and open it again", async ({ page }) => {
  const name = `E2E view ${Date.now().toString().slice(-6)}`;
  await page.goto("/orders?status=all");
  await pick(page, page.getByLabel("Group by"), "By Payment");
  const groups = page.locator(".ant-card").filter({ hasText: "Orders by payment" });
  await expect(groups).toBeVisible();
  await expectAccessible(page);
  await groups.getByRole("button").first().click(); // the biggest payment group, whichever it is
  await expect(page).toHaveURL(/payment=\w+/);
  await expect(page).not.toHaveURL(/group=/);
  const payment = new URL(page.url()).searchParams.get("payment") ?? "";

  await page.getByRole("button", { name: "Save view" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Name").fill(name);
  await expectAccessible(page, ".ant-modal");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("View saved. Pick it from Saved views.")).toBeVisible();

  await page.goto("/orders");
  await pick(page, page.getByLabel("Saved views"), name);
  await expect(page).toHaveURL(/status=all/);
  await expect(page).toHaveURL(new RegExp(`payment=${payment}`));

  // Tidy: delete it from the save dialog's list
  await page.getByRole("button", { name: "Save view" }).click();
  await page.getByRole("button", { name: `Delete “${name}”` }).click();
  await expect(page.getByRole("button", { name: `Delete “${name}”` })).toHaveCount(0);
});

test("stock count: count a product blind, compare, apply and see it closed", async ({ page }) => {
  await page.goto("/inventory?tab=counts");
  await expect(page.getByRole("button", { name: "Start a count" })).toBeVisible();
  const stock = await (await page.request.get(`${API}/admin/inventory?page_size=50`, { headers: ADMIN })).json();
  const product = stock.results.find((r: { on_hand: number }) => r.on_hand > 0).product_name;
  await page.getByRole("button", { name: "Start a count" }).click();
  await pick(page, page.getByRole("dialog").getByLabel("Products to count"), product);
  await page.getByRole("dialog").getByLabel("Note (optional)").fill("E2E count");
  await page.getByRole("dialog").getByRole("button", { name: "Start" }).click();
  await expect(page.getByRole("heading", { level: 1, name: /^COUNT-\d{5}$/ })).toBeVisible();
  await expect(page.getByRole("columnheader", { name: "System" })).toHaveCount(0); // blind by default
  await expectAccessible(page);

  await page.getByText("Show the system's numbers").click();
  const first = page.locator("tbody tr.ant-table-row").first();
  const system = (await first.locator("td.num").first().innerText()).trim();
  await first.getByRole("spinbutton").fill(system); // the shelf matches the system
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Saved.")).toBeVisible();
  await expect(first.getByText("Matches")).toBeVisible();
  await page.getByRole("button", { name: "Apply count" }).click();
  await expect(page.getByRole("dialog")).toContainText("Everything counted matches: nothing changes.");
  await page.getByRole("dialog").getByRole("button", { name: "Apply" }).click();
  await expect(page.getByText("Count applied. Stock now matches what you counted.")).toBeVisible();
  await expect(page.getByText("Applied", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Apply count" })).toHaveCount(0);
});

test("dashboard: Act on these shows each alert with the screen that fixes it", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1, name: "Dashboard" })).toBeVisible();
  const alerts = await (await page.request.get(`${API}/admin/alerts`, { headers: ADMIN })).json();
  const card = page.locator(".ant-card").filter({ hasText: "Act on these" });
  if (!alerts.length) {
    await expect(card).toHaveCount(0); // nothing to act on: no empty card
    return;
  }
  await expect(card.getByText(alerts[0].title)).toBeVisible();
  await expect(card.getByRole("link", { name: alerts[0].action }).first()).toHaveAttribute("href", alerts[0].href);
  await expectAccessible(page);
});

test("notes: a follow-up on an order shows on Follow-ups until it's ticked off", async ({ page }) => {
  const what = `E2E call the customer ${Date.now().toString().slice(-6)}`;
  await page.goto("/orders?status=all");
  await page.locator("tbody tr.ant-table-row").first().getByRole("link").first().click();
  await expect(page.getByRole("heading", { level: 2, name: "Notes and follow-ups" })).toBeVisible();
  const card = page.locator(".ant-card").filter({ has: page.getByRole("heading", { name: "Notes and follow-ups" }) });
  await card.getByLabel("Add a note (only staff see notes)").fill(what);
  await card
    .getByLabel("Follow up by (optional)")
    .fill(new Date().toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }));
  await card.getByLabel("Follow up by (optional)").press("Enter");
  await card.getByRole("button", { name: "Add follow-up" }).click();
  await expect(page.getByText("Follow-up added.")).toBeVisible();
  await expect(card.getByText(what)).toBeVisible();
  await expect(card.locator("li").filter({ hasText: what }).getByText("Due today")).toBeVisible();
  await expectAccessible(page);

  await page.goto("/follow-ups"); // To do (not "Due now": near midnight the browser's day can be ahead of Doha's)
  const row = page.getByRole("row").filter({ hasText: what });
  await expect(row).toBeVisible();
  await expectAccessible(page);
  await row.getByRole("checkbox").click();
  await expect(row).toHaveCount(0); // done: off the list
  await page.goto("/follow-ups?state=done");
  await page.getByRole("row").filter({ hasText: what }).getByRole("link").click();

  // Tidy: delete it from the order
  const back = page.locator(".ant-card").filter({ has: page.getByRole("heading", { name: "Notes and follow-ups" }) });
  await back.locator("li").filter({ hasText: what }).getByRole("button", { name: "Delete this note" }).click();
  await expect(back.getByText(what)).toHaveCount(0);
});
