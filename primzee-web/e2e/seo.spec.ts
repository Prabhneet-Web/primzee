import { expect, test } from "@playwright/test";

/** What search engines read: robots.txt, a sitemap in both languages, and on every page its own address and its
 *  other-language twin (never the home page's), plus a description even when Admin left one empty. */
test("robots.txt and a sitemap with every shop page in English and Arabic", async ({ request }) => {
  const robots = await (await request.get("/robots.txt")).text();
  expect(robots).toContain("Disallow: /*/checkout");
  expect(robots).toContain("Disallow: /*/account");
  expect(robots).toMatch(/Sitemap: \S+\/sitemap\.xml/);

  const sitemap = await (await request.get("/sitemap.xml")).text();
  for (const path of [
    "/en",
    "/ar/shop",
    "/en/shop/brown",
    "/ar/p/puralenses-velvet-cocoa",
    "/en/delivery",
    "/ar/contact",
  ])
    expect(sitemap).toContain(`${path}</loc>`);
});

test("each page names itself as canonical and its own page in the other language", async ({ page }) => {
  for (const path of ["", "/shop", "/shop/brown", "/gift-cards", "/about", "/contact", "/track"]) {
    await page.goto(`/en${path}`);
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", new RegExp(`/en${path}$`));
    await expect(page.locator('link[rel="alternate"][hreflang="ar"]')).toHaveAttribute(
      "href",
      new RegExp(`/ar${path}$`),
    );
  }
});

test("a help page without a search description in Admin uses its opening words", async ({ page }) => {
  await page.goto("/en/delivery");
  await expect(page.locator('meta[name="description"]')).toHaveAttribute("content", /\w.{30,}/);
});
