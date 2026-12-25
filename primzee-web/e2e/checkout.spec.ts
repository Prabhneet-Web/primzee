import { expect, test, type Locator, type Page } from "@playwright/test";

import { expectAccessible } from "./a11y";
import { live } from "./live";
import { shopper, signIn } from "./shopper";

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

// QA 2026-12-01: two quick clicks on + both sent "one more than now", so the second was lost.
test("bag: quick clicks on + add up, and the bag keeps the newest number", async ({ page }) => {
  await addToBag(page);
  await page.goto("/en/bag");
  const line = page.locator(".line:visible").first();
  const more = line.getByRole("button", { name: "Increase" });
  await live(more);
  for (let i = 0; i < 3; i++) await more.click();
  await expect(line.locator("output")).toHaveText("4"); // at once, before the bag answers
  await page.waitForLoadState("networkidle");
  await page.reload();
  await expect(page.locator(".line:visible").first().locator("output")).toHaveText("4");
});

test("checkout: a guest who steps back to the bag finds what they typed still there", async ({ page }) => {
  await addToBag(page);
  await page.goto("/en/checkout");
  const mobile = page.locator("#phone_number"); // the sign-in panel has a mobile field of its own
  await mobile.fill("5555 1234");
  await page.getByLabel("Recipient name").fill("Sara Guest");
  await page.goto("/en/bag");
  await page.goto("/en/checkout");
  await expect(mobile).toHaveValue("5555 1234");
  await expect(page.getByLabel("Recipient name")).toHaveValue("Sara Guest");
});

// Owner, 2026-12-16: Next keeps the page just left hidden in the DOM, so Home still had the checkout's header.
test("checkout: the logo leads home, and the shop's menu is back", async ({ page }) => {
  await addToBag(page);
  await page
    .getByRole("dialog", { name: /Your bag/ })
    .getByRole("link", { name: "Secure checkout" })
    .click();
  await expect(page.locator(".header__secure")).toBeVisible();
  await page.locator(".header__logo").click();
  await expect(page).toHaveURL(/\/en$/);
  await expect(page.getByRole("navigation", { name: "Primary" })).toBeVisible();
  await expect(page.locator(".header__secure")).toBeHidden();
  await page.goBack(); // and checkout is focused again
  await expect(page.locator(".header__secure")).toBeVisible();
});

test("checkout: Use my location pins the spot and fills the city and street from the map", async ({
  page,
  context,
}) => {
  await context.grantPermissions(["geolocation"]);
  await context.setGeolocation({ latitude: 25.2949, longitude: 51.531 });
  let asked = "";
  // The map lookup is the API's (OpenStreetMap behind it): answered here, so the test sends nothing outside.
  await page.route("**/api/v1/store/address-from-location?*", (route) => {
    asked = route.request().url();
    return route.fulfill({ json: { city: "Doha", address_line: "Al Corniche Street, Al Jasra" } });
  });
  await addToBag(page);
  await page.goto("/en/checkout");
  await page.getByRole("button", { name: "Use my location" }).click();
  await expect(page.getByLabel("City")).toHaveValue("Doha");
  await expect(page.getByLabel("Landmark or directions (optional)")).toHaveValue("Al Corniche Street, Al Jasra");
  await expect(page.getByText(/Filled from your location\. Check it, then add the zone/)).toBeVisible();
  expect(asked).toContain("latitude=25.2949");
});

// Round 4 (R4-W-01): the code panel inside checkout was a form within the order form, so "Send code" reloaded the
// page and no guest could order. The panel takes the mobile from Contact; the code is the API's dev code.
test("checkout: a guest confirms her mobile with a WhatsApp code and places a cash order", async ({ page }) => {
  await addToBag(page);
  await page.goto("/en/checkout");
  const phone = `5${String(Date.now()).slice(-7)}`;
  await page.locator("#phone_number").fill(phone);
  await page.getByLabel("Recipient name").fill("Sara Guest");
  await page.getByLabel("Zone").fill("66");
  await page.getByRole("radio", { name: /Cash on delivery/ }).check();
  const panel = page.locator(".panel", { hasText: /code/ });
  await expect(panel.getByLabel("Mobile number")).toHaveValue(phone); // typed once, in Contact
  await panel.getByRole("button", { name: "Send code" }).click();
  await panel.getByLabel(/code/i).fill("123456");
  await panel.getByRole("button", { name: /Verify/ }).click();
  await expect(page).toHaveURL(/\/en\/checkout$/); // no reload: still the same page
  await expect(page.locator(".panel", { hasText: /code/ })).toHaveCount(0);
  await page.getByRole("checkbox", { name: /I accept the terms/ }).check();
  await page.getByRole("button", { name: /^Place order/ }).click();
  await expect(page).toHaveURL(/\/en\/order\/PRZ-/);

  // Her next order, without reloading: checkout was kept as she left it, "Placing…" for good (2026-12-25).
  await page.getByRole("button", { name: "Buy again" }).click();
  await page
    .getByRole("dialog", { name: /Your bag/ })
    .getByRole("link", { name: "Secure checkout" })
    .click();
  await expect(page.getByRole("button", { name: /^(Place order|Continue to payment)/ })).toBeEnabled();
});

