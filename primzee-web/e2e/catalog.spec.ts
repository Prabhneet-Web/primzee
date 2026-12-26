import { expect, test, type Page } from "@playwright/test";

import { expectAccessible } from "./a11y";
import { live } from "./live";
import { API, shopper, signIn } from "./shopper";

test.use({ reducedMotion: "reduce" });

/** A stand-in for the try-on's script (the real one shows no button on a test site): it has every shade, and notes on the
 *  page which one it was opened on. It arrives once `ready`. */
const tryOnHere = (page: Page, ready?: Promise<void>) =>
  page.route("**/v1/sdk.js", async (route) => {
    await ready;
    await route.fulfill({
      contentType: "text/javascript",
      body: `
        const show = () => document.querySelectorAll("[data-vto-sku][hidden]").forEach((b) => (b.hidden = false));
        new MutationObserver(show).observe(document.body, { childList: true, subtree: true });
        window.VTO = { open: (sku) => (document.body.dataset.opened = sku), close() {} };
        addEventListener("click", (e) => {
          const button = e.target.closest("[data-vto-sku]");
          if (button) VTO.open(button.dataset.vtoSku);
        });
        show();`,
    });
  });

/** The boxes sent to the bag from here on. */
const sentToBag = (page: Page) => {
  const sent: { from_tryon: boolean; items: { quantity: number }[] }[] = [];
  page.on("request", (r) => {
    if (r.method() === "POST" && r.url().endsWith("/cart/items")) sent.push(r.postDataJSON());
  });
  return sent;
};

/** What a shopper waits 15 s for, 1.5 s from here on, until the function it gives is called. */
const shortWaits = async (page: Page) => {
  const timeout = await page.evaluateHandle(() => AbortSignal.timeout);
  await page.evaluate((whole) => {
    AbortSignal.timeout = (ms) => whole.call(AbortSignal, ms / 10);
  }, timeout);
  return () =>
    page.evaluate((whole) => {
      AbortSignal.timeout = whole;
    }, timeout);
};

test("home: hero, bestsellers, try-on band, offer; accessible", async ({ page }) => {
  await page.goto("/en");
  await expect(page.getByRole("heading", { level: 1, name: "Your eyes, in any shade." })).toBeVisible();
  await expect(page.locator("#best .card:visible")).toHaveCount(4);
  await page.locator("#best-t").scrollIntoViewIfNeeded();
  await page.getByRole("group", { name: "Filter bestsellers by wear" }).getByRole("button", { name: "Daily" }).click();
  await expect(page.locator("#best .card:visible")).toHaveCount(4);
  await expect(page.locator("#try").getByRole("link", { name: "Open the camera" })).toBeVisible();
  // The offer is the coupon chosen in Admin › Settings › Website (none chosen: the benefits alone).
  const offer = (await (await page.request.get(`${API}/api/v1/store/app-config`)).json()).home_offer;
  if (offer) await expect(page.locator("#offers .bt--offer")).toContainText(offer.code);
  else await expect(page.locator("#offers .bt--offer")).toHaveCount(0);
  await expect(page.locator("#studio")).toHaveCount(0); // the illustrated studio is gone; the try-on replaces it
  await expectAccessible(page);
});

