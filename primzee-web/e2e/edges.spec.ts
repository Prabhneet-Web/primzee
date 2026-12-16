import { expect, test, type Page } from "@playwright/test";

import { expectAccessible } from "./a11y";
import { live } from "./live";
import { SHOP, shopper, signIn } from "./shopper";

/**
 * Shop edge cases from docs/qa/test-scenarios.md: tracking only with consent (R6-04, R10-03), a bad shade in a link
 * (R9-03), no layout jumps on a slow network (R12-01), failures after a slow load (R12-02), Arabic on a phone (R1-17).
 */
test.use({ reducedMotion: "reduce" });

const PRODUCT = "/en/p/puralenses-diamond-silver-mist";
const LANDING = "/en?utm_source=Instagram&utm_medium=social&utm_campaign=Eid-26";

// Set once, as the cookie banner would; a later choice on the banner is kept (the script only fills an empty slot).
const consent = (page: Page, analytics: boolean) =>
  page.addInitScript((a) => {
    if (!localStorage.getItem("primzee-consent"))
      localStorage.setItem("primzee-consent", JSON.stringify({ analytics: a, marketing: false, at: "test" }));
  }, analytics);

/**
 * Fills checkout and returns what the shop sends to place the order; the request is stopped there. Signed in with a
 * WhatsApp-verified number: every order's mobile is confirmed first (Admin › Settings, on by default).
 */
async function orderRequest(page: Page): Promise<Record<string, string>> {
  const s = shopper();
  await signIn(page, s);
  let sent: Record<string, string> = {};
  await page.route("**/api/v1/store/orders", async (route) => {
    sent = route.request().postDataJSON();
    await route.fulfill({
      status: 409,
      json: { error: { code: "stopped", message: "Stopped by the test.", fields: {} } },
    });
  });
  await live(page.locator("#power:visible"));
  await page.locator("#power:visible").selectOption("0");
  await page.getByRole("button", { name: /^Add to bag/ }).click();
  await expect(page.getByRole("dialog", { name: /Your bag/ })).toBeVisible();
  await page.goto("/en/checkout", { referer: "http://localhost:3100/en/bag" }); // from the bag, as a click would
  await page.locator("#phone_number").fill(s.phone);
  await page.locator("#recipient_name").fill("Test Shopper");
  await page.locator("#zone_number").fill("66");
  await page.locator("input[name=terms]").check();
  await page.locator("form:has(#phone_number) button[type=submit]").click();
  await expect(page.getByText("Stopped by the test.")).toBeVisible();
  return sent;
}

test("tracking: without analytics consent nothing about where you came from is kept or sent", async ({ page }) => {
  await consent(page, false);
  await page.goto(LANDING);
  await page.goto(PRODUCT, { referer: "http://localhost:3100/en" });
  expect(await page.evaluate(() => localStorage.getItem("primzee-landing"))).toBeNull();
  const sent = await orderRequest(page);
  expect([sent.utm_source, sent.utm_medium, sent.utm_campaign]).toEqual(["", "", ""]);
});

test("tracking: with consent the first arrival goes with the order; withdrawing consent forgets it", async ({
  page,
}) => {
  await consent(page, true);
  await page.goto(LANDING);
  await expect.poll(() => page.evaluate(() => localStorage.getItem("primzee-landing"))).toContain("Instagram");
  await page.goto("/en?utm_source=tiktok", { referer: "https://tiktok.com/" }); // a later arrival doesn't replace it
  await page.goto(PRODUCT, { referer: "http://localhost:3100/en" });
  const sent = await orderRequest(page);
  expect([sent.utm_source, sent.utm_medium, sent.utm_campaign]).toEqual(["Instagram", "social", "Eid-26"]);

  await page.goto("/en/privacy#cookies");
  await page.getByRole("button", { name: "Necessary only" }).click();
  expect(await page.evaluate(() => localStorage.getItem("primzee-landing"))).toBeNull();
  await page.goto(PRODUCT, { referer: "http://localhost:3100/en" });
  const after = await orderRequest(page);
  expect([after.utm_source, after.utm_medium, after.utm_campaign]).toEqual(["", "", ""]);
});

test("tracking: analytics allowed after landing still credits the link that brought them, after a reload", async ({
  page,
}) => {
  await page.goto(LANDING); // no choice made yet: the cookie banner asks
  const accept = page.getByRole("button", { name: "Accept all" });
  await live(accept);
  await accept.click();
  await page.reload(); // the page's memory is gone; only what was kept remains
  await page.goto(PRODUCT, { referer: "http://localhost:3100/en" });
  const sent = await orderRequest(page);
  expect([sent.utm_source, sent.utm_medium, sent.utm_campaign]).toEqual(["Instagram", "social", "Eid-26"]);
});

