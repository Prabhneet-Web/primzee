import type { MetadataRoute } from "next";

import { SITE } from "@/lib/seo";

/** Search engines read the shop, never a shopper's own pages (account, checkout, orders, reorder links). */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: "*", disallow: ["/api/", "/*/account", "/*/checkout", "/*/order/", "/*/reorder/"] },
    sitemap: `${SITE}/sitemap.xml`,
  };
}
