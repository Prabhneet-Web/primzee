import { expect, test } from "@playwright/test";

import { expectAccessible } from "./a11y.ts";

const API = "http://localhost:8000/api/v1";
test.use({ storageState: "e2e/.auth/admin.json" });

test("settings: switch a payment method off for checkout, then back to the default", async ({ page }) => {
  await page.goto("/settings?section=payments");
  await expect(page.getByRole("heading", { name: "Payments" })).toBeVisible();
  await expectAccessible(page);
  await page.getByRole("checkbox", { name: "Apple Pay" }).uncheck();
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByText("Saved. It's live now.")).toBeVisible(); // one Save for the whole section
  const config = async () => (await (await page.request.get(`${API}/store/app-config`)).json()).payment_methods;
  expect(await config()).toEqual(["card", "google_pay", "cash_on_delivery"]);

  await page.locator("#setting-payment_methods").getByRole("button", { name: "Use default" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Use default" }).click(); // asks first
  await expect(page.getByText("Payment methods at checkout: back to the default.")).toBeVisible();
  expect(await config()).toContain("apple_pay");

  await page.getByRole("tab", { name: "Delivery" }).click();
  await page.getByLabel("Same-day delivery cutoff").fill("25:00");
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByText("Use the 24-hour clock, e.g. 11:00.")).toBeVisible(); // the API's own message, under the field
});

test("delivery options: change a price and see it in the list", async ({ page }) => {
  await page.goto("/settings/delivery");
  await page.getByRole("button", { name: "Express delivery" }).click();
  const drawer = page.getByRole("dialog", { name: "Express delivery" });
  await drawer.getByLabel("Price").fill("27");
  await drawer.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Express delivery saved. Checkout uses it now.")).toBeVisible();
  await expect(page.getByRole("row", { name: /Express delivery/ })).toContainText("QAR 27.00");
  // back to the seeded price
  await page.getByRole("button", { name: "Express delivery" }).click();
  await page.getByRole("dialog", { name: "Express delivery" }).getByLabel("Price").fill("25");
  await page.getByRole("dialog", { name: "Express delivery" }).getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("row", { name: /Express delivery/ })).toContainText("QAR 25.00");
});

test("banners: add an announcement, see it live on the shop API, delete it", async ({ page }) => {
  const text = `E2E announcement ${Date.now()}`;
  await page.goto("/marketing/banners");
  await page.getByRole("button", { name: "New banner" }).click();
  const drawer = page.getByRole("dialog", { name: "New banner" });
  await drawer.getByRole("radiogroup").getByText("Announcement strip (top of every page)").click();
  await drawer.getByLabel("Text (English)").fill(text);
  await drawer.getByLabel("Link").fill("javascript:alert(1)");
  await drawer.getByRole("button", { name: "Save" }).click();
  await expect(drawer.getByText("Use a shop path like /shop/green, or an https:// address.")).toBeVisible();
  await drawer.getByLabel("Link").fill("/shop/green");
  await drawer.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Banner saved. The website shows it now.")).toBeVisible();
  const strip = async () =>
    (await (await page.request.get(`${API}/store/banners?placement=home_strip`)).json()).map(
      (b: { banner_title: string }) => b.banner_title,
    );
  expect(await strip()).toContain(text);

  await page.getByRole("row", { name: new RegExp(text) }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Delete" }).click();
  await page.getByRole("dialog", { name: "Delete this banner?" }).getByRole("button", { name: "Delete" }).click();
  await expect(page.getByText("Banner deleted.")).toBeVisible();
  expect(await strip()).not.toContain(text);
});

test("promotions: create a discount, add a code, then remove both", async ({ page }) => {
  const code = `E2E${Date.now().toString().slice(-6)}`;
  await page.goto("/marketing/promotions");
  await page.getByRole("button", { name: "New promotion" }).click();
  await page.getByLabel("Name (staff only)").fill(`E2E ${code}`);
  await page.getByLabel("Percent off").fill("15");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Promotion created. Now add a code customers can type.")).toBeVisible();
  await expectAccessible(page);

  await page.getByRole("button", { name: "Add code" }).click();
  await page.getByRole("dialog", { name: "Add a code" }).getByLabel("Code").fill(code.toLowerCase());
  await page.getByRole("button", { name: "Save code" }).click();
  await expect(page.getByText(`${code} saved. Customers can use it at checkout.`)).toBeVisible();
  await expect(page.getByRole("row", { name: new RegExp(code) })).toContainText("1 per customer");

  await page.getByRole("button", { name: `Delete ${code}` }).click();
  await expect(page.getByRole("row", { name: new RegExp(code) })).toHaveCount(0);
  await page.getByRole("button", { name: "Delete", exact: true }).click();
  await page
    .getByRole("dialog", { name: "Delete this promotion and its codes?" })
    .getByRole("button", { name: "Delete" })
    .click();
  await expect(page).toHaveURL(/\/marketing\/promotions$/);
});
