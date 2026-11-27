import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

import { expect, test, type Page } from "@playwright/test";

import { expectAccessible } from "./a11y";
import { live } from "./live";

/**
 * The wallet where a signed-in shopper looks: by the account icon, in the bag, first in Payment (used by itself) and
 * at the top of the account. The shop is opened on the API's host: its sign-in cookies are SameSite=Lax.
 */
test.use({ reducedMotion: "reduce" });

const API = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";
const HOST = new URL(API).hostname;
const SHOP = `http://${HOST}:3100`;
const PRODUCT = "/p/puralenses-diamond-silver-mist";

/** A new shopper with wallet credit, signed in: `manage.py dev_shopper` (refuses unless the API runs with DEBUG). */
function shopper(wallet: string, expiring = "0"): { access: string; refresh: string } {
  const api = resolve("../primzee-api");
  const env: NodeJS.ProcessEnv = { ...process.env };
  if (existsSync(resolve(api, ".env")))
    for (const line of readFileSync(resolve(api, ".env"), "utf8").split("\n")) {
      const m = /^([A-Z_][A-Z0-9_]*)=(.*)$/.exec(line.trim());
      if (m && env[m[1]] === undefined) env[m[1]] = m[2];
    }
  const phone = `+9745${String(Date.now()).slice(-7)}`;
  const args = [
    "run",
    "python",
    "manage.py",
    "dev_shopper",
    "--phone",
    phone,
    "--wallet",
    wallet,
    "--expiring",
    expiring,
  ];
  const out = execFileSync("uv", args, { cwd: api, env, encoding: "utf8" });
  return JSON.parse(out.trim().split("\n").at(-1) ?? "{}");
}

async function signIn(page: Page, session: { access: string; refresh: string }) {
  await page.context().addCookies([
    { name: "primzee_access", value: session.access, domain: HOST, path: "/", httpOnly: true, sameSite: "Lax" },
    {
      name: "primzee_refresh",
      value: session.refresh,
      domain: HOST,
      path: "/api/v1/auth/",
      httpOnly: true,
      sameSite: "Lax",
    },
    { name: "primzee_session", value: "1", domain: HOST, path: "/", sameSite: "Lax" },
  ]);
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
