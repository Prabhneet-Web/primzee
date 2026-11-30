import { expect, test, type Page, type Route } from "@playwright/test";

import { expectAccessible } from "./a11y.ts";
import { paidOrder } from "./shop.ts";

const PASSWORD = "primzee-dev-admin"; // seed_demo's local staff accounts

/** Signed in by auth.setup.ts (one sign-in per role per run): open the dashboard. */
async function openDashboard(page: Page) {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1, name: "Dashboard" })).toBeVisible();
}

/** React and antd warn in the console about deprecated props and broken markup: there should be none. */
function watchConsole(page: Page): string[] {
  const problems: string[] = [];
  page.on("console", (m) => {
    if ((m.type() === "warning" || m.type() === "error") && !m.text().includes("401 (Unauthorized)"))
      problems.push(m.text());
  });
  return problems;
}

test.describe("as a super admin", () => {
  test.use({ storageState: "e2e/.auth/admin.json" });

  test("order manager flow: find a paid order, pack by lot, ship, deliver", async ({ page, request }) => {
    const number = await paidOrder(request);
    const problems = watchConsole(page);
    await openDashboard(page);
    await expect(page.getByRole("heading", { name: "Sales over time" })).toBeVisible(); // super admin sees money
    await expectAccessible(page);

    await page
      .getByRole("link", { name: /Orders to pack/ })
      .first()
      .click();
    await expect(page).toHaveURL(/\/orders\?status=processing/);
    await page.getByLabel("Search orders", { exact: true }).fill(number);
    await page.getByLabel("Search orders", { exact: true }).press("Enter");
    await expect(page).toHaveURL(new RegExp(`q=${number}`));
    await page.getByRole("link", { name: number }).click();
    await expect(page.getByRole("heading", { level: 1, name: number })).toBeVisible();
    await expectAccessible(page);

    await page.getByRole("button", { name: "Pack", exact: true }).click();
    const drawer = page.getByRole("dialog", { name: `Pack ${number}` });
    await expect(drawer.getByText("1 of 1 boxes")).toBeVisible(); // first-expiring lot pre-picked
    await drawer.getByRole("button", { name: "Confirm packed" }).click();
    await expect(page.getByText(`${number} packed.`)).toBeVisible();
    await expect(page.getByText("Packed, not collected")).toBeVisible();

    await page.getByRole("button", { name: "Ship" }).click();
    await page.getByRole("button", { name: "Mark shipped" }).click();
    await expect(page.getByText("Enter the waybill number from the courier label.")).toBeVisible();
    await page.getByLabel("Tracking number").fill(`AWB-${number}`);
    await page.getByRole("button", { name: "Mark shipped" }).click();
    await expect(page.getByText(`${number} shipped.`)).toBeVisible();

    await page.getByRole("button", { name: "Mark delivered" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Mark delivered" }).click();
    await expect(page.getByText(`${number} delivered.`)).toBeVisible();
    await expect(page.locator(".ant-tag", { hasText: "Delivered" }).first()).toBeVisible();
    expect(problems).toEqual([]);
  });
});

test.describe("as a super admin, in bulk", () => {
  test.use({ storageState: "e2e/.auth/admin.json" });

  test("tick two orders to pack, check their batches, mark them packed, print their slips", async ({
    page,
    request,
  }) => {
    const numbers = [await paidOrder(request), await paidOrder(request)];
    const problems = watchConsole(page);
    await page.goto(`/orders?status=processing&q=55559876`); // the test shopper
    for (const n of numbers) await page.getByRole("checkbox", { name: `Select ${n}` }).check();
    const bar = page.getByRole("region", { name: "Selected orders" });
    await expect(bar.getByText("2 selected")).toBeVisible();

    const popup = page.waitForEvent("popup");
    await bar.getByRole("button", { name: "Print packing slips" }).click();
    const slips = await popup;
    await expect(slips.getByRole("region", { name: `Packing slip ${numbers[0]}` })).toBeVisible();
    await expect(slips.getByRole("region", { name: `Packing slip ${numbers[1]}` })).toBeVisible();
    await slips.close();

    await bar.getByRole("button", { name: "Mark packed" }).click();
    const dialog = page.getByRole("dialog", { name: "Mark 2 orders as packed" });
    await expect(dialog.getByText(/^Batch /).first()).toBeVisible(); // first-expiring batches shown before saving
    await expectAccessible(page);
    await dialog.getByRole("button", { name: "Confirm 2 orders" }).click();
    await expect(dialog.getByText("2 of 2 done.")).toBeVisible();
    await dialog.getByRole("button", { name: "Done" }).click();
    await page.goto(`/orders/${numbers[1]}`);
    await expect(page.getByText("Packed, not collected")).toBeVisible();
    expect(problems).toEqual([]);
  });
});

test.describe("as a super admin, searching", () => {
  test.use({ storageState: "e2e/.auth/admin.json" });

  test("one search box finds settings, orders and screens, and opens the right place", async ({ page, request }) => {
    const number = await paidOrder(request);
    const problems = watchConsole(page);
    await page.goto("/");
    const box = page.getByRole("combobox", { name: "Search everything" });
    await expect(page.getByRole("heading", { level: 1, name: "Dashboard" })).toBeVisible(); // listening for "/" by now
    await page.keyboard.press("/"); // jumps to the search box
    await expect(box).toBeFocused();

    await box.fill("cash on delivery");
    const hit = (text: RegExp | string) => page.locator(".ant-select-item-option", { hasText: text }); // the visible list
    await hit("Cash on delivery: order limit").click();
    await expect(page).toHaveURL(/section=payments&focus=cod_max_order_amount/);
    await expect(page.locator(".setting-focus")).toContainText("Cash on delivery: order limit");

    await box.fill(number);
    await hit(new RegExp(`^${number}`)).click(); // the order itself, not "All orders…"
    await expect(page.getByRole("heading", { level: 1, name: number })).toBeVisible();

    await box.fill("pickup");
    await expect(hit("Pickup points")).toBeVisible();
    await expectAccessible(page);
    expect(problems).toEqual([]);
  });
});

test.describe("as a super admin, when the server is down", () => {
  test.use({ storageState: "e2e/.auth/admin.json" });

  test("the admin says it can't reach PRIMZEE, and Try again recovers once it's back", async ({ page }) => {
    const down = (route: Route) => route.abort("connectionrefused");
    await page.route("**/api/v1/**", down);
    await page.goto("/");
    const state = page.getByRole("alert");
    await expect(state.getByRole("heading", { level: 1, name: "Can't reach PRIMZEE" })).toBeVisible();
    await expect(state).toContainText("tell whoever looks after the website");
    await expectAccessible(page);
    await page.unroute("**/api/v1/**", down);
    await state.getByRole("button", { name: "Try again" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Dashboard" })).toBeVisible();
  });
});

test.describe("as customer support", () => {
  test.use({ storageState: "e2e/.auth/support.json" });

  test("customer support can look up orders but not change them or see revenue", async ({ page, request }) => {
    const number = await paidOrder(request);
    await openDashboard(page);
    await page.getByText("Overview", { exact: true }).click(); // support starts on "Jobs to do"
    await expect(page.getByRole("heading", { name: "Orders over time" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Sales over time" })).toHaveCount(0);
    await expect(page.getByText("Average order", { exact: true })).toHaveCount(0);
    await page.goto(`/orders/${number}`);
    await expect(page.getByRole("heading", { level: 1, name: number })).toBeVisible();
    await expect(page.getByRole("button", { name: "Pack", exact: true })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Cancel order" })).toHaveCount(0);
  });
});

test("signed-out visits go to sign in and come back; wrong passwords are explained", async ({ page }) => {
  await page.goto("/orders?status=shipped");
  await expect(page).toHaveURL(/\/login\?next=%2Forders%3Fstatus%3Dshipped/);
  await page.getByLabel("Email").fill("admin@example.com");
  await page.getByLabel("Password").fill("wrong-password");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Email or password is incorrect." })).toBeVisible();
  await expectAccessible(page);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/orders\?status=shipped$/);
});
