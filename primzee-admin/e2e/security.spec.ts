import { createHmac } from "node:crypto";

import { expect, test } from "@playwright/test";

import { expectAccessible } from "./a11y.ts";
import { API } from "./shop.ts";

const ADMIN = { "X-Client": "primzee-admin/0.1.0", Origin: "http://localhost:5173" };

/** What an authenticator app shows for this key now (RFC 6238: SHA1, 30 seconds, 6 digits). */
function totp(secret: string, ahead = 0): string {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  const bits = [...secret.replace(/=+$/, "")].map((c) => alphabet.indexOf(c).toString(2).padStart(5, "0")).join("");
  const key = Buffer.from((bits.match(/.{8}/g) ?? []).map((b) => parseInt(b, 2)));
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30_000) + ahead));
  const mac = createHmac("sha1", key).update(counter).digest();
  const offset = mac[mac.length - 1] & 0x0f;
  return String((mac.readUInt32BE(offset) & 0x7fffffff) % 1_000_000).padStart(6, "0");
}

test("two-step sign-in: set it up from the account menu, then signing in asks for the app's code", async ({
  browser,
}) => {
  test.setTimeout(60_000);
  const owner = await browser.newContext({ storageState: "e2e/.auth/admin.json" });
  const ownerPage = await owner.newPage();
  await ownerPage.goto("/"); // a fresh session for the API calls
  await expect(ownerPage.getByRole("heading", { level: 1, name: "Dashboard" })).toBeVisible();
  const email = `e2e-two-step-${Date.now()}@example.com`;
  const password = "e2e two step 2026";
  const made = await ownerPage.request.post(`${API}/admin/staff`, {
    headers: ADMIN,
    data: { email, first_name: "Two", roles: ["order_manager"], password, choose_own: false },
  });
  expect(made.status()).toBe(201);
  const member = await made.json();

  const context = await browser.newContext();
  const page = await context.newPage();
  const signIn = async (code?: string) => {
    await page.goto("/login");
    await page.getByLabel("Email").fill(email);
    await page.getByLabel("Password").fill(password);
    await page.getByRole("button", { name: "Sign in" }).click();
    if (code !== undefined) {
      await page.getByLabel("Code from your authenticator app").fill(code);
      await page.getByRole("button", { name: "Sign in" }).click();
    }
  };
  await signIn();
  await page.getByRole("button", { name: /Two/ }).first().click(); // the account menu (named by the person)
  await page.getByRole("menuitem", { name: "Set up two-step sign-in" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Set it up" }).click();
  const secret = (await dialog.locator("code").innerText()).trim();
  await expectAccessible(page, ".ant-modal");
  await dialog.getByLabel("2. Type the 6-digit code the app shows").fill(totp(secret));
  await dialog.getByRole("button", { name: "Switch it on" }).click();
  await expect(dialog.getByText("Two-step sign-in is on.")).toBeVisible();
  await expect(dialog.getByLabel("Recovery codes")).toContainText("-");
  await dialog.getByRole("button", { name: "I've kept them" }).click();

  await page.getByRole("button", { name: /Two/ }).first().click();
  await page.getByRole("menuitem", { name: "Sign out" }).click();
  await signIn(totp(secret, 1)); // the next code (the first one is spent)
  await expect(page.getByRole("heading", { level: 1, name: "Dashboard" })).toBeVisible();
  await expectAccessible(page);

  // Tidy: remove the temporary staff member
  const gone = await ownerPage.request.delete(`${API}/admin/staff/${member.id}`, { headers: ADMIN });
  expect(gone.status()).toBe(204);
  await context.close();
  await owner.close();
});
