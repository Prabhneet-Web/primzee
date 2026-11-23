import { expect, type Locator } from "@playwright/test";

/**
 * Waits until React has taken over this element. On a slow machine (CI) the server's HTML shows first, and a tap or a
 * choice made before React takes over is lost: a chosen power resets to "Choose your power", a sheet doesn't open.
 */
export const live = (locator: Locator) =>
  expect.poll(() => locator.evaluate((el) => Object.keys(el).some((k) => k.startsWith("__reactProps$")))).toBe(true);