test("tracking: coming back from the payment page (order or gift card) isn't a new visit", async ({ page }) => {
  const counted: string[] = []; // the page each shop count was sent from (these pages count nothing but visits)
  page.on("request", (r) => r.url().includes("/store/events") && counted.push(new URL(page.url()).pathname));
  for (const path of ["/en/gift-cards/thanks?ref=test", "/en/order/PRZ-00-TEST00"]) {
    await page.goto(path, { referer: "https://pay.example.com/" });
    await page.waitForTimeout(1500);
  }
  expect(counted).toEqual([]);
  await page.goto("/en", { referer: "https://instagram.com/" }); // a real arrival still counts
  await expect.poll(() => counted).toEqual(["/en"]);
});

test("product: a shade in the link that doesn't exist shows the first shade, not an error", async ({ page }) => {
  const response = await page.goto(`${PRODUCT}?shade=NO-SUCH-SHADE`);
  expect(response?.status()).toBe(200);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page.getByRole("button", { name: /^(Add to bag|Choose your power)/ }).first()).toBeVisible();
  await expectAccessible(page);
});

test("slow network: the shop and a product page don't jump as they load (CLS under 0.1)", async ({ page }) => {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Network.emulateNetworkConditions", {
    offline: false,
    latency: 300,
    downloadThroughput: (1.5 * 1024 * 1024) / 8,
    uploadThroughput: (750 * 1024) / 8,
  });
  await page.addInitScript(() => {
    (window as unknown as { cls: number }).cls = 0;
    new PerformanceObserver((list) => {
      for (const e of list.getEntries() as (PerformanceEntry & { value: number; hadRecentInput: boolean })[])
        if (!e.hadRecentInput) (window as unknown as { cls: number }).cls += e.value;
    }).observe({ type: "layout-shift", buffered: true });
  });
  for (const path of ["/en/shop", PRODUCT]) {
    await page.goto(path);
    await page.waitForLoadState("networkidle");
    const cls = await page.evaluate(() => (window as unknown as { cls: number }).cls);
    expect(cls, path).toBeLessThan(0.1);
  }
});

test("an order page that fails to load says so and offers a retry; it is never stuck or 'not found'", async ({
  page,
}) => {
  let mode: "fail" | "offline" | "real" = "fail";
  await page.route("**/api/v1/store/orders/PRZ-26-EDGE01*", async (route) => {
    await new Promise((r) => setTimeout(r, 600)); // a slow answer first: the skeleton shows
    if (mode === "fail")
      return route.fulfill({ status: 500, json: { error: { code: "server_error", message: "Boom" } } });
    if (mode === "offline") return route.abort("internetdisconnected");
    return route.continue();
  });
  await page.goto("/en/order/PRZ-26-EDGE01");
  await expect(page.getByRole("button", { name: "Try again" })).toBeVisible();
  await expect(page.getByText("We couldn't find")).toHaveCount(0);
  await expectAccessible(page);

  mode = "offline";
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByRole("button", { name: "Try again" })).toBeVisible(); // offline: still an answer, no skeleton

  mode = "real"; // no such order: now it really is "not found"
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByRole("button", { name: "Try again" })).toHaveCount(0);
});

test.describe("on a phone, in Arabic", () => {
  test.use({ viewport: { width: 390, height: 844 }, locale: "ar" });

  // Signed in with a WhatsApp-verified number: every order's mobile is confirmed first (Admin › Settings).
  test("a shopper buys a box: product, bag, checkout, test payment, confirmation", async ({ page }) => {
    const s = shopper();
    await signIn(page, s);
    await page.goto(PRODUCT.replace("/en/", "/ar/"));
    await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
    await live(page.locator("#power:visible"));
    await page.locator("#power:visible").selectOption("0");
    await page.locator("button.btn", { hasText: /\d/ }).filter({ visible: true }).first().click(); // add to bag
    await expect(page.getByRole("dialog").first()).toBeVisible();
    await page.goto("/ar/checkout");
    await page.locator("#phone_number").fill(s.phone);
    await page.locator("#recipient_name").fill("متسوق تجريبي");
    await page.locator("#zone_number").fill("66");
    await page.locator("input[name=terms]").check();
    const sideways = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    expect(sideways).toBeLessThanOrEqual(0);
    await expectAccessible(page);
    await page.locator("#place-order").click();
    await page.getByRole("button", { name: /^(Pay|ادفع)/ }).click();
    await expect(page).toHaveURL(/\/ar\/order\/PRZ-/, { timeout: 15_000 });
    await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  });
});