test("header: Try on in the middle of the menu; the current page marked", async ({ page }) => {
  await page.goto("/en");
  const nav = page.getByRole("navigation", { name: "Primary" });
  await expect(nav.getByRole("link")).toHaveText([
    "All shades",
    "Bestsellers",
    "Try on",
    "Offers",
    "Gift cards",
    "About",
  ]);
  await nav.getByRole("link", { name: "Gift cards" }).click();
  await expect(page).toHaveURL(/\/en\/gift-cards$/);
  await expect(nav.getByRole("link", { name: "Gift cards" })).toHaveAttribute("aria-current", "page");
  // Without the try-on (as here) it opens the shade's page with its preview instead of a dead button.
  await expect(nav.locator(".nav__try")).toHaveAttribute("href", /\/en\/p\/.+view=preview/);
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

  test("shop: filters wait in a sheet and apply together; the page stays usable", async ({ page }) => {
    await page.goto("/en/shop");
    await expect(page.locator(".sk")).toHaveCount(0); // the grid has replaced its loading placeholder
    expect((await page.locator(".card:visible").first().boundingBox())!.y).toBeLessThan(844); // a product on the first screen
    const filters = page.getByRole("button", { name: /^Filters/ });
    await live(filters);
    await filters.click();
    const sheet = page.getByRole("dialog", { name: "Filters" });
    await sheet.getByRole("button", { name: "Monthly" }).click();
    await sheet.getByRole("button", { name: "Bold" }).click();
    await expect(page).toHaveURL(/\/en\/shop$/); // nothing applied yet
    await expectAccessible(page);
    await sheet.getByRole("button", { name: "Show results" }).click();
    await expect(page).toHaveURL(/\/en\/shop\/monthly\?effect=bold$/);
    await expect(page.locator("dialog[open]")).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Filters (2)" })).toBeVisible();
    await page.getByRole("button", { name: "Remove Bold" }).filter({ visible: true }).click();
    await expect(page).toHaveURL(/\/en\/shop\/monthly$/);
  });

  test("product: the on-eye photo first; a buy bar whenever the button is off the screen", async ({ page }) => {
    await page.goto("/en/p/puralenses-diamond-silver-mist");
    const stage = page.locator(".stage__track");
    await expect(stage.locator(".stage__slide").first().locator("img").first()).toBeVisible(); // not the placeholder
    await expect.poll(() => stage.evaluate((el) => el.scrollLeft)).toBe(0);
    const necessary = page.getByRole("button", { name: "Necessary only" });
    await live(necessary);
    await necessary.click(); // the bar waits for the cookie choice
    const bar = page.locator(".buybar");
    await expect(bar).toBeVisible(); // the button is further down
    await bar.locator(".btn").click();
    await expect(page.locator("#power")).toBeFocused(); // no power yet: it takes you to the picker
    await page.locator(".pdp .buy").first().scrollIntoViewIfNeeded();
    await expect(bar).toBeHidden(); // the same button twice would be one too many
    await page.evaluate(() => scrollTo(0, document.body.scrollHeight));
    await expect(bar).toBeVisible();
  });

  test("product: Try on, and the camera at the top, open the shade on show, however early the tap", async ({
    page,
  }) => {
    let arrive = () => {};
    await tryOnHere(page, new Promise((resolve) => (arrive = resolve)));
    await page.goto("/en/p/puralenses-olive-story?shade=PRZ-OLS-FORESTGR");
    const camera = page.getByRole("banner").getByRole("link", { name: "Try on" });
    const button = page.getByRole("button", { name: "Try it on with your camera" });
    const opened = page.locator("body");
    await live(camera);
    await expect(button).toBeHidden(); // only when the try-on has the shade
    await camera.click();
    await expect(page.getByText("One moment…")).toBeVisible();
    arrive();
    await expect(opened).toHaveAttribute("data-opened", "PRZ-OLS-FORESTGR");
    await expect(page).toHaveURL(/\/en\/p\/puralenses-olive-story\?shade=PRZ-OLS-FORESTGR$/);

    await page.getByRole("group", { name: "Olive Story shade" }).getByRole("button", { name: "Sage Green" }).click();
    await button.click();
    await expect(opened).toHaveAttribute("data-opened", "PRZ-OLS-SAGEGREE");
    await page.getByRole("button", { name: "Forest Green" }).first().click();
    await camera.click();
    await expect(opened).toHaveAttribute("data-opened", "PRZ-OLS-FORESTGR");
  });

  // Found 2026-12-24: on a first visit the cookie bar lay over "Secure checkout", and Back changed the page behind the bag.
  test("bag: the cookie bar doesn't cover checkout; Back closes the bag", async ({ page }) => {
    await page.goto("/en/shop");
    const necessary = page.getByRole("button", { name: "Necessary only" });
    await live(necessary);
    await page.locator("#shopgrid .card:visible .card__title a").first().click();
    const power = page.locator("#power:visible");
    await live(power);
    await power.selectOption("-2");
    await page
      .getByRole("button", { name: /^Add to bag/ })
      .filter({ visible: true })
      .first()
      .click();
    const bag = page.getByRole("dialog", { name: "Your bag (1)" });
    await bag.getByRole("link", { name: "Secure checkout" }).click({ trial: true });
    await page.goBack();
    await expect(page).toHaveURL(/\/en\/shop$/);
    await expect(bag).toBeHidden();
    await necessary.click(); // it is back in reach
  });

  // Found 2026-11-22: the menu closed before its links handled the tap, so every menu link reloaded the whole page
  // and Try on went to the preview page instead of opening the try-on.
  test("menu: links switch pages without a reload, and the menu closes", async ({ page }) => {
    await page.goto("/en");
    await page.evaluate(() => Object.assign(window, { sameDocument: true })); // lost on a full reload
    const button = page.getByRole("button", { name: "Open menu" });
    const menu = page.getByRole("dialog", { name: "Menu" });
    await button.click();
    await expect(menu).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(menu).toHaveCount(0);
    await expect(button).toBeFocused();
    await button.click();
    const offers = menu.getByRole("link", { name: "Offers" });
    await live(offers); // before that it is a plain link, and a tap reloads the page
    await offers.click();
    await expect(page).toHaveURL(/\/en\/shop\/offers$/);
    await expect(menu).toHaveCount(0);
    expect(await page.evaluate(() => (window as { sameDocument?: boolean }).sameDocument)).toBe(true);
  });
});

