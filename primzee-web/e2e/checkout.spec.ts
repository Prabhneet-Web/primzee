import { expect, test, type Locator, type Page } from "@playwright/test";

import { expectAccessible } from "./a11y";
import { live } from "./live";

test.use({ reducedMotion: "reduce" });

const PRODUCT = "/en/p/puralenses-diamond-silver-mist";

// A power in stock other than `not` (each checkout run buys a box, so a fixed power sells out in the dev data).
const inStock = (select: Locator, not: string) =>
  select
    .locator("option:not([disabled])")
    .evaluateAll((os, skip) => os.map((o) => (o as HTMLOptionElement).value).find((v) => v && v !== skip), not);

async function addToBag(page: Page, powered = false) {
  await page.goto(PRODUCT);
  const power = page.locator("#power:visible");
  await live(power);
  await power.selectOption(powered ? ((await inStock(power, "0")) ?? "") : "0");
  await page.getByRole("button", { name: /^Add to bag/ }).click();
  await expect(page.getByRole("dialog", { name: /Your bag/ })).toBeVisible();
}

test("bag: change power in place; accessible", async ({ page }) => {
  await addToBag(page);
  await page.goto("/en/bag");
  const line = page.locator(".line:visible").first();
  const power = line.getByRole("combobox", { name: "Power" });
  await expect(power).toHaveValue(/.+/);
  await live(power);
  const before = await power.inputValue();
  await power.selectOption((await inStock(power, before)) ?? "");
  await expect(power).not.toHaveValue(before);
  await expect(page.locator(".line:visible")).toHaveCount(1);
  await expectAccessible(page);
});

test("checkout: inline validation, then guest card payment through the test gateway", async ({ page }) => {
  await addToBag(page, true);
  await page.goto("/en/checkout");
  // A focused checkout: no shop menu, just the logo and "Secure checkout"; codes fold away until wanted.
  await expect(page.locator("header .header__secure")).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Primary" })).toBeHidden();
  await expect(page.getByLabel("Promotional code")).toBeHidden();
  await page.getByText("Have a promo or gift card code?").click();
  await expect(page.getByLabel("Promotional code")).toBeVisible();

  // Submitting empty: errors next to fields, a summary, focus on the first invalid field.
  await page.getByRole("button", { name: "Continue to payment" }).click();
  await expect(page.getByText("Check the highlighted fields.")).toBeVisible();
  await expect(page.getByLabel("Mobile number")).toBeFocused();
  await expect(page.getByText("Accept the terms to place your order.")).toBeVisible();
  await expectAccessible(page);

  await page.getByLabel("Mobile number").fill("5555 1234");
  await page.getByLabel("Recipient name").fill("Test Shopper");
  await page.getByLabel("Zone").fill("66");
  await page.getByRole("checkbox", { name: /I accept the terms/ }).check();
  await page.getByRole("checkbox", { name: /powers I chose/ }).check(); // a powered lens
  await page.getByRole("button", { name: "Continue to payment" }).click();

  await expect(page.getByRole("heading", { name: "Test payment" })).toBeVisible();
  await page.getByRole("button", { name: "Pay" }).click();

  await expect(page).toHaveURL(/\/en\/order\/PRZ-/);
  await expect(page.getByText("We've received your order.")).toBeVisible({ timeout: 15_000 });
  await expect(page.locator("#bag-btn .count")).toHaveCount(0); // the bag empties after placing the order
});

test("with a promo code, lines show their price before it, so they add up to the subtotal", async ({ page }) => {
  await addToBag(page);
  await page.goto("/en/checkout");
  await page.getByText("Have a promo or gift card code?").click();
  await page.getByLabel("Promotional code").fill("PRIMZEE10");
  await page.getByRole("button", { name: "Apply" }).first().click();
  const summary = page.locator(".summary:visible").first();
  await expect(summary.locator(".sumrow", { hasText: "Discount" })).toBeVisible();
  const subtotal = await summary.locator(".sumrow", { hasText: "Subtotal" }).locator("span").last().innerText();
  await expect(summary.locator(".mini .price").first()).toHaveText(subtotal); // the discount is taken once, below
});

test("checkout with an empty bag points back to the shop", async ({ page }) => {
  await page.goto("/en/checkout");
  await expect(page.getByRole("link", { name: /Explore the collection/ })).toBeVisible();
});

test("help, contact and wishlist pages: content, empty states, accessible", async ({ page }) => {
  await page.goto("/en/help");
  await expect(page.getByRole("heading", { level: 1, name: "Help and FAQ" })).toBeVisible();
  await page.getByText("How do I choose my power?").click();
  await expect(page.getByText(/Use the SPH value/)).toBeVisible();
  await expectAccessible(page);

  await page.goto("/en/privacy#cookies");
  await expect(
    page.getByRole("region", { name: "Cookies" }).getByRole("checkbox", { name: "Analytics" }),
  ).toBeVisible();

  await page.goto("/en/contact");
  await page.getByRole("button", { name: "Send message" }).click();
  await expect(page.getByLabel("Your name")).toBeFocused();
  await expectAccessible(page);

  await page.goto("/en/wishlist");
  await expect(page.getByText("Nothing saved yet")).toBeVisible();
});

test("signed-out visitors never call /me or token refresh (no 401s, no refresh throttling)", async ({ page }) => {
  const calls: string[] = [];
  page.on("request", (r) => /\/store\/me$|\/auth\/token\/refresh/.test(r.url()) && calls.push(r.url()));
  await page.goto("/en/shop", { waitUntil: "networkidle" });
  await page.goto("/en/account", { waitUntil: "networkidle" });
  await expect(page.getByRole("heading", { name: "Sign in", exact: true })).toBeVisible();
  expect(calls).toEqual([]);
});
