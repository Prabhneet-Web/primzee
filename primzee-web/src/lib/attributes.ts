import type { ProductCard, Schemas } from "./api";
import { t } from "./format";

/** Attribute helpers: the API is category-agnostic; lenses read these codes. */
export const attr = (attributes: Schemas["AttributeValue"][], code: string) =>
  attributes.find((a) => a.attribute_code === code);

export const familyOf = (variant: Schemas["Variant"]) => attr(variant.attributes, "color_family");

const WORN_FIRST = ["model", "eye_closeup", "packshot", "gallery"];

/** A version's photos, its own before ones that fit every version (with one version, that's all of them), worn before
 *  the product alone. Another version's only when there's nothing else (never an empty card). Lenses have their own views (ProductView). */
export function photosOf(product: ProductCard | Schemas["ProductDetail"], code: string) {
  const all = product.media.filter((m) => m.media_role !== "spin");
  const own = all.filter((m) => !m.variant_code || m.variant_code === code);
  return (own.length ? own : all).toSorted(
    (a, b) =>
      (product.variants.length > 1 && Number(!a.variant_code) - Number(!b.variant_code)) ||
      WORN_FIRST.indexOf(a.media_role) - WORN_FIRST.indexOf(b.media_role),
  );
}

/** What stands out about a product ("Round", "Full rim"), in the order Admin keeps them. */
export const highlightsOf = (product: ProductCard | Schemas["ProductDetail"]) =>
  product.highlights.flatMap((code) => attr(product.attributes, code)?.value_label ?? []);

/** An item detail's value as words: a lash pack says its pairs, the rest read as Admin has them. */
export const detailLabel = (
  words: { pair: string; pairs: string },
  code: string,
  v: { value: string; value_label: string },
) => (code !== "lash_pack" ? v.value_label : v.value === "1" ? words.pair : t(words.pairs, { n: v.value }));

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
