import { expect, test, type Page } from "@playwright/test";

import { expectAccessible } from "./a11y.ts";

const API = "http://localhost:8000/api/v1";
test.use({ storageState: "e2e/.auth/admin.json" });

const pick = async (scope: Page | ReturnType<Page["getByRole"]>, label: string, value: string) => {
  const field = scope.getByLabel(label, { exact: true });
  await field.fill(value); // long lists: type to find, Enter picks
  await field.press("Enter");
};

test("glasses: a frame with its own fields goes live, the switch shows it, the switch hides it", async ({ page }) => {
  const stamp = Date.now().toString().slice(-6);
  const slug = `e2e-frame-${stamp}`;
  const inShop = () => page.request.get(`${API}/store/products/${slug}`);

  await page.goto("/catalog/products");
  await page.getByRole("button", { name: "New product" }).click();
  await expect(page.getByRole("heading", { name: "What are you adding?" })).toBeVisible();
  await expectAccessible(page);
  await page.getByRole("link", { name: /^Glasses/ }).click();
  await expect(page.getByText("Glasses is off: shoppers can't see this yet.")).toBeVisible();
  await expect(page.getByText("Lens details")).toBeHidden(); // a frame is asked about frames only
  await page.getByLabel("Name (English)").fill(`E2E Frame ${stamp}`);
  await page.getByLabel("Address").fill(slug);
  await pick(page, "Shape", "Round");
  await pick(page, "Type", "Optical frames");
  await page.getByRole("button", { name: "Create draft" }).click();
  await expect(page.getByText("Product created as a draft. Add its frame colours next.")).toBeVisible();

  await page.getByRole("button", { name: "Add frame colour" }).click();
  const colour = page.getByRole("dialog", { name: "New frame colour" });
  await colour.getByLabel("Frame colour code").fill(`e2e-${stamp}-black`);
  await colour.getByLabel("Name (English)").fill("Black");
  await colour.getByRole("button", { name: "Save frame colour" }).click();
  await expect(page.getByText("Black saved.")).toBeVisible();

  await page.getByRole("button", { name: "Next: Sizes and prices" }).click();
  await page.getByRole("button", { name: "Add sizes" }).click();
  const sizes = page.getByRole("dialog", { name: "Add sizes" });
  await sizes.getByLabel("Lens width (mm)").fill("52");
  await sizes.getByLabel("Bridge (mm)").fill("18");
  await sizes.getByLabel("Temple length (mm)").fill("145");
  await sizes.getByLabel("Price", { exact: true }).fill("450");
  await expectAccessible(page);
  await sizes.getByRole("button", { name: /Create (up to|items)/ }).click();
  await expect(page.getByRole("cell", { name: `E2E-${stamp}-BLACK-52-18-145`, exact: true })).toBeVisible();

  await page.getByRole("button", { name: "Next: Go live" }).click();
  await page.getByRole("button", { name: "Put it on the website" }).click();
  await expect(page.getByText("It's live, and waiting for its category.")).toBeVisible();
  expect((await inShop()).status()).toBe(404); // live, but Glasses is still off

  await page.goto("/catalog/categories");
  await expect(page.getByText("Always on")).toBeVisible(); // Lenses has no switch
  await expectAccessible(page);
  await page.getByRole("switch", { name: "Sell Glasses" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Switch on" }).click();
  await expect(page.getByText("Glasses is on.")).toBeVisible();
  expect((await (await inShop()).json()).variants[0].skus[0].item_label).toBe("52-18-145");

  await page.getByRole("switch", { name: "Sell Glasses" }).click();
  const hide = page.getByRole("dialog", { name: "Hide Glasses from shoppers?" });
  await expect(hide.getByText(/Live products that disappear .*: \d/)).toBeVisible();
  await expectAccessible(page);
  await hide.getByRole("button", { name: "Hide Glasses" }).click();
  await expect(page.getByText("Glasses is hidden from shoppers.")).toBeVisible();
  const off = await inShop();
  expect([off.status(), (await off.json()).error.code]).toEqual([404, "category_off"]);
});