test("signing out leaves nothing she typed at checkout for the next person", async ({ page }) => {
  await signIn(page, shopper());
  await addToBag(page);
  await page.goto("/en/checkout");
  await page.getByLabel("Recipient name").fill("Sara First");
  await page.getByLabel("Zone").fill("66");
  await page.goto("/en/account");
  await page.getByRole("button", { name: "Sign out", exact: true }).click();
  await expect(page.getByRole("button", { name: "Send code" })).toBeVisible();
  await addToBag(page);
  await page.goto("/en/checkout");
  await expect(page.getByLabel("Recipient name")).toHaveValue("");
  await expect(page.getByLabel("Zone")).toHaveValue("");
});

// QA 2026-12-01: closing the card page left the order "waiting for payment" with no way to pay until it expired.
test("order: a card order still unpaid after the wait offers Pay now, which opens the payment page again", async ({
  page,
}) => {
  const s = shopper();
  await signIn(page, s);
  await addToBag(page);
  await page.goto("/en/checkout");
  await page.getByLabel("Mobile number").fill(s.phone);
  await page.getByLabel("Recipient name").fill("Test Shopper");
  await page.getByLabel("Zone").fill("66");
  await page.getByRole("checkbox", { name: /I accept the terms/ }).check();
  const placed = page.waitForResponse(
    (r) => r.url().endsWith("/api/v1/store/orders") && r.request().method() === "POST",
  );
  await page.getByRole("button", { name: "Continue to payment" }).click();
  const { order_number } = (await (await placed).json()) as { order_number: string };
  await expect(page.getByRole("heading", { name: "Test payment" })).toBeVisible();

  // Back at checkout the bag is empty, and it leads to the order that waits: opened to pay, Pay now is there at once.
  await page.goto("/en/checkout");
  await page.getByRole("link", { name: `Pay for order ${order_number}` }).click();
  await expect(page.getByRole("button", { name: "Pay now" })).toBeVisible();

  // At its plain address (back from the payment page) it waits about 30 seconds (faster here), then offers to pay.
  await page.clock.install();
  await page.goto(`/en/order/${order_number}`);
  await expect(page.getByText("Waiting for payment confirmation…")).toBeVisible();
  await expect(page.getByRole("button", { name: "Pay now" })).toHaveCount(0);
  await expect(async () => {
    await page.clock.runFor(2_000);
    await expect(page.getByText("We haven't received your payment yet.")).toBeVisible({ timeout: 250 });
  }).toPass();
  await page.getByRole("button", { name: "Pay now" }).click();
  await expect(page.getByRole("heading", { name: "Test payment" })).toBeVisible();
});

// Signed in with a WhatsApp-verified number: every order's mobile is confirmed first (Admin › Settings, on by default).
test("checkout: inline validation, then card payment through the test gateway", async ({ page }) => {
  const s = shopper();
  await signIn(page, s);
  await addToBag(page, true);
  await page.goto("/en/checkout");
  await page.getByLabel("Recipient name").fill(""); // filled from the account: emptied to see the errors
  // A focused checkout: no shop menu, just the logo and "Secure checkout"; codes fold away until wanted.
  await expect(page.locator("header .header__secure")).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Primary" })).toBeHidden();
  await expect(page.getByLabel("Promotional code")).toBeHidden();
  await page.getByText("Have a promo or gift card code?").click();
  await expect(page.getByLabel("Promotional code")).toBeVisible();

  // Submitting empty: errors next to fields, a summary, focus on the first invalid field.
  await page.getByRole("button", { name: "Continue to payment" }).click();
  await expect(page.getByText("Check the highlighted fields.")).toBeVisible();
  await expect(page.getByLabel("Recipient name")).toBeFocused();
  await expect(page.getByText("Accept the terms to place your order.")).toBeVisible();
  await expectAccessible(page);

  await page.getByLabel("Mobile number").fill(s.phone);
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

// Round 3 (R3-W-02, R3-W-04): the bag changed in another tab after the total was shown. The order is refused with
// the reason beside the button that was pressed (it used to show far above the screen), and nothing is charged.
test("checkout: a bag changed in another tab is refused beside the button, and nothing is ordered", async ({
  page,
}) => {
  const s = shopper();
  await signIn(page, s);
  await addToBag(page);
  await page.goto("/en/checkout");
  await page.getByLabel("Mobile number").fill(s.phone);
  await page.getByLabel("Recipient name").fill("Test Shopper");
  await page.getByLabel("Zone").fill("66");
  await page.getByRole("checkbox", { name: /I accept the terms/ }).check();

  const other = await page.context().newPage(); // the same shopper, another tab
  await other.goto("/en/bag");
  const more = other.locator(".line:visible").first().getByRole("button", { name: "Increase" });
  await live(more);
  await more.click();
  await other.waitForLoadState("networkidle");

  const refused = page.waitForResponse((r) => r.url().endsWith("/api/v1/store/orders") && r.status() === 409);
  await page.getByRole("button", { name: "Continue to payment" }).click();
  await refused;
  const notice = page.getByText("Your bag or its prices changed. Check the new total, then place your order.");
  await expect(notice).toBeInViewport();
  await expect(page).toHaveURL(/\/en\/checkout/);
});
