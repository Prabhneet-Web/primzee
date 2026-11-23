import { AxeBuilder } from "@axe-core/playwright";
import { expect, type Page } from "@playwright/test";

/** ui-ux-pro-max §1: no serious or critical WCAG 2.1 AA violations. */
export async function expectAccessible(page: Page) {
  await expect(page.locator(".ant-spin-spinning")).toHaveCount(0); // tables still loading are faded on purpose
  const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
  const bad = violations.filter((v) => v.impact === "serious" || v.impact === "critical");
  expect(bad.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`)).toEqual([]);
}
