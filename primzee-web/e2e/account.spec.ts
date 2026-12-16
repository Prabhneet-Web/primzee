import { expect, test } from "@playwright/test";

import { expectAccessible } from "./a11y";
import { SHOP, shopper, signIn } from "./shopper";

test.use({ reducedMotion: "reduce" });

const SECTIONS = {
  orders: "Orders",
  reorders: "Reorders",
  reminders: "Reminders",
  prescriptions: "Prescriptions",
  addresses: "Addresses",
  wallet: "Wallet",
  rewards: "Rewards",
  "gift-cards": "Gift cards",
  profile: "Profile and preferences",
  privacy: "Privacy",
};

test("account: every section opens from the side list, at an address of its own", async ({ page }) => {
  await signIn(page, shopper("40"));
  await page.goto(`${SHOP}/en/account`);
  const list = page.getByRole("navigation", { name: "Account sections" });
  for (const [id, name] of Object.entries(SECTIONS)) {
    const link = list.getByRole("link", { name, exact: true });
    await link.click();
    await expect(page).toHaveURL(new RegExp(`tab=${id}$`));
    await expect(link).toHaveAttribute("aria-current", "page");
    await expect(page.getByRole("heading", { level: 2, name, exact: true })).toBeFocused();
    await expect(page.locator(".acctmain .sk-wait")).toHaveCount(0);
    await expectAccessible(page);
  }
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 375, height: 812 } });

  test("account: the list, a section in its place, Back to the list; an address saved from the panel", async ({
    page,
  }) => {
    await signIn(page, shopper());
    await page.goto(`${SHOP}/en/account`);
    const list = page.getByRole("navigation", { name: "Account sections" });
    await expect(page.getByRole("heading", { level: 2, name: "Orders", exact: true })).toBeHidden(); // the list alone
    await expectAccessible(page);
    await list.getByRole("link", { name: "Addresses" }).click();
    await expect(page.getByRole("heading", { level: 2, name: "Addresses", exact: true })).toBeFocused();
    await expect(list).toBeHidden();

    await page.getByRole("button", { name: "Add address" }).click();
    const panel = page.getByRole("dialog", { name: "Add address" });
    await panel.getByLabel("Zone").fill("66");
    await panel.getByLabel("Street").fill("840");
    await panel.getByLabel("Building").fill("12");
    await expectAccessible(page);
    await panel.getByRole("button", { name: "Add address" }).click();
    await expect(panel).toBeHidden();
    await expect(page.locator(".acard .plate")).toHaveText("Zone66Street840Building12");

    await page.goBack();
    await expect(list).toBeVisible();
    await expect(page).toHaveURL(/\/en\/account$/);
  });
});
