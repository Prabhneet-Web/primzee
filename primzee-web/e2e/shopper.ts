import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

import type { Page } from "@playwright/test";

/** The shop is opened on the API's host: its sign-in cookies are SameSite=Lax. */
export const API = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";
export const HOST = new URL(API).hostname;
export const SHOP = `http://${HOST}:3100`;

export type Session = { access: string; refresh: string; phone: string; user_id: number };

/** A new shopper with wallet credit, signed in: `manage.py dev_shopper` (refuses unless the API runs with DEBUG). */
export function shopper(wallet = "0", expiring = "0"): Session {
  const api = resolve("../primzee-api");
  const env: NodeJS.ProcessEnv = { ...process.env };
  if (existsSync(resolve(api, ".env")))
    for (const line of readFileSync(resolve(api, ".env"), "utf8").split("\n")) {
      const m = /^([A-Z_][A-Z0-9_]*)=(.*)$/.exec(line.trim());
      if (m && env[m[1]] === undefined) env[m[1]] = m[2];
    }
  // On this Mac "primzee" is the owner's own database (CI's is a throwaway): test shoppers only go to the test one.
  if (!process.env.CI && (env.POSTGRES_DB ?? "primzee") === "primzee")
    throw new Error("Run browser tests with POSTGRES_DB=primzee_qa: dev_shopper would write to the owner's database.");
  const phone = `+9745${String(Date.now()).slice(-7)}`;
  const args = [
    "run",
    "python",
    "manage.py",
    "dev_shopper",
    "--phone",
    phone,
    "--wallet",
    wallet,
    "--expiring",
    expiring,
  ];
  const out = execFileSync("uv", args, { cwd: api, env, encoding: "utf8" });
  return { ...JSON.parse(out.trim().split("\n").at(-1) ?? "{}"), phone };
}

export async function signIn(page: Page, session: Session) {
  await page.context().addCookies([
    { name: "primzee_access", value: session.access, domain: HOST, path: "/", httpOnly: true, sameSite: "Lax" },
    {
      name: "primzee_refresh",
      value: session.refresh,
      domain: HOST,
      path: "/api/v1/auth/",
      httpOnly: true,
      sameSite: "Lax",
    },
    { name: "primzee_session", value: "1", domain: HOST, path: "/", sameSite: "Lax" },
  ]);
}