test("root redirects by Accept-Language; Arabic is RTL", async ({ browser }) => {
  const context = await browser.newContext({
    locale: "ar-QA",
    extraHTTPHeaders: { "Accept-Language": "ar-QA,ar;q=0.9" },
  });
  const page = await context.newPage();
  await page.goto("http://localhost:3100/");
  await expect(page).toHaveURL(/\/ar$/);
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  await expect(page.getByRole("heading", { level: 1, name: "عيناكِ، بأي درجة." })).toBeVisible();
  await expectAccessible(page);
  await context.close();
});

// Owner, 12 Dec 2026: pointing at a card's shade shows that shade's portrait, no click needed; it stays picked.
test("shop card: pointing at a shade picks it", async ({ page }) => {
  await page.goto("/en/shop");
  const necessary = page.getByRole("button", { name: "Necessary only" });
  await live(necessary);
  await necessary.click(); // the cookie banner can cover a card's shades
  const card = page
    .locator("#shopgrid .card:visible")
    .filter({ has: page.locator(".swatch:nth-child(2)") })
    .first();
  const second = card.locator(".swatch").nth(1);
  await live(second);
  await second.hover();
  await expect(second).toHaveAttribute("aria-pressed", "true");
  await expect(card.locator(".card__meta")).toContainText((await second.getAttribute("aria-label"))!);
  await page.mouse.move(0, 0); // away from the card: the shade stays picked
  await expect(second).toHaveAttribute("aria-pressed", "true");

  // Found 2026-12-25: after a double click on the try-on's Add to cart the mouse is over a card. Safari tells of it as
  // the mouse leaving the page for the shade, and that picked the shade.
  await page.evaluate(() => {
    dispatchEvent(new CustomEvent("vto:addtocart"));
    const shade = [...document.querySelectorAll("#shopgrid .swatch:not([aria-pressed=true])")].find((el) =>
      el.checkVisibility(),
    );
    document.body.dispatchEvent(new MouseEvent("mouseout", { bubbles: true, relatedTarget: shade }));
  });
  await expect(second).toHaveAttribute("aria-pressed", "true");
});

// Owner, 12 Dec 2026: the portraits loaded a little slowly. Entering a card fetches its shades' portraits ahead.
test("shop card: entering it with the mouse fetches its shades' portraits ahead", async ({ page }) => {
  await page.goto("/en/shop");
  const card = page.locator("#shopgrid .card:visible").first();
  await live(card.locator(".swatch").first());
  const preloads = page.locator('link[rel="preload"][as="image"]');
  const before = await preloads.count();
  await card.locator(".card__body").hover();
  await expect.poll(() => preloads.count()).toBeGreaterThan(before);
});

test("shop: colours in the header, one row (count, Filters, Sort), the rest in a panel; all in the URL", async ({
  page,
}) => {
  await page.goto("/en/shop");
  await expect(page.locator("#shopgrid .card:visible")).toHaveCount(10);
  await expect(page.locator(".shopbar__count:visible")).toHaveText("10 styles");
  await page.getByRole("navigation", { name: "Filter by colour family" }).getByRole("link", { name: "Green" }).click();
  await expect(page).toHaveURL(/\/en\/shop\/green$/);
  await expect(page.locator("#shopgrid .card:visible")).toHaveCount(2);
  // Power and the rest live in the Filters panel; nothing applies until "Show results".
  await page
    .getByRole("button", { name: /^Filters/ })
    .filter({ visible: true })
    .click(); // Next keeps the last route mounted, hidden
  const panel = page.getByRole("dialog", { name: "Filters" });
  await panel.getByRole("combobox").selectOption("-6");
  await expectAccessible(page);
  await panel.getByRole("button", { name: "Show results" }).click();
  await expect(page).toHaveURL(/power=-6/);
  await expect(page.locator("#shopgrid .card:visible")).toHaveCount(1); // Olive Story is sold out in -6.00
  await expect(page.getByRole("button", { name: "Filters (1)" }).filter({ visible: true })).toBeVisible();
  await page.goBack();
  await expect(page.locator("#shopgrid .card:visible")).toHaveCount(2);
  await expectAccessible(page);
});

