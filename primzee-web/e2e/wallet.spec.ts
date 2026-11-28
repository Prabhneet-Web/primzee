import { expect, test } from "@playwright/test";

import { expectAccessible } from "./a11y";
import { live } from "./live";
import { SHOP, shopper, signIn } from "./shopper";

/**
 * The wallet where a signed-in shopper looks: by the account icon, in the bag, first in Payment (used by itself) and
 * at the top of the account. The shop is opened on the API's host: its sign-in cookies are SameSite=Lax.
 */
test.use({ reducedMotion: "reduce" });

const PRODUCT = "/p/puralenses-diamond-silver-mist";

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
  await expect(strip.getByRole("button", { name: /Wallet\s+QAR\s?70/ })).toBeVisible();
  await expect(strip.getByText(/QAR\s?20 expires/)).toBeVisible();
  await expectAccessible(page);
  await live(strip.getByRole("button", { name: /Wallet/ }));
  await strip.getByRole("button", { name: /Wallet/ }).click();
  await expect(page.getByRole("tab", { name: "Wallet" })).toHaveAttribute("aria-selected", "true");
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
