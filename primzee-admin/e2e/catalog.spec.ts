import { expect, test } from "@playwright/test";

import { expectAccessible } from "./a11y.ts";

const API = "http://localhost:8000/api/v1";
test.use({ storageState: "e2e/.auth/admin.json" });

test("a new product: draft, a shade, generated powers, prices, live, archived", async ({ page }) => {
  const stamp = Date.now().toString().slice(-6);
  const slug = `e2e-glow-${stamp}`;
  await page.goto("/catalog/products");
  await page.getByRole("button", { name: "New product" }).click();
  await page.getByRole("link", { name: /^Lenses/ }).click(); // what are you adding?
  await page.getByLabel("Name (English)").fill(`E2E Glow ${stamp}`);
  await page.getByLabel("Address").fill(slug);
  await page.getByLabel("Replacement").click();
  await page.getByTitle("Monthly", { exact: true }).click();
  await page.getByRole("button", { name: "Create draft" }).click();
  await expect(page.getByText("Product created as a draft. Add its shades next.")).toBeVisible();
  await expect(page).toHaveURL(/tab=shades/);
  await expectAccessible(page);

  await page.getByRole("button", { name: "Add shade" }).click();
  const shade = page.getByRole("dialog", { name: "New shade" });
  await shade.getByLabel("Shade code").fill(`e2e-${stamp}-honey`);
  await shade.getByLabel("Name (English)").fill("Honey");
  await shade.getByLabel("Colour", { exact: true }).fill("Golden Hazel"); // long lists: type to find, Enter picks
  await shade.getByLabel("Colour", { exact: true }).press("Enter");
  await shade.getByLabel("Colour family").fill("Hazel");
  await shade.getByLabel("Colour family").press("Enter");
  await shade.getByRole("button", { name: "Save shade" }).click();
  await expect(page.getByText("Honey saved.")).toBeVisible();

  await page.getByRole("button", { name: "Next: Powers and prices" }).click(); // the guide's next step
  await page.getByRole("button", { name: "Add powers and box sizes" }).click();
  const generator = page.getByRole("dialog", { name: "Add powers and box sizes" });
  await generator.getByLabel("Price", { exact: true }).fill("129"); // not the “was” price
  await generator.getByRole("button", { name: "Create up to 25 items" }).click();
  await expect(page.getByText("25 items created.")).toBeVisible();

  await page.getByRole("checkbox", { name: "Select current page" }).check();
  await expectAccessible(page);
  await page.getByLabel("New price").fill("119");
  await page.getByRole("button", { name: "Set price" }).click();
  await expect(page.getByText(/items updated\./)).toBeVisible();

  await page.getByRole("button", { name: "Next: Go live" }).click();
  await expect(page.getByText("Everything is ready")).toBeVisible();
  await expectAccessible(page);
  await page.getByRole("button", { name: "Put it on the website" }).click();
  await expect(page.getByText("It's on the website now.")).toBeVisible();
  const shop = await page.request.get(`${API}/store/products/${slug}`);
  expect(shop.ok()).toBe(true);
  expect((await shop.json()).variants[0].skus[0].price_amount).toBe("119.000");

  // Archive it again so the demo shop isn't cluttered.
  await page.getByRole("button", { name: /Name and details/ }).click(); // step 1 of the guide
  await page.getByRole("radiogroup").getByText("Archived", { exact: true }).click();
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Product saved.").last()).toBeVisible(); // repeated saves stack toasts
  expect((await page.request.get(`${API}/store/products/${slug}`)).status()).toBe(404);
});

test("colours and options: a family's shop description is edited in place", async ({ page }) => {
  await page.goto("/catalog/options");
  await page.getByRole("tab", { name: "Colour family" }).click();
  await expect(page.getByRole("tab", { name: "Colour family" })).toHaveAttribute("aria-selected", "true");
  await page.getByRole("button", { name: "Hazel" }).click();
  const drawer = page.getByRole("dialog", { name: "Hazel" });
  const original = await drawer.getByLabel("Shop description (English)").inputValue();
  await drawer.getByLabel("Shop description (English)").fill("Amber light, edited in the admin.");
  await drawer.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Hazel saved. The website shows it now.")).toBeVisible();
  const filters = await (await page.request.get(`${API}/store/filters?category=coloured-lenses`)).json();
  const families = filters.attributes.find(
    (a: { attribute_code: string }) => a.attribute_code === "color_family",
  ).options;
  expect(families.find((o: { value: string }) => o.value === "hazel").description).toBe(
    "Amber light, edited in the admin.",
  );

  await page.getByRole("button", { name: "Hazel" }).click();
  await page.getByRole("dialog", { name: "Hazel" }).getByLabel("Shop description (English)").fill(original);
  await page.getByRole("dialog", { name: "Hazel" }).getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Hazel saved. The website shows it now.").last()).toBeVisible(); // the first may linger
});

test("try-on: a shade's opacity reaches the list the try-on builds from when published", async ({ page }) => {
  const shade = "Olive Story Olive Green";
  const published = async () =>
    (
      (await (await page.request.get(`${API}/store/vto/catalog`)).json()) as {
        contacts: { sku: string; opacity: number }[];
      }
    ).contacts.find((c) => c.sku === "PRZ-OLS-OLIVEGRE")?.opacity;
  const nudge = async (key: "ArrowLeft" | "ArrowRight", check = false) => {
    await page.getByRole("button", { name: `Edit try-on for ${shade}` }).click();
    const drawer = page.getByRole("dialog", { name: `Try-on: ${shade}` });
    await drawer.getByRole("slider", { name: "Colour strength" }).press(key); // 5% a step
    if (check) await expectAccessible(page);
    await drawer.getByRole("button", { name: "Save" }).click();
    await expect(page.getByText(`${shade} saved. Publish to show it on the try-on.`).last()).toBeVisible();
    const done = page.waitForResponse((r) => r.url().endsWith("/admin/tryon/publish") && r.status() === 201);
    await page.getByRole("button", { name: "Publish to try-on" }).click();
    const { catalog_version } = (await (await done).json()) as { catalog_version: number }; // this publish, not the last
    await expect(
      page.getByText(new RegExp(`^Published version ${catalog_version} with \\d+ shades\\.$`)),
    ).toBeVisible();
  };

  await page.goto("/catalog/tryon");
  await expect(page.getByRole("heading", { name: "Try-on" })).toBeVisible();
  await expectAccessible(page);
  const row = page.getByRole("row").filter({ hasText: "Olive Green" }).filter({ hasText: "Olive Story" });
  const before = Number((await row.getByRole("cell").nth(2).innerText()).replace("%", "")) / 100;

  await nudge("ArrowLeft", true);
  expect(await published()).toBeCloseTo(before - 0.05);
  await nudge("ArrowRight"); // back as it was
  expect(await published()).toBeCloseTo(before);
});
