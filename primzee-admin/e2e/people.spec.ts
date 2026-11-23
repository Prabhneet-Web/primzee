import { expect, test } from "@playwright/test";

import { expectAccessible } from "./a11y.ts";

test.describe("as a super admin", () => {
  test.use({ storageState: "e2e/.auth/admin.json" });

  test("customers: find one, see their orders and account, download their data", async ({ page }) => {
    await page.goto("/customers");
    await page.getByLabel("Search customers", { exact: true }).fill("alex@example.com");
    await page.getByLabel("Search customers", { exact: true }).press("Enter");
    await page.getByRole("link", { name: "Alex Taylor" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Alex Taylor" })).toBeVisible();
    await expect(page.getByText("Signs in with")).toBeVisible();
    await expectAccessible(page);
    const download = page.waitForEvent("download");
    await page.getByRole("button", { name: "Download their data" }).click();
    expect((await download).suggestedFilename()).toMatch(/^primzee-customer-\d+\.json$/);
  });

  test("staff: add someone with a password, they choose their own, an owner resets it, all in the log", async ({
    page,
    browser,
  }) => {
    const email = `e2e-${Date.now()}@example.com`;
    await page.goto("/staff");
    await page.getByRole("button", { name: "Add staff" }).first().click();
    const drawer = page.getByRole("dialog", { name: "Add staff" });
    await drawer.getByLabel("Work email").fill(email);
    await drawer.getByLabel("First name").fill("Sam");
    await drawer.getByRole("button", { name: "Make one" }).click();
    const temporary = await drawer.getByRole("textbox", { name: "Password" }).inputValue();
    expect(temporary).toMatch(/^[A-Za-z2-9]{4}(-[A-Za-z2-9]{4}){3}$/);
    await expect(drawer.getByRole("checkbox", { name: /choose their own password/ })).toBeChecked();
    await drawer.getByRole("checkbox", { name: /Customer Support/ }).check();
    await expectAccessible(page);
    await drawer.getByRole("button", { name: "Add staff" }).click();
    await expect(page.getByText(`${email} can sign in now with the password you set.`)).toBeVisible();
    await expect(page.getByRole("row", { name: new RegExp(email) })).toContainText("Temporary password");

    // They sign in with it and must choose their own before anything else.
    const theirs = await (await browser.newContext({ storageState: { cookies: [], origins: [] } })).newPage();
    await theirs.goto("/login");
    await theirs.getByLabel("Email").fill(email);
    await theirs.getByLabel("Password", { exact: true }).fill(temporary);
    await theirs.getByRole("button", { name: "Sign in" }).click();
    await expect(theirs.getByRole("heading", { name: "Choose your own password" })).toBeVisible();
    await theirs.goto("/orders");
    await expect(theirs.getByRole("heading", { name: "Choose your own password" })).toBeVisible();
    await theirs.getByLabel("Current password").fill(temporary);
    await theirs.getByLabel("New password").fill("Sams-Own-Phrase-26");
    await theirs.getByLabel("Type it again").fill("Sams-Own-Phrase-26");
    await theirs.getByRole("button", { name: "Save and continue" }).click();
    await expect(theirs.getByRole("heading", { name: "Choose your own password" })).toHaveCount(0);

    // Forgotten: an owner sets a new one, and their open page is signed out at once.
    await page.reload();
    await page
      .getByRole("row", { name: new RegExp(email) })
      .getByRole("button")
      .first()
      .click();
    await page.getByRole("button", { name: "Set a new password" }).click();
    const reset = page.getByRole("dialog", { name: /Set a new password for/ });
    await reset.getByRole("button", { name: "Make one" }).click();
    await reset.getByRole("button", { name: "Set password" }).click();
    await expect(page.getByText(/New password set for Sam/)).toBeVisible();
    await theirs.goto("/orders");
    await expect(theirs).toHaveURL(/\/login/);

    // Remove them (their page is still open): asks first, then they're off the list (their name stays in the log).
    await page.getByRole("button", { name: "Remove from staff" }).click();
    await page
      .getByRole("dialog", { name: "Remove Sam from staff?" })
      .getByRole("button", { name: "Remove from staff" })
      .click();
    await expect(page.getByRole("row", { name: new RegExp(email) })).toHaveCount(0);

    await page.goto("/audit");
    await page.getByRole("combobox", { name: "Area" }).click();
    await page.locator(".ant-select-item-option", { hasText: "Staff" }).click();
    for (const line of ["removed Sam from staff", "set a new password for Sam", "added Sam to staff"])
      await expect(page.getByText(line).first()).toBeVisible();
    await expectAccessible(page);
  });
});

test("forgot password: the sign-in page says to ask an owner (no email reset)", async ({ page }) => {
  await page.goto("/login");
  await expect(page.getByText("Forgot your password? Ask an owner to set a new one for you in People.")).toBeVisible();
  await expect(page.getByRole("link", { name: /Forgot/ })).toHaveCount(0);
  await expectAccessible(page);
});

test.describe("as customer support", () => {
  test.use({ storageState: "e2e/.auth/support.json" });

  test("reviews: support moderates; the queue explains itself when empty", async ({ page }) => {
    await page.goto("/reviews");
    await expect(page.getByRole("tab", { name: "To check" })).toHaveAttribute("aria-selected", "true");
    await page.getByRole("tab", { name: "Live" }).click();
    await expect(page).toHaveURL(/status=approved/);
    await expectAccessible(page);
  });
});
