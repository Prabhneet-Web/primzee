import Link from "next/link";
import { notFound } from "next/navigation";

import { getDictionary, getLocale } from "@/app/[lang]/dictionaries";
import { Reveals } from "@/components/Motion";
import { ProductGrid } from "@/components/ProductGrid";
import { CountOnce } from "@/components/Track";
import { EmptyState, Icon } from "@/components/ui";
import { getOffMessage, getProducts } from "@/lib/catalog";

/** An address the shop has nothing for now. Its category is switched off in Admin: says so, with what is sold instead,
 *  and counts the visit (Admin › Categories shows the demand). Anything else: the 404 page. */
export async function NotSold({ where }: { where: { category: string } | { product: string } }) {
  const [lang, d] = await Promise.all([getLocale(), getDictionary()]);
  const message = await getOffMessage(lang, where);
  if (!message) notFound();
  const { results } = await getProducts(lang, { category: null, sort: "bestselling", page_size: 4 });
  return (
    <>
      <div className="wrap section-sm section-top">
        <CountOnce event="category_off" {...where} />
        <EmptyState
          as="h1"
          eyebrow={d.notSold.eyebrow}
          title={message}
          text={d.notSold.text}
          action={
            <Link className="btn btn--ghost" href={`/${lang}/shop`}>
              {d.notSold.cta} <Icon name="arrow" size={16} />
            </Link>
          }
        />
      </div>
      <div className="wrap section-sm">
        <div className="grid">
          <ProductGrid products={results} d={d} />
        </div>
      </div>
      <Reveals />
    </>
  );
}
