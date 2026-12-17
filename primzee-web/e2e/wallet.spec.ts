import { expect, test, type APIRequestContext } from "@playwright/test";

import { expectAccessible } from "./a11y";
import { live } from "./live";
import { API, SHOP, shopper, signIn } from "./shopper";

/**
 * The wallet where a signed-in shopper looks: by the account icon, in the bag, first in Payment (used by itself) and
 * at the top of the account. The shop is opened on the API's host: its sign-in cookies are SameSite=Lax.
 */
test.use({ reducedMotion: "reduce" });
test.describe.configure({ mode: "default" }); // one at a time: two of them change the shop's wallet settings

const PRODUCT = "/p/puralenses-diamond-silver-mist";

/** Staff change a setting on the test stack for one test; the returned call puts the default back. */
async function setting(request: APIRequestContext, origin: string, key: string, value: unknown) {
  const admin = { "X-Client": "primzee-admin/0.1.0", Origin: origin };
  const signedIn = await request.post(`${API}/api/v1/auth/staff/login`, {
    headers: admin,
    data: { email: "admin@example.com", password: "primzee-dev-admin" },
  });
  expect(signedIn.ok()).toBe(true);
  const url = `${API}/api/v1/admin/settings/${key}`;
  expect((await request.put(url, { headers: admin, data: { value } })).ok()).toBe(true);
  return () => request.delete(url, { headers: admin });
}

test("wallet: by the account icon, in the bag, used by itself at checkout, and at the top of the account", async ({
  page,
}) => {
  await signIn(page, shopper("50", "20")); // QAR 70, of which 20 expires in 3 days
  await page.goto(`${SHOP}/en${PRODUCT}`);
  await expect(page.getByRole("link", { name: /^Account, wallet QAR\s?70$/ })).toBeVisible();

  await live(page.locator("#power:visible"));
  await page.locator("#power:visible").selectOption("0");
  await page.getByRole("button", { name: /^Add to bag/ }).click();
  const bag = page.getByRole("dialog", { name: /Your bag/ });
  await expect(bag.getByText(/QAR\s?70 in your wallet is used at checkout\./)).toBeVisible();
  await expect(bag.getByText(/QAR\s?20 of it expires on/)).toBeVisible();

  await page.goto(`${SHOP}/en/checkout`);
  const use = page.getByRole("checkbox", { name: /Pay with my wallet/ });
  await expect(use).toBeChecked(); // used by itself
  await expect(page.getByText(/Uses QAR\s?70 of your QAR\s?70 on this order\./)).toBeVisible();
  await expect(page.locator(".summary .sumrow", { hasText: "Wallet" })).toContainText("70");
  await expectAccessible(page);
  await live(use);
  await use.uncheck();
  await expect(page.getByText(/Your QAR\s?70 stays in your wallet\./)).toBeVisible();
  await expect(page.locator(".summary .sumrow", { hasText: "Wallet" })).toHaveCount(0);

  await page.goto(`${SHOP}/en/account`);
  const strip = page.getByRole("group", { name: "Your wallet and points" });
  await expect(strip.getByRole("link", { name: /Wallet\s+QAR\s?70/ })).toBeVisible();
  await expect(strip.getByText(/QAR\s?20 expires/)).toBeVisible();
  await expectAccessible(page);
  await live(strip.getByRole("link", { name: /Wallet/ }));
  await strip.getByRole("link", { name: /Wallet/ }).click();
  await expect(page.getByRole("heading", { level: 2, name: "Wallet", exact: true })).toBeVisible();
});

test.describe("on a phone, in Arabic", () => {
  test.use({ viewport: { width: 390, height: 844 }, locale: "ar" });

  test("the wallet shows in the menu", async ({ page }) => {
    await signIn(page, shopper("35"));
    await page.goto(`${SHOP}/ar`);
    const open = page.locator("button.menu-btn");
    await live(open);
    await open.click();
    await expect(page.getByRole("link", { name: /المحفظة/ }).filter({ visible: true })).toContainText("35");
    await expectAccessible(page);
  });
});

test("a wallet top-up that lands gets its success moment, then back to the wallet", async ({
  page,
  request,
  baseURL,
}) => {
  // Top-ups are switched on here only (the test stack), and back to the default afterwards.
  const reset = await setting(request, baseURL ?? "", "wallet_top_ups_enabled", true);
  try {
    await signIn(page, shopper("50"));
    await page.goto(`${SHOP}/en/account?tab=wallet`);
    await page.getByRole("button", { name: /^Add QAR\s?100 by card$/ }).click();
    await expect(page.getByRole("heading", { name: "Test payment" })).toBeVisible();
    await page.getByRole("button", { name: "Pay" }).click();

    await expect(page.getByRole("heading", { name: "Added to your wallet" })).toBeVisible({ timeout: 15_000 });
    await expect(page.getByRole("img", { name: "Payment successful" })).toBeVisible();
    const ledger = page.locator(".okscreen .ledger");
    await expect(ledger).toContainText(/Added\s*QAR\s?100/);
    await expect(ledger).toContainText(/New balance\s*QAR\s?150/);
    await expectAccessible(page);
    await page.getByRole("button", { name: "Back to wallet" }).click();
    await expect(page.getByRole("heading", { name: /QAR\s?150/ })).toBeVisible();
  } finally {
    await reset();
  }
});

test("a wallet under the staff's minimum shows in the bag and at checkout, but can't pay yet", async ({
  page,
  request,
  baseURL,
}) => {
  const reset = await setting(request, baseURL ?? "", "wallet_min_use", 100);
  try {
    await signIn(page, shopper("50"));
    await page.goto(`${SHOP}/en${PRODUCT}`);
    await live(page.locator("#power:visible"));
    await page.locator("#power:visible").selectOption("0");
    await page.getByRole("button", { name: /^Add to bag/ }).click();
    const bag = page.getByRole("dialog", { name: /Your bag/ });
    await expect(
      bag.getByText(/QAR\s?50 in your wallet\. It can pay at checkout once it holds QAR\s?100\./),
    ).toBeVisible();

    await page.goto(`${SHOP}/en/checkout`);
    const use = page.getByRole("checkbox", { name: /Pay with my wallet/ });
    await expect(use).toBeDisabled();
    await expect(use).not.toBeChecked();
    await expect(page.getByText(/Your wallet can pay once it holds QAR\s?100\./)).toBeVisible();
    await expect(page.locator(".summary .sumrow", { hasText: "Wallet" })).toHaveCount(0);

    await page.goto(`${SHOP}/en/account?tab=wallet`);
    await expect(page.getByText(/Your wallet can pay at checkout once it holds QAR\s?100\./)).toBeVisible();
  } finally {
    await reset();
  }
});
