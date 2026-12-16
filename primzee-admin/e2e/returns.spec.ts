import { expect, test } from "@playwright/test";

import { expectAccessible } from "./a11y.ts";
import { returnRequested } from "./shop.ts";

test.use({ storageState: "e2e/.auth/admin.json" });

test("a return: approve, record the boxes, refund to the card", async ({ page }) => {
  const { ret } = await returnRequested(page.request);
  await page.goto("/returns");
  await page.getByRole("link", { name: ret }).click();
  await expect(page.getByRole("heading", { level: 1, name: `Return ${ret}` })).toBeVisible();
  await expectAccessible(page);

  await page.getByRole("button", { name: "Approve" }).click();
  await page.getByRole("dialog", { name: "Approve this return?" }).getByRole("button", { name: "Approve" }).click();
  await expect(
    page.getByText("Return approved. A message goes to the customer where we can reach them."),
  ).toBeVisible();

  await page.getByRole("button", { name: "Boxes arrived" }).click();
  await page.getByRole("dialog", { name: "What came back?" }).getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Boxes recorded. Unopened ones are back in stock.")).toBeVisible();
  await expect(page.getByRole("cell", { name: "unopened" })).toBeVisible();

  await page.getByRole("button", { name: "Refund", exact: true }).click();
  await page
    .getByRole("dialog", { name: "Refund the returned boxes?" })
    .getByRole("button", { name: "Refund" })
    .click();
  await expect(page.getByText("Refund created.")).toBeVisible();
  await expect(page.locator(".ant-tag", { hasText: "Refunded" }).first()).toBeVisible();

  await page.goto("/refunds");
  await expect(page.getByRole("row", { name: new RegExp(ret) })).toContainText("Refunded");
  await expectAccessible(page);
});