test("menu: Bestsellers lists the most sold first, Offers only what's on sale", async ({ page }) => {
  const api = `${API}/api/v1/store/products?category=coloured-lenses`;
  const best = (await (await page.request.get(`${api}&sort=bestselling`)).json()).results;
  const sale = (await (await page.request.get(`${api}&on_sale=true`)).json()).results;
  const nav = page.getByRole("navigation", { name: "Primary" });
  const names = page.locator("#shopgrid .card:visible .card__title");

  await page.goto("/en");
  await nav.getByRole("link", { name: "Bestsellers" }).click();
  await expect(page).toHaveURL(/\/en\/shop\/bestsellers$/);
  await expect(nav.getByRole("link", { name: "Bestsellers" })).toHaveAttribute("aria-current", "page");
  await expect(page.getByRole("heading", { level: 1, name: "Bestsellers" })).toBeVisible();
  await expect(names.first()).toHaveText(best[0].product_name);

  await nav.getByRole("link", { name: "Offers" }).click();
  await expect(page).toHaveURL(/\/en\/shop\/offers$/);
  await expect(nav.getByRole("link", { name: "Offers" })).toHaveAttribute("aria-current", "page");
  await expect(names).toHaveCount(sale.length);
  // A colour picked inside Offers stays inside Offers.
  await page.getByRole("navigation", { name: "Filter by colour family" }).getByRole("link", { name: "Brown" }).click();
  await expect(page).toHaveURL(/\/en\/shop\/offers\?family=brown$/);
  const brown = (await (await page.request.get(`${api}&on_sale=true&attributes[color_family]=brown`)).json()).count;
  await expect(page.locator("#shopgrid .card:visible")).toHaveCount(brown);
  await expectAccessible(page);
});

// Owner, Dec 2026: filters didn't reach the try-on (it showed everything), and a mixed collection's card on the Blue
// page showed a violet shade. A narrowed list hands the try-on its fitting shades (data-vto-only); cards start on one.
test("a filtered list: the try-on gets just its shades, and each card starts on one", async ({ page }) => {
  type Shade = {
    variant_code: string;
    vto_available: boolean;
    attributes: { attribute_code: string; value: string }[];
  };
  const url = `${API}/api/v1/store/products?category=coloured-lenses&page_size=48&attributes[color_family]=blue`;
  const shades: Shade[] = (await (await page.request.get(url)).json()).results.flatMap(
    (p: { variants: Shade[] }) => p.variants,
  );
  const blue = shades
    .filter((s) => s.attributes.some((a) => a.attribute_code === "color_family" && a.value === "blue"))
    .map((s) => s.variant_code);

  await page.goto("/en/shop/blue");
  await expect(page.locator("#shopgrid")).toHaveCount(1); // while the page streams in there's a hidden copy
  const only = await page.locator("#shopgrid").getAttribute("data-vto-only");
  const tryOn = shades.filter((s) => s.vto_available && blue.includes(s.variant_code)).map((s) => s.variant_code);
  expect(only?.split(" ") ?? []).toEqual(tryOn);
  const cards = await page
    .locator("#shopgrid .card__try")
    .evaluateAll((els) => els.map((el) => el.getAttribute("data-vto-sku")));
  expect(cards.length).toBeGreaterThan(0);
  for (const sku of cards) expect(blue).toContain(sku);

  await page.goto("/en/shop"); // not narrowed: the try-on shows everything, as before
  await expect(page.locator("#main #shopgrid")).not.toHaveAttribute("data-vto-only");
});

