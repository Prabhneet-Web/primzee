import type { ProductCard, Schemas } from "./api";

/** Attribute helpers: the API is category-agnostic; lenses read these codes. */
export const attr = (attributes: Schemas["AttributeValue"][], code: string) =>
  attributes.find((a) => a.attribute_code === code);

export const familyOf = (variant: Schemas["Variant"]) => attr(variant.attributes, "color_family");

export type Shade = { code: string; label: string; hex: string; family: string; familyLabel: string };

/** Every shade (lens colour) with its family, derived from the products that carry it. */
export function shadesOf(products: ProductCard[]): Shade[] {
  const seen = new Map<string, Shade>();
  for (const product of products)
    for (const variant of product.variants) {
      const colour = attr(variant.attributes, "lens_color");
      const family = familyOf(variant);
      if (colour && family && !seen.has(colour.value))
        seen.set(colour.value, {
          code: colour.value,
          label: colour.value_label,
          hex: colour.color_hex,
          family: family.value,
          familyLabel: family.value_label,
        });
    }
  return [...seen.values()];
}

/** Where "Try on" goes: a bestseller shade the try-on has, or else the first bestseller's page with its preview. */
export function tryOnTarget(lang: string, bestsellers: ProductCard[]) {
  const product = bestsellers.find((p) => p.variants.some((v) => v.vto_available)) ?? bestsellers[0];
  const shade = product?.variants.find((v) => v.vto_available) ?? product?.variants[0];
  if (!product || !shade) return undefined;
  const sku = shade.variant_code;
  return { sku, href: `/${lang}/p/${product.product_slug}?shade=${encodeURIComponent(sku)}&view=preview` };
}
