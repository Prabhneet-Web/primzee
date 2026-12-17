import { readFileSync } from "node:fs";

import { expect, test } from "@playwright/test";

import { API as API_HOST } from "./shopper";

const API = `${API_HOST}/api/v1`; // the API this run uses (the test stack locally), never a fixed port
// The secret the API uses to tell the site to refresh; CI sets it, locally it's in .env.local.
const SECRET =
  process.env.REVALIDATE_SECRET ?? /REVALIDATE_SECRET=(.+)/.exec(readFileSync(".env.local", "utf8"))?.[1] ?? "";

test("the site refresh hook needs the shared secret", async ({ request }) => {
  const refused = await request.post("/api/revalidate", { data: { tags: ["content"] } });
  expect(refused.status()).toBe(403);
});

test("a text edit made in PRIMZEE Admin shows on the site after the refresh", async ({ page, request, baseURL }) => {
  const admin = { "X-Client": "primzee-admin/0.1.0", Origin: baseURL ?? "" };
  const signedIn = await request.post(`${API}/auth/staff/login`, {
    headers: admin,
    data: { email: "admin@example.com", password: "primzee-dev-admin" },
  });
  expect(signedIn.ok()).toBe(true);
  const refresh = () =>
    request.post("/api/revalidate", { headers: { "X-Revalidate-Secret": SECRET }, data: { tags: ["content"] } });
  const text = `Edited in the admin ${Date.now()}.`;
  try {
    const saved = await request.put(`${API}/admin/site-text/footer.blurb`, {
      headers: admin,
      data: { value: text, value_ar: "" },
    });
    expect(saved.ok()).toBe(true);
    expect((await (await refresh()).json()).revalidated).toEqual(["content"]);
    await page.goto("/en/about");
    await expect(page.getByText(text)).toBeVisible();
    await page.goto("/ar/about");
    await expect(page.getByText(text)).toHaveCount(0); // Arabic keeps its own default
  } finally {
    await request.delete(`${API}/admin/site-text/footer.blurb`, { headers: admin });
    await refresh();
  }
});