test("product: shade, power per eye, stock; unknown slug is a 404", async ({ page }) => {
  await page.goto("/en/p/puralenses-olive-story?shade=PRZ-OLS-FORESTGR");
  await expect(page.locator(".pdp .opt__value").first()).toHaveText("Shade: Forest Green");
  await page.getByRole("group", { name: "Olive Story shade" }).getByRole("button", { name: "Sage Green" }).click();
  await expect(page.locator(".pdp .opt__value").first()).toHaveText("Shade: Sage Green");
  await page.getByRole("button", { name: "Different per eye" }).click();
  await page.getByLabel("Right eye (OD)").selectOption("-2");
  await page.getByLabel("Left eye (OS)").selectOption("-2.5");
  await expect(page.getByText("In stock").first()).toBeVisible();
  await expect(page.locator("script[type='application/ld+json']")).toHaveCount(1);
  await expectAccessible(page);
  // Unknown params stream the 404 UI with robots noindex (PPR); unmatched paths are a true 404.
  for (const url of ["/en/p/does-not-exist", "/en/shop/purple", "/en/no-such-page"]) {
    await page.goto(url);
    await expect(page.getByText("This page has moved on.")).toBeVisible();
    await expect(page.locator('meta[name="robots"][content="noindex"]').first()).toBeAttached();
  }
  expect((await page.goto("/en/nothing/here"))?.status()).toBe(404);
});

test("compare: pick two from the grid, compare side by side", async ({ page }) => {
  await page.goto("/en/shop");
  const compareButtons = page.locator("#shopgrid .card__cmp:visible");
  await compareButtons.nth(0).click();
  await compareButtons.nth(1).click();
  const tray = page.getByRole("region", { name: "Compare tray" });
  await expect(tray).toContainText("2 of 2 selected");
  await tray.getByRole("link", { name: "Compare" }).click();
  await expect(page.locator(".cmp__head:visible")).toHaveCount(2);
  await expectAccessible(page);
});

test("keyboard: skip link first, Escape closes search", async ({ page }) => {
  await page.goto("/en/about");
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "Skip to content" })).toBeFocused();
  await page.getByRole("button", { name: "Search" }).click();
  await expect(page.getByRole("searchbox", { name: "Search shades" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("searchbox", { name: "Search shades" })).toHaveCount(0);
  await expectAccessible(page);
});

test("try-on: a Try on button per shade; the try-on's Add to cart opens that shade at the power picker", async ({
  page,
}) => {
  await page.goto("/en/p/puralenses-olive-story?shade=PRZ-OLS-OLIVEGRE");
  await expect(page.locator('[data-vto-sku="PRZ-OLS-OLIVEGRE"]')).toHaveCount(2); // on the photo (computers) and beside the price (phones); the SDK shows them if the try-on has it
  await page.waitForFunction(() => document.documentElement.classList.contains("hydrated"));
  // What the SDK fires when the shopper taps "Add to cart" in the try-on, here for another product's shade.
  await page.evaluate(() => dispatchEvent(new CustomEvent("vto:addtocart", { detail: { sku: "PRZ-ALB-AMBERHAZ" } })));
  // The message shows as the page changes and fades after a few seconds: check it first, then where we landed.
  await expect(page.getByText("Choose your power to add Amber Hazel to your bag.")).toBeVisible();
  await expect(page).toHaveURL(/\/en\/p\/puralenses-almond-brown\?shade=PRZ-ALB-AMBERHAZ&pick=power$/);
  await expect(page.getByRole("combobox", { name: "Power (SPH)" })).toBeFocused();
  // Every product card offers its shown shade too (visible once the try-on confirms it has it).
  await page.goto("/en/shop");
  await expect(page.locator("#shopgrid .card:visible")).toHaveCount(10);
  await expect(page.locator("#shopgrid .card:visible .card__try[data-vto-sku]")).toHaveCount(10);
});

