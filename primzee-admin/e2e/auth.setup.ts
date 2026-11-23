import { expect, test as setup } from "@playwright/test";

// One sign-in per role per run, reused by every test: staff sign-in is throttled (30 an hour per address).
for (const [role, email] of [
  ["admin", "admin@example.com"],
  ["support", "support@example.com"],
] as const) {
  setup(`sign in as ${role}`, async ({ page }) => {
    await page.goto("/login");
    await page.getByLabel("Email").fill(email);
    await page.getByLabel("Password").fill("primzee-dev-admin");
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Dashboard" })).toBeVisible();
    await page.context().storageState({ path: `e2e/.auth/${role}.json` });
  });
}
