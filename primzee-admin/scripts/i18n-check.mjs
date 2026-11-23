// Lists admin text with no Arabic yet: every t("…") in src/ must be a key in src/ar.ts.
// `node scripts/i18n-check.mjs` (exit 1 when something is missing; --print shows the missing keys as stubs).
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

const files = (dir) =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? files(join(dir, e.name)) : /\.tsx?$/.test(e.name) ? [join(dir, e.name)] : [],
  );
const unquote = (s) => JSON.parse(s);
const STRING = /"(?:[^"\\]|\\.)*"/.source;
const used = new Set();
for (const f of files("src")) {
  if (/(ar|i18n)\.ts$|\.d\.ts$/.test(f)) continue;
  for (const m of readFileSync(f, "utf8").matchAll(new RegExp(`\\bt\\(\\s*(${STRING})`, "g"))) used.add(unquote(m[1]));
}
const ar = readFileSync("src/ar.ts", "utf8");
// Prettier leaves one-word keys unquoted.
const have = new Set(
  [...ar.matchAll(new RegExp(`^\\s*(${STRING}|[A-Za-z_$][\\w$]*):`, "gm"))].map((m) =>
    m[1].startsWith('"') ? unquote(m[1]) : m[1],
  ),
);
const missing = [...used].filter((k) => !have.has(k));
const unused = [...have].filter((k) => !used.has(k));
if (process.argv.includes("--print")) for (const k of missing) console.log(`  ${JSON.stringify(k)}: "",`);
else {
  console.log(`${used.size} admin strings, ${missing.length} without Arabic, ${unused.length} unused.`);
  for (const k of missing) console.log(`  missing: ${k}`);
}
process.exit(missing.length ? 1 : 0);