test("try-on: with the power already chosen on the page, its Add to cart puts the lenses in the bag", async ({
  page,
}) => {
  await tryOnHere(page);
  await page.goto("/en/p/puralenses-olive-story?shade=PRZ-OLS-FORESTGR");
  const power = page.locator("#power:visible");
  await live(power);
  await power.selectOption("-2");
  const sent = sentToBag(page);
  await page.evaluate(() => {
    const add = () => dispatchEvent(new CustomEvent("vto:addtocart", { detail: { sku: "PRZ-OLS-FORESTGR" } }));
    add();
    add(); // a double tap: the second one on the try-on still, or on what lies behind it
    document.querySelector<HTMLElement>("main .is-wish")!.click();
    document.querySelector<HTMLElement>('footer a[href$="/about"]')!.click();
  });
  const bag = page.getByRole("dialog", { name: "Your bag (1)" });
  await expect(bag.getByRole("combobox", { name: "Power" }).locator("option:checked")).toContainText("−2.00");
  await expect(bag.getByRole("button", { name: "Close bag" })).toBeFocused();
  expect(sent).toMatchObject([{ from_tryon: true, items: [{ quantity: 1 }] }]); // once
  await expect(page).toHaveURL(/shade=PRZ-OLS-FORESTGR$/);
  await page.waitForTimeout(600); // from now on a tap counts again
  await bag.getByRole("button", { name: "Close bag" }).click();
  await expect(bag).toBeHidden();
  await expect(page.locator("main").getByRole("button", { name: "Save to wishlist" })).toBeVisible();
});

test("try-on: with one eye's power still to choose, its Add to cart keeps the rest and asks for that one", async ({
  page,
}) => {
  await tryOnHere(page);
  await page.goto("/en/p/puralenses-olive-story?shade=PRZ-OLS-FORESTGR");
  const each = page.getByRole("button", { name: "Different per eye" });
  await live(each);
  await each.click();
  await page.locator("#power-r").selectOption("-2");
  await page.locator("main").getByRole("button", { name: "Increase quantity" }).click();
  const addFromTryOn = () =>
    page.evaluate(() => dispatchEvent(new CustomEvent("vto:addtocart", { detail: { sku: "PRZ-OLS-FORESTGR" } })));
  await addFromTryOn();
  await expect(page.getByText("Choose your power to add Forest Green to your bag.")).toBeVisible();
  await expect(page.locator("#power-l")).toBeFocused();
  await expect(page.locator("#power-r")).toHaveValue("-2");
  await page.locator("#power-l").selectOption("-6"); // sold out: that eye's again, not the first one's
  await page.locator("main").getByRole("button", { name: "Increase quantity" }).focus();
  await page.waitForTimeout(600); // from now on a tap counts again
  await addFromTryOn();
  await expect(page.locator("#power-l")).toBeFocused();
  await page.locator("#power-l").selectOption("-3");
  const sent = sentToBag(page);
  await addFromTryOn();
  await expect(page.getByRole("dialog", { name: "Your bag (4)" })).toBeVisible();
  expect(sent).toMatchObject([{ from_tryon: true, items: [{ quantity: 2 }, { quantity: 2 }] }]);
});

test("try-on: a bag that never answers says so, and the same thing can be added again", async ({ page }) => {
  await tryOnHere(page);
  await page.goto("/en/p/puralenses-olive-story?shade=PRZ-OLS-FORESTGR");
  const power = page.locator("#power:visible");
  await live(power);
  await power.selectOption("-2");
  const wholeWaits = await shortWaits(page);
  const addFromTryOn = () =>
    page.evaluate(() => dispatchEvent(new CustomEvent("vto:addtocart", { detail: { sku: "PRZ-OLS-FORESTGR" } })));
  await page.route("**/cart/items", () => {}); // no answer
  await addFromTryOn();
  await expect(page.getByText("No connection. Check your internet and try again.")).toBeVisible();
  await page.unroute("**/cart/items");
  await wholeWaits(); // a slow machine's answers have their time again
  await addFromTryOn();
  await expect(page.getByRole("dialog", { name: "Your bag (1)" })).toBeVisible();

  // Found 2026-12-24: the box was in, only the answer got lost. "No connection" made the shopper add it a second time.
  await page.waitForTimeout(600); // from now on a tap counts again
  await page.getByRole("button", { name: "Close bag" }).click();
  let sent: string | null = null;
  await page.route("**/cart/items", async (route) => {
    sent = route.request().postData();
    await route.fetch();
    await route.abort();
  });
  await addFromTryOn();
  await expect(page.getByRole("dialog", { name: "Your bag (2)" })).toBeVisible();
  await expect(page.getByText("No connection. Check your internet and try again.")).toBeHidden();

  // This one never got there, while another tab added the first power again: the bag grew, but not by what was asked.
  await page.waitForTimeout(600);
  await page.getByRole("button", { name: "Close bag" }).click();
  await power.selectOption("-3");
  await page.unroute("**/cart/items");
  await page.route("**/cart/items", async (route) => {
    await route.fetch({ postData: sent! });
    await route.abort();
  });
  await addFromTryOn();
  await expect(page.getByText("No connection. Check your internet and try again.")).toBeVisible();
  await expect(page.getByRole("dialog", { name: /Your bag/ })).toBeHidden();
});

