import { expect, test, type APIRequestContext, type Page } from "@playwright/test";

import { expectAccessible } from "./a11y";
import { live } from "./live";
import { API as API_HOST } from "./shopper";

/**
 * The category switch (Admin › Products and stock › Categories) on an open shop, nothing released in between: on, and
 * Glasses is everywhere; off, and it's nowhere, a bag that holds some says so, and what was saved comes back with it.
 * Runs after the other tests (playwright.config.ts): they see the shop with Lenses alone.
 */
test.use({ reducedMotion: "reduce" });

const API = `${API_HOST}/api/v1`;
const ADMIN = { "X-Client": "primzee-admin/0.1.0", Origin: "http://localhost:3100" };

const admin = (request: APIRequestContext) => {
  const send = (method: "get" | "post" | "put") => async (path: string, data?: object) => {
    const r = await request[method](`${API}/admin/${path}`, { headers: ADMIN, data });
    expect(r.ok(), `${method} ${path}: ${await r.text()}`).toBe(true);
    return r.json();
  };
  return { get: send("get"), post: send("post"), put: send("put") };
};

/** A live frame in these sizes, only the first in stock; `worn` stands in for both its photos. Gives its (first)
 *  colour's code. */
async function frame(
  staff: ReturnType<typeof admin>,
  category: number,
  slug: string,
  name: string,
  worn: string,
  widths = [49, 52],
  stock = 5,
  colours = ["Black"],
): Promise<string> {
  const [brand] = await staff.get("brands");
  const details = { frame_shape: "round", glasses_type: "optical" };
  const product = await staff.post("products", {
    product_name: name,
    product_name_ar: "دائري",
    product_slug: slug,
    category_id: category,
    brand_id: brand.id,
    attributes: details,
  });
  const url = `products/${product.id}`;
  const media = ["packshot", "model"].map((media_role) => ({ media_role, media_url: worn }));
  const codes: string[] = [];
  for (const colour of colours) {
    const variant = { variant_code: `${slug}-${colour.toLowerCase()}`, variant_name: colour, variant_name_ar: colour };
    codes.push((await staff.post(`${url}/variants`, { ...variant, media })).variant_code);
  }
  const size = (width: number) => ({ frame_lens_width: width, frame_bridge: 18, frame_temple: 145 });
  await staff.post(`${url}/items`, {
    variant_codes: codes,
    items: widths.map(size),
    price_amount: "450",
  });
  await staff.put(url, { ...product, product_status: "active" });
  const skus: { sku_code: string }[] = await staff.get(`${url}/skus`);
  const first = skus.filter((s) => s.sku_code.endsWith(`-${widths[0]}-18-145`));
  if (stock)
    await staff.post("inventory/receipts", { lines: first.map((s) => ({ code: s.sku_code, quantity: stock })) });
  return codes[0];
}

/** The page as it is once the website has heard of the change: reloaded until `seen`. Seconds, or its one-minute cache
 *  when a page was being rendered at the very moment of the switch. */
const reloadUntil = (page: Page, path: string, seen: () => Promise<boolean>) =>
  expect
    .poll(
      async () => {
        await page.goto(path);
        return seen();
      },
      { timeout: 100_000 },
    )
    .toBe(true);

