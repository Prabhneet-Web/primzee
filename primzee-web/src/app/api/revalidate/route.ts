import { timingSafeEqual } from "node:crypto";

import { revalidateTag } from "next/cache";

const TAGS = new Set(["content", "catalog", "settings"]); // what PRIMZEE Admin edits

/** The API calls this after an admin save, so the next visit shows the edit instead of within a minute. */
export async function POST(request: Request) {
  const secret = Buffer.from(process.env.REVALIDATE_SECRET ?? "");
  const given = Buffer.from(request.headers.get("x-revalidate-secret") ?? "");
  if (!secret.length || given.length !== secret.length || !timingSafeEqual(given, secret))
    return Response.json({ error: "forbidden" }, { status: 403 });
  const body = (await request.json().catch(() => ({}))) as { tags?: unknown };
  const tags = Array.isArray(body.tags) ? body.tags.filter((t): t is string => TAGS.has(t)) : [];
  for (const tag of tags) revalidateTag(tag, { expire: 0 }); // the next request gets fresh content, not stale
  return Response.json({ revalidated: tags });
}
