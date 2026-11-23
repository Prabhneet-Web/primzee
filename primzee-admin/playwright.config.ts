import { defineConfig } from "@playwright/test";

/** E2E against the dev server (it surfaces React and antd warnings) and a running, seeded API. */
export default defineConfig({
  testDir: "e2e",
  fullyParallel: false, // one shared demo database: tests build on the orders they create
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["github"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: "http://localhost:5173",
    channel: process.env.CI ? undefined : "chrome",
    trace: "retain-on-failure",
    reducedMotion: "reduce", // no half-faded toasts when axe measures contrast
  },
  projects: [
    { name: "setup", testMatch: /auth\.setup\.ts/ },
    { name: "admin", testMatch: /\.spec\.ts/, dependencies: ["setup"] },
  ],
  webServer: {
    command: "npm run dev",
    url: "http://localhost:5173",
    reuseExistingServer: !process.env.CI,
    timeout: 60_000,
  },
});
