import { Suspense } from "react";

import { getLocale } from "@/app/[lang]/dictionaries";
import { ShopBand } from "@/components/shop/ShopBand";
import { ToTop } from "@/components/shop/ToTop";
import { Skeleton } from "@/components/Skeleton";

/** Everything under /shop is one place: the band stays, and the products on screen stay too until the next ones are
 *  here (this one Suspense, instead of one in each page, is what keeps them). */
export default async function ShopLayout({ children }: LayoutProps<"/[lang]/shop">) {
  return (
    <>
      <Suspense fallback={<section className="shophead on-dark" aria-hidden />}>
        <ShopBand />
      </Suspense>
      <Suspense
        fallback={
          // Same height as the toolbar and a screen of products: the footer never shows then jumps away (CLS).
          <div className="shoplist">
            <ToTop />
            <div className="shopbar" aria-hidden="true">
              <div className="wrap shopbar__in" />
            </div>
            <div className="wrap section-sm grid--wait">
              <Skeleton shape="grid" lang={await getLocale()} />
            </div>
          </div>
        }
      >
        {children}
      </Suspense>
    </>
  );
}
