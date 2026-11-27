import { AxeBuilder } from "@axe-core/playwright";
import { expect, type Page } from "@playwright/test";

/** ui-ux-pro-max §1: no serious or critical WCAG 2.1 AA violations. */
/** `within`: only that part, e.g. ".ant-modal" while a dialog covers the page (axe measures the page under its dimmed
 * overlay otherwise). */
export async function expectAccessible(page: Page, within?: string) {
  await expect(page.locator(".ant-spin-spinning")).toHaveCount(0); // tables still loading are faded on purpose
  // Fades still running would be measured half-way (a link at 70% reads as low contrast).
  await page.waitForFunction("document.getAnimations().every((a) => a.playState !== 'running')");
  const axe = new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]);
  const { violations } = await (within ? axe.include(within) : axe).analyze();
  const bad = violations.filter((v) => v.impact === "serious" || v.impact === "critical");
  // Each failure with axe's reason (for contrast: the two colours and the ratio it measured).
  const why = (n: (typeof bad)[number]["nodes"][number]) => `${n.target.join(" ")} (${n.any[0]?.message ?? ""})`;
  expect(bad.map((v) => `${v.id}: ${v.nodes.map(why).join(" | ")}`)).toEqual([]);
}
