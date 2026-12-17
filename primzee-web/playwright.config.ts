import { defineConfig } from "@playwright/test";

import { SHOP } from "./e2e/shopper";

/** E2E against a production build (`next start`) and a running API (CI starts both). */
export default defineConfig({
  testDir: "e2e",
  fullyParallel: true,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["github"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: SHOP,
    channel: process.env.CI ? undefined : "chrome", // locally: the installed Chrome
    trace: "retain-on-failure",
  },
  // The category test changes what the whole shop sells, so it waits for the others.
  projects: [
    { name: "shop", testIgnore: /categories/ },
    { name: "categories", testMatch: /categories/, dependencies: ["shop"] },
  ],
  webServer: {
    command: "npm run start -- -p 3100",
    url: "http://localhost:3100/en",
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});
