import { getDictionary, getLocale } from "@/app/[lang]/dictionaries";
import { CopyCode } from "@/components/home/CopyCode";
import { Rich } from "@/components/ui";
import type { ProductCard } from "@/lib/api";
import { attr } from "@/lib/attributes";
import { getAppConfig, getCategories, getFilters, getProducts } from "@/lib/catalog";
import { pupilsOf } from "@/lib/eyes";
import { money, t } from "@/lib/format";

import { Band, type Photo } from "./Band";
import { leadOf } from "./state";

/** A photo of a face with where to look at it: between the eyes (x, y) and how far apart they are (d). One we have no
 *  measurements for gets the usual place. */
function lookAt(src?: string): Photo | undefined {
  if (!src) return undefined;
  const { left, right } = pupilsOf(src) ?? { left: { x: 0.38, y: 0.33 }, right: { x: 0.63, y: 0.33 } };
  return { src, x: (left.x + right.x) / 2, y: (left.y + right.y) / 2, d: right.x - left.x };
}

/** Somebody wearing one of these, in the list's own order; a frame staff marked as for women comes before the others. */
function wornIn(products: ProductCard[], code?: string, value?: string) {
  const people = products.flatMap((p) =>
    p.variants
      .filter((v) => !code || attr([...v.attributes, ...p.attributes], code)?.value === value)
      .flatMap((v) =>
        p.media.filter((m) => m.media_role === "model" && (m.variant_code || v.variant_code) === v.variant_code),
      )
      .map((m) => ({ src: m.media_url, first: attr(p.attributes, "frame_for")?.value === "women" })),
  );
  return lookAt((people.find((p) => p.first) ?? people[0])?.src);
}

/** The black band on top of everything under /shop, with all it may need: it stays while the pages below it change
 *  (shop/layout.tsx), so a choice shows at once and the next person takes over from the last. */
export async function ShopBand() {
  const [lang, d] = await Promise.all([getLocale(), getDictionary()]);
  const [config, categories, best, sale] = await Promise.all([
    getAppConfig(lang),
    getCategories(lang),
    getProducts(lang, { category: null, sort: "bestselling", page_size: 8 }),
    getProducts(lang, { category: null, on_sale: true, page_size: 8 }),
  ]);
  const shelves = await Promise.all(
    categories.map(async (c) => {
      const [{ attributes }, { results }, offers] = await Promise.all([
        getFilters(lang, c.category_slug),
        getProducts(lang, { category: c.category_slug }),
        getProducts(lang, { category: c.category_slug, on_sale: true, page_size: 1 }),
      ]);
      const lead = leadOf(attributes);
      return {
        category_slug: c.category_slug,
        category_name: c.category_name,
        description: c.description,
        kind: c.product_kind,
        filters: attributes.filter((f) => f === lead || f.attribute_code === "replacement_schedule"),
        onSale: offers.count > 0,
        photo: lookAt(c.image_url), // Admin's own picture of the category
        worn: Object.fromEntries(
          lead?.options.map((o) => [o.value, wornIn(results, lead.attribute_code, o.value) ?? lookAt(o.image_url)]) ??
            [],
        ),
      };
    }),
  );
  // The coupon chosen in Admin › Settings › Website, on the Offers page too.
  const offer = config.home_offer;
  const offerValue =
    offer?.promotion_type === "percentage"
      ? `${Number(offer.discount_value)}%`
      : money(offer?.discount_value ?? 0, lang);
  return (
    <Band
      lang={lang}
      d={d.shop}
      shelves={shelves}
      photos={{ bestsellers: wornIn(best.results), offers: wornIn(sale.results) }}
      offer={
        offer && (
          <div className="offerstrip">
            <p>
              <b>
                {offer.promotion_type === "free_shipping"
                  ? d.home.offerFreeDelivery
                  : t(d.home.offerBig, { value: offerValue })}
              </b>{" "}
              <Rich text={t(d.home.offerText, { code: offer.code })} />
            </p>
            <CopyCode
              code={offer.code}
              label={d.home.copyCode}
              copied={t(d.home.codeCopied, { code: offer.code })}
              fallback={t(d.home.codeUse, { code: offer.code })}
            />
          </div>
        )
      }
    />
  );
}
