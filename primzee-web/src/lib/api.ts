import createClient from "openapi-fetch";

import type { components, paths } from "./api-schema";

export type Locale = "en" | "ar";
export type Schemas = components["schemas"];
export type ProductCard = Schemas["ProductCard"];
export type ProductDetail = Schemas["ProductDetail"];
export type Variant = Schemas["Variant"];
export type AttributeValue = Schemas["AttributeValue"];

/** Server-side calls use API_URL (internal); the browser uses NEXT_PUBLIC_API_URL. */
export const api = createClient<paths>({
  baseUrl: process.env.API_URL ?? process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000",
});

export const clientHeaders = (lang: Locale) => ({ "Accept-Language": lang, "X-Client": "primzee-web/0.1.0" });
