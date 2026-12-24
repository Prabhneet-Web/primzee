import type { Metadata, Viewport } from "next";
import { Almarai, Amiri, Manrope, Playfair_Display } from "next/font/google";

import { CommerceProvider } from "@/components/commerce";
import { CookieBanner } from "@/components/CookieBanner";
import { Footer } from "@/components/Footer";
import { Header } from "@/components/Header";
import { Logo } from "@/components/Logo";
import { Motion } from "@/components/Motion";
import { ShopProvider } from "@/components/providers";
import { Visit } from "@/components/Track";
import { TryOn } from "@/components/TryOn";
import { tryOnTarget } from "@/lib/attributes";
import { getAppConfig, getBanners, getFilters, getPages, getProducts, getShelves, getYear } from "@/lib/catalog";
import { t, whatsappLink } from "@/lib/format";
import { siteLinks } from "@/lib/links";

import "../globals.css";
import { getDictionary, getLocale, LOCALES } from "./dictionaries";

const playfair = Playfair_Display({
  subsets: ["latin"],
  style: ["normal", "italic"],
  variable: "--font-playfair",
  display: "swap",
});
const manrope = Manrope({ subsets: ["latin"], variable: "--font-manrope", display: "swap" });
const amiri = Amiri({
  subsets: ["arabic"],
  weight: ["400", "700"],
  variable: "--font-amiri",
  display: "swap",
  preload: false,
});
const almarai = Almarai({
  subsets: ["arabic"],
  weight: ["300", "400", "700", "800"],
  variable: "--font-almarai",
  display: "swap",
  preload: false,
});

export function generateStaticParams() {
  return LOCALES.map((lang) => ({ lang }));
}

export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#0A0A0B" };

export async function generateMetadata(): Promise<Metadata> {
  const d = await getDictionary();
  const lang = await getLocale();
  return {
    metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL ?? "https://primzee.com"),
    title: { default: d.meta.title, template: "%s | PRIMZEE" },
    description: d.meta.description,
    openGraph: { siteName: "PRIMZEE", locale: lang === "ar" ? "ar_QA" : "en_QA", type: "website" },
  };
}

// Runs before first paint: reveal styles only apply when JS is on, and the intro plays once per session.
// Failsafe: if the app hasn't hydrated within 3s (blocked or failed JS), drop .js so every reveal shows.
// In those 3s a tap on a Try on that doesn't work yet is kept for it (TryOnLink says when it does); after them it follows
// its link. Caught on the way down: React stops a click on a part it hasn't taken over yet, but not the link itself.
const PRE_PAINT = `(function(d){var h=d.documentElement;h.classList.add('js');if(!d.startViewTransition)h.classList.add('no-vt');
var early=true;
d.addEventListener('click',function(e){var a=early&&e.target.closest('[data-try-on=""]');if(a){e.preventDefault();e.stopPropagation();window.tryOnTap=a}},true);
setTimeout(function(){early=false;if(!h.classList.contains('hydrated'))h.classList.remove('js');if(window.tryOnTap)location=window.tryOnTap.href},3000);
try{if(sessionStorage.getItem('primzee-intro')||matchMedia('(prefers-reduced-motion: reduce)').matches)h.classList.add('intro-seen')}catch(e){h.classList.add('intro-seen')}})(document)`;

export default async function RootLayout({ children }: LayoutProps<"/[lang]">) {
  const lang = await getLocale();
  const d = await getDictionary();
  const [strip, filters, featured, config, pages, year, shelves] = await Promise.all([
    getBanners(lang, "home_strip"),
    getFilters(lang),
    getProducts(lang, { sort: "bestselling", page_size: 4 }),
    getAppConfig(lang),
    getPages(lang),
    getYear(),
    getShelves(lang),
  ]);
  const options = (code: string) => filters.attributes.find((a) => a.attribute_code === code)?.options ?? [];
  const families = options("color_family").map((o) => ({
    value: o.value,
    label: o.value_label,
    hex: o.color_hex,
    image: o.image_url,
  }));
  // Daily, monthly…: the wear options staff keep in Admin › Colours and options.
  const wears = options("replacement_schedule").map((o) => ({ value: o.value, label: o.value_label }));

  return (
    <html
      lang={lang}
      dir={lang === "ar" ? "rtl" : "ltr"}
      data-scroll-behavior="smooth" // Next turns the CSS smooth scroll off while it moves a new page to the top
      suppressHydrationWarning
      className={`${playfair.variable} ${manrope.variable} ${amiri.variable} ${almarai.variable}`}
    >
      <body>
        <script dangerouslySetInnerHTML={{ __html: PRE_PAINT }} />
        <ShopProvider lang={lang} strings={{ ...d.toast, ...d.compare }}>
          <CommerceProvider
            lang={lang}
            d={d.bag}
            signIn={{
              google: config.sign_in.google && Boolean(process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID),
              apple: config.sign_in.apple && Boolean(process.env.NEXT_PUBLIC_APPLE_CLIENT_ID),
              whatsapp: config.sign_in.whatsapp,
            }}
            channels={config.message_channels}
            reorderDays={config.reorder_intervals}
            reminderDays={config.reminder_intervals}
          >
            <div id="site">
              <Header
                lang={lang}
                d={d}
                strip={strip.map((b) => b.banner_title)}
                categories={shelves}
                families={families}
                links={siteLinks(lang, config.header_links)}
                linksEnd={siteLinks(lang, config.header_links_end)}
                tryOn={tryOnTarget(lang, featured.results)}
                whatsapp={whatsappLink(config.support_whatsapp, t(d.common.whatsappHello))}
              />
              <main id="main" tabIndex={-1}>
                {children}
              </main>
              <Footer
                lang={lang}
                d={d}
                categories={shelves}
                families={families}
                wears={wears}
                links={siteLinks(lang, config.footer_links)}
                pages={pages}
                licence={config.licence_number}
                newsletter={config.message_channels.includes("email")}
                company={config.company}
                year={year}
              />
            </div>
            <CookieBanner d={d.cookies} privacyHref={`/${lang}/privacy#cookies`} />
            <TryOn lang={lang} clientCode={config.vto.client_code} d={d} />
            <Visit />
          </CommerceProvider>
        </ShopProvider>
        <div id="intro" className="intro on-dark" aria-hidden="true">
          <div>
            <div className="intro__word">
              <span>
                <Logo />
              </span>
            </div>
            <span className="intro__bar">
              <i />
            </span>
            <p className="intro__sub">{d.common.brandTagline}</p>
          </div>
        </div>
        <div id="cursor" className="cursor" aria-hidden="true">
          <span>{d.common.view}</span>
        </div>
        <Motion viewLabel={d.common.view} />
      </body>
    </html>
  );
}
