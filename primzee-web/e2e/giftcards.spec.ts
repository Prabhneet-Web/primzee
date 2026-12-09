import { expect, test } from "@playwright/test";

import { expectAccessible } from "./a11y";
import { SHOP, shopper, signIn } from "./shopper";

/**
 * Gift cards: only a signed-in shopper buys one, and its code is always theirs to pass on (on the thank-you page and
 * in Account › Gift cards), with or without the recipient's email. The shop is opened on the API's host.
 */
test.use({ reducedMotion: "reduce" });

test("gift cards: signed out asks to sign in; bought without their email, the code is the buyer's to send", async ({
  page,
}) => {
  await page.goto(`${SHOP}/en/gift-cards`);
  await expect(page.getByRole("heading", { name: "Sign in to buy a gift card" })).toBeVisible();
  await expect(page.getByRole("button", { name: /^Pay QAR/ })).toHaveCount(0);

  await signIn(page, shopper());
  await page.goto(`${SHOP}/en/gift-cards`);
  await page.getByLabel("Their name").fill("Huda");
  await page.getByLabel("Your name").fill("Sara");
  await page.getByRole("button", { name: /^Pay QAR/ }).click();
  await expect(page.getByRole("heading", { name: "Test payment" })).toBeVisible();
  await page.getByRole("button", { name: "Pay" }).click();

  await expect(page).toHaveURL(/\/en\/gift-cards\/thanks/);
  const code = page.locator(".giftcode b");
  await expect(code).toHaveText(/^PRZG(-[A-Z0-9]{4}){3}$/, { timeout: 15_000 });
  const value = await code.innerText();
  await expect(page.getByText(/is ready\. Send them the code\./)).toBeVisible();
  await expect(page.getByRole("link", { name: "Send on WhatsApp" })).toHaveAttribute(
    "href",
    new RegExp(`^https://wa\\.me/\\?text=.*${value}`),
  );
  await expectAccessible(page);

  await page.goto(`${SHOP}/en/account?tab=gift-cards`);
  await expect(page.getByRole("tab", { name: "Gift cards" })).toHaveAttribute("aria-selected", "true");
  await expect(page.locator(".orow--gift")).toContainText("For Huda");
  await expect(page.locator(".orow--gift .giftcode b")).toHaveText(value);
  await expectAccessible(page);
});
