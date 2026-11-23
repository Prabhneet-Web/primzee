import { expect, test } from "@playwright/test";

const API = "http://localhost:8000/api/v1";

const AS_ADMIN = { storageState: "e2e/.auth/admin.json" };
const AS_SUPPORT = { storageState: "e2e/.auth/support.json" };

test.describe("as a super admin", () => {
  test.use(AS_ADMIN);

  test("website text: edit the English, keep the Arabic, guard placeholders, reset", async ({ page, request }) => {
    await page.goto("/content/text");
    await page.getByLabel("Search text").fill("Your eyes, in any shade");
    await page.getByLabel("Search text").press("Enter");
    await page.getByRole("button", { name: "Home page" }).click();
    const drawer = page.getByRole("dialog", { name: "Home page" });
    const edited = `Your eyes, <em>reimagined</em> ${Date.now()}.`;
    await drawer.getByLabel("English").fill(edited);
    await drawer.getByRole("button", { name: "Save" }).click();
    await expect(page.getByText("Saved. The website shows it now.")).toBeVisible();

    const shop = (lang: string) =>
      request.get(`${API}/store/site-text`, { headers: { "Accept-Language": lang } }).then((r) => r.json());
    expect((await shop("en")).texts["home.heroTitle"]).toBe(edited);
    expect((await shop("ar")).texts["home.heroTitle"]).toBeUndefined(); // Arabic keeps the original

    // A text with a {placeholder} can't lose it: the site would print "{n}".
    await page.getByLabel("Search text").fill("lenses per box");
    await page.getByLabel("Search text").press("Enter");
    await page.getByRole("row").filter({ hasText: "{n}" }).first().getByRole("button").click();
    const placeholderDrawer = page.getByRole("dialog");
    await placeholderDrawer.getByLabel("English").fill("Lenses per box");
    await placeholderDrawer.getByRole("button", { name: "Save" }).click();
    await expect(placeholderDrawer.getByText("Keep {n}: the website fills it in.")).toBeVisible();
    await placeholderDrawer.getByRole("button", { name: "Close" }).click();
    await expect(placeholderDrawer).toBeHidden(); // its closing mask would swallow the next click

    await page.getByLabel("Search text").fill("reimagined"); // search reads what visitors see, without tags
    await page.getByLabel("Search text").press("Enter");
    await page.getByRole("checkbox", { name: "Edited only" }).click();
    await expect(page.getByRole("checkbox", { name: "Edited only" })).toBeChecked(); // filters live in the URL
    await page.getByRole("button", { name: "Home page" }).first().click();
    await page.getByRole("button", { name: "Reset to original" }).click();
    await page.getByRole("dialog", { name: "Go back to the original?" }).getByRole("button", { name: "Reset" }).click();
    await expect(page.getByText("Back to the original text.")).toBeVisible();
    expect((await shop("en")).texts["home.heroTitle"]).toBeUndefined();
  });

  // Found 2026-11-24 on CI: ticking a box right after a search brought the previous search back, because the tick
  // started from the page's last copy of the address, not the address itself.
  test("filters: a search and a tick made straight after it both stick", async ({ page }) => {
    const cdp = await page.context().newCDPSession(page);
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: 6 }); // as slow as CI
    await page.goto("/content/text?q=lenses+per+box");
    await page.getByLabel("Search text").fill("heroTitle");
    await page.getByLabel("Search text").press("Enter");
    await page.getByRole("checkbox", { name: "Edited only" }).click();
    await expect(page).toHaveURL(/[?&]q=heroTitle&edited=1$/);
  });

  test("pages: create a help page with sections, publish, then delete", async ({ page, request }) => {
    const slug = `e2e-${Date.now()}`;
    await page.goto("/content/pages");
    await expect(page.getByRole("link", { name: "Privacy policy" })).toBeVisible();
    await page.getByRole("button", { name: "New page" }).click();
    await page.getByLabel("Title (English)").fill("Shipping to Lusail");
    await page.getByLabel("Address").fill(slug);
    await page.getByLabel("Heading (English)").fill("When does it arrive?");
    await page.getByLabel("Text (English)").fill("The next working day.");
    await page.getByRole("switch", { name: "Published" }).click();
    await page.getByRole("button", { name: "Save" }).click();
    await expect(page.getByText("Saved. The website shows it now.")).toBeVisible();
    await expect(page).toHaveURL(new RegExp(`/content/pages/${slug}$`));

    const live = await (await request.get(`${API}/store/pages/${slug}`)).json();
    expect(live.sections).toEqual([{ heading: "When does it arrive?", body: "The next working day.", anchor: "" }]);

    await page.getByRole("button", { name: "Delete page" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Delete page" }).click();
    await expect(page).toHaveURL(/\/content\/pages$/);
    expect((await request.get(`${API}/store/pages/${slug}`)).status()).toBe(404);
  });

  test("media: upload an image to the library", async ({ page }) => {
    await page.goto("/content/media");
    const png = Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==",
      "base64",
    );
    await page.locator('input[type="file"]').setInputFiles({ name: "swatch.png", mimeType: "image/png", buffer: png });
    await expect(page.getByText("Image uploaded.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Copy address" }).first()).toBeVisible();
  });
});

test.describe("as customer support", () => {
  test.use(AS_SUPPORT);

  test("roles without content access don't see the Content screens", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("menuitem", { name: "Website text" })).toHaveCount(0);
    await page.goto("/content/text");
    await expect(page.getByText("Your role doesn't include this section.")).toBeVisible();
  });
});