// Found 2026-12-25: her pass had run out, and the 15 s didn't count for its renewal: no word, and that product's button
// was dead until the browser gave up.
test("try-on: signed in, a renewal that never answers says so too, and it isn't stopped half way", async ({ page }) => {
  let answer = () => {},
    renewals = 0;
  const held = new Promise<void>((resolve) => (answer = resolve));
  await page.route("**/auth/token/refresh", async (route) => {
    renewals++;
    await held;
    await route.continue();
  });
  await signIn(page, { ...shopper(), access: "run-out" });
  await page.goto("/en/p/puralenses-olive-story?shade=PRZ-OLS-FORESTGR");
  const power = page.locator("#power:visible");
  await live(power);
  await power.selectOption("-2");
  const wholeWaits = await shortWaits(page);
  const add = page.getByRole("button", { name: /^Add to bag/ }).first();
  await add.click();
  await expect(page.getByText("No connection. Check your internet and try again.")).toBeVisible();
  await expect(add).toHaveAttribute("aria-busy", "false");
  await wholeWaits();
  answer();
  await page.evaluate(() => dispatchEvent(new CustomEvent("vto:addtocart", { detail: { sku: "PRZ-OLS-FORESTGR" } })));
  await expect(page.getByRole("dialog", { name: "Your bag (1)" })).toBeVisible();
  expect(renewals).toBe(1); // a second one with the old pass would sign her out
});

// Found 2026-12-24: the tap was handed over when the header worked, while React had not yet taken over the home band.
test("home: Try on tapped before the page's code is there opens the try-on, not the link's page", async ({ page }) => {
  await tryOnHere(page);
  await page.addInitScript(() => {
    const later = window.setTimeout; // the page gives its code 3 s: more here, on a slow machine
    window.setTimeout = ((run: () => void, ms?: number, ...rest: []) =>
      later(run, ms === 3000 ? 60_000 : ms, ...rest)) as typeof setTimeout;
  });
  let arrive = () => {};
  const code = new Promise<void>((resolve) => (arrive = resolve));
  await page.route("**/_next/static/**/*.js*", async (route) => {
    await code;
    await route.continue();
  });
  await page.goto("/en", { waitUntil: "commit" });
  await page.locator("#try [data-try-on]").evaluate((link: HTMLElement) => link.click());
  arrive();
  await expect(page.locator("body")).toHaveAttribute("data-opened", /^PRZ-/);
  await expect(page).toHaveURL(/\/en$/);
});

test("about: short, with the catalogue's real numbers and one way on; accessible", async ({ page }) => {
  const api = `${API}/api/v1/store`;
  const filters = await (await page.request.get(`${api}/filters?category=coloured-lenses`)).json();
  const families = filters.attributes.find(
    (a: { attribute_code: string }) => a.attribute_code === "color_family",
  ).options;
  await page.goto("/en/about");
  await expect(page.getByRole("heading", { level: 1, name: "Beauty is personal." })).toBeVisible();
  const stats = page.locator(".ab-stats");
  await expect(stats.locator("div", { hasText: "Colour families" }).locator("dd .sr-only")).toHaveText(
    String(families.length),
  );
  await expect(page.locator(".ab-points li")).toHaveCount(3);
  await expect(page.locator(".ab-end").getByRole("link", { name: "Explore the collection" })).toHaveAttribute(
    "href",
    "/en/shop",
  );
  await expectAccessible(page);
});

// Found 2026-11-22: pages opened from halfway down another page kept part of that scroll (smooth scrolling and
// the browser following the footer while results loaded). Every page now opens at the top.
test("a page opened from halfway down another one starts at the top", async ({ page }) => {
  for (const [from, link, to] of [
    ["/en", "footer >> text=About us", /\/en\/about$/],
    ["/en", "header nav >> text=Bestsellers", /\/en\/shop\/bestsellers$/],
  ] as const) {
    await page.goto(from);
    await page.evaluate(() => scrollTo(0, document.body.scrollHeight / 2));
    await page.locator(link).first().click();
    await expect(page).toHaveURL(to);
    await expect(page.locator("#shopgrid .card:visible, .ab-stats").first()).toBeVisible();
    await expect.poll(() => page.evaluate(() => scrollY)).toBe(0);
  }
});