test("glasses: switched on it's everywhere, switched off nowhere; a bag explains and a saved frame comes back", async ({
  page,
}) => {
  test.setTimeout(400_000);
  const staff = admin(page.request);
  const signedIn = await page.request.post(`${API}/auth/staff/login`, {
    headers: ADMIN,
    data: { email: "admin@example.com", password: "primzee-dev-admin" },
  });
  expect(signedIn.ok()).toBe(true);
  const categories: { id: number; category_slug: string; is_active: boolean; image_url: string }[] =
    await staff.get("categories");
  const glasses = categories.find((c) => c.category_slug === "glasses")!;
  const lenses = categories.find((c) => c.category_slug === "coloured-lenses")!;
  const turn = (on: boolean) => staff.put(`categories/${glasses.id}/switch`, { on });

  const stamp = Date.now().toString().slice(-7);
  const slug = `e2e-round-${stamp}`;
  const name = `E2E Round ${stamp}`;
  const nav = page.getByRole("navigation", { name: "Primary" }).getByRole("link", { name: "Glasses" });
  const saved = page.getByRole("link", { name: new RegExp(name) });
  const hero = page.locator(".hero");
  const turns = hero.getByRole("navigation", { name: "Shop by category" });
  try {
    await turn(false);
    // A category gets its turn in the home picture once somebody wears it in a photo: here Lenses' own picture (or the
    // home hero's). It's the category's picture too when it has none.
    const banners: { image_url: string }[] = await (
      await page.request.get(`${API}/store/banners?placement=home_hero`)
    ).json();
    const picture = lenses.image_url || banners.find((b) => b.image_url)!.image_url;
    if (!glasses.image_url) await staff.put(`categories/${glasses.id}`, { ...glasses, image_url: picture });
    const twoSizes = await frame(staff, glasses.id, slug, name, picture);
    const oneSize = await frame(staff, glasses.id, `e2e-one-${stamp}`, `E2E One ${stamp}`, picture, [50]);
    const soldOut = await frame(staff, glasses.id, `e2e-none-${stamp}`, `E2E None ${stamp}`, picture, [50], 0);
    const colours = ["Black", "Blue"];
    const black = await frame(staff, glasses.id, `e2e-two-${stamp}`, `E2E Two ${stamp}`, picture, [49, 52], 5, colours);
    await page.goto(`/en/p/${slug}`);
    await expect(page.getByRole("heading", { name: "We're not selling Glasses right now." })).toBeVisible();

    await page.waitForLoadState("networkidle"); // nothing of the old shop still being fetched

    // On: the menu, the home page, the listing, search and the sitemap, with no release.
    await turn(true);
    await reloadUntil(page, "/en", () => nav.isVisible());
    await expect(page.locator(".cats").getByRole("link", { name: "Glasses" })).toBeVisible();
    // What's sold is named in the footer's line and in the browser's tab.
    const footer = page.getByRole("contentinfo");
    await expect(footer).toContainText("Your eyes, in any shade or frame.");
    await expect(page).toHaveTitle("PRIMZEE | Colour Contact Lenses and Glasses");
    // The home picture takes turns: resting on Glasses shows it above, with its own page; a click goes there.
    await expect(hero.getByRole("heading", { level: 1 })).toHaveAccessibleName("Your eyes, in any shade or frame.");
    const turnOf = turns.getByRole("link", { name: /Glasses/ });
    await expect(turnOf).toHaveAttribute("href", "/en/shop/glasses");
    await live(turnOf);
    await turnOf.hover();
    await expect(turnOf).toHaveAttribute("data-on", "true");
    await expect(hero.getByRole("link", { name: "Shop all glasses" })).toHaveAttribute("href", "/en/shop/glasses");
    // The mouse only held it: it plays on once the mouse leaves.
    await expect(hero).not.toHaveAttribute("data-playing");
    await page.mouse.move(5, 5);
    await expect(hero).toHaveAttribute("data-playing", "true");
    // Its own band too: the shapes, each a page of its own.
    const band = page.getByRole("region", { name: "Choose your shape" });
    await expect(band.getByRole("link", { name: "Round", exact: true })).toHaveAttribute(
      "href",
      "/en/shop/glasses/round",
    );
    await nav.click();
    await expect(page).toHaveURL(/\/en\/shop\/glasses$/);
    await expect(page.getByRole("heading", { level: 1, name: "Glasses" })).toBeVisible();
    await expect(nav).toHaveAttribute("aria-current", "page");
    await expectAccessible(page);
    await page.goto(`/en/shop/search?q=${encodeURIComponent(name)}`);
    await expect(saved.first()).toBeVisible();
    expect(await (await page.request.get("/sitemap.xml")).text()).toContain(`/en/p/${slug}`);

    // The try-on's "Add to cart" (what its SDK fires): a frame in one size goes straight in the bag, one that's sold out
    // says so, and one in two sizes opens its page at the size.
    const bag = page.getByRole("dialog", { name: /Your bag/ });
    const addFromTryOn = async (sku: string, lens = "clear") => {
      await page.evaluate((detail) => dispatchEvent(new CustomEvent("vto:addtocart", { detail })), { sku, lens });
      await page.waitForTimeout(600); // a tap sooner is the second one of a double tap: it does nothing
    };
    await page.waitForFunction(() => document.documentElement.classList.contains("hydrated"));
    await addFromTryOn(soldOut);
    await expect(page.getByText(`E2E None ${stamp} · Out of stock`)).toBeVisible();
    await page.route("**/cart/items", (route) => route.continue()); // else Playwright can't read what was sent
    const sent = page.waitForRequest((r) => r.method() === "POST" && r.url().endsWith("/cart/items"));
    await addFromTryOn(oneSize);
    expect((await sent).postDataJSON()).toMatchObject({ from_tryon: true, items: [{ quantity: 1 }] });
    await expect(bag.getByText("50-18-145")).toBeVisible();
    await bag.getByRole("button", { name: /^Remove/ }).click();
    await expect(bag.getByText("50-18-145")).toHaveCount(0);
    await page.keyboard.press("Escape");
    await addFromTryOn(twoSizes, "brown");
    await expect(page.getByText(`Choose the size to add ${name} to your bag.`)).toBeVisible();
    await expect(page).toHaveURL(new RegExp(`/en/p/${slug}\\?shade=.+&pick=item$`));
    const first = page.getByRole("button", { name: "49-18-145", exact: true });
    await expect(first).toBeFocused();
    // Said once the size is chosen too, and long enough to be read.
    await first.click();
    await page
      .getByRole("button", { name: /^Add to bag/ })
      .first()
      .click();
    const noTint = page.getByText(`${name} added to your bag. The lens colour you tried isn't included.`);
    await expect(noTint).toBeVisible();
    await page.waitForTimeout(3800);
    await expect(noTint).toBeVisible();
    await bag.getByRole("button", { name: /^Remove/ }).click();
    await expect(bag.getByText("49-18-145")).toHaveCount(0);
    await page.keyboard.press("Escape");

    // Found 2026-12-24: the address says Black, the page has been turned to Blue since: Black is added, so its sizes are
    // asked for, not Blue's.
    await page.goto(`/en/p/e2e-two-${stamp}?shade=${black}`);
    const colour = page.getByRole("group", { name: "Frame colour" });
    await live(colour.getByRole("button", { name: "Blue" }));
    await colour.getByRole("button", { name: "Blue" }).click();
    await addFromTryOn(black);
    await expect(page.getByText(`Choose the size to add E2E Two ${stamp} to your bag.`)).toBeVisible();
    await expect(colour.getByRole("button", { name: "Black" })).toHaveAttribute("aria-pressed", "true");

    // A lens goes in the bag too: what's still sold must stay buyable.
    await page.goto("/en/p/puralenses-velvet-cocoa");
    const power = page.locator("#power:visible");
    await live(power);
    await power.selectOption("0");
    await page
      .getByRole("button", { name: /^Add to bag/ })
      .first()
      .click();
    await expect(page.getByRole("dialog", { name: /Your bag/ })).toBeVisible();

    // Its own page: the size is the only question, and the one that's sold out can't be bought.
    await page.goto(`/en/p/${slug}`);
    await expectAccessible(page);
    const size = page.getByRole("button", { name: "49-18-145", exact: true });
    await live(size);
    await expect(page.getByRole("button", { name: "52-18-145 · Out of stock" })).toBeVisible();
    await size.click();
    await page
      .getByRole("button", { name: /^Add to bag/ })
      .first()
      .click();
    await expect(bag.getByText("49-18-145")).toBeVisible();
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "Save to wishlist" }).click();
    await page.goto("/en/wishlist");
    await expect(saved.first()).toBeVisible();

    // Off: gone from the shop; the bag says why it can't be bought, and everything else still can be.
    await turn(false);
    await reloadUntil(page, "/en", async () => !(await nav.isVisible()));
    await expect(page.getByRole("region", { name: "Choose your shape" })).toHaveCount(0);
    await expect(turns.getByRole("link", { name: /Glasses/ })).toHaveCount(0);
    await expect(footer).toContainText("Colour Contact Lenses");
    await expect(hero.getByRole("heading", { level: 1 })).toHaveAccessibleName("Your eyes, in any shade.");
    await page.goto("/en/wishlist");
    await expect(page.getByRole("heading", { name: "Keep what you love." })).toBeVisible();
    await page.goto("/en/bag");
    const main = page.locator("#main");
    const gone = main.getByText("No longer available. Remove it to continue.");
    await expect(gone).toBeVisible();
    await expect(main.getByRole("button", { name: "Secure checkout" })).toBeDisabled();
    await page.goto("/en/shop/glasses");
    await expect(page.getByRole("heading", { name: "We're not selling Glasses right now." })).toBeVisible();

    // On again: the saved frame is back, the bag is whole, and it can be paid for.
    await turn(true);
    await reloadUntil(page, "/en/wishlist", () =>
      saved
        .first()
        .waitFor({ timeout: 2_000 }) // her saved list is read once the page is up
        .then(
          () => true,
          () => false,
        ),
    );
    await page.goto("/en/bag");
    await expect(main.getByText("49-18-145")).toBeVisible();
    await expect(main.getByRole("link", { name: "Secure checkout" })).toBeVisible();

    // Off once more: with the frame removed, the lens goes to checkout.
    await turn(false);
    await page.goto("/en/bag"); // straight from the API, nothing cached
    await expect(gone).toBeVisible();
    await main
      .locator(".line", { hasText: name })
      .getByRole("button", { name: /^Remove/ })
      .click();
    await main.getByRole("link", { name: "Secure checkout" }).click();
    await expect(page).toHaveURL(/\/en\/checkout$/);
  } finally {
    await turn(glasses.is_active);
    await staff.put(`categories/${glasses.id}`, glasses);
  }
});
