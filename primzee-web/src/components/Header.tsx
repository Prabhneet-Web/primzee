"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Suspense, useEffect, useRef, useState, type ComponentProps, type CSSProperties, type MouseEvent } from "react";

import type { Dictionary } from "@/app/[lang]/dictionaries";
import type { Locale } from "@/lib/api";
import { money, t } from "@/lib/format";

import { useCommerce } from "./commerce";
import { useShop } from "./providers";
import { TryOnLink } from "./TryOn";
import { Icon } from "./ui";

export type Family = { value: string; label: string; hex: string; image: string };

type Props = {
  lang: Locale;
  d: Pick<Dictionary, "nav" | "common" | "footer" | "info">;
  strip: string[];
  categories: Shelf[]; // what the shop sells, first in every menu; empty while that's only Lenses
  families: Family[]; // the colour families staff keep in Admin › Colours and options: phone menu tiles, search
  links: NavItem[]; // staff-edited, after the colours
  linksEnd: NavItem[]; // staff-edited, before Try on and the icons
  tryOn?: { sku: string; href: string }; // a bestseller shade: the try-on opens there, else its page with a preview
  whatsapp: string; // a chat with the store, the message ready ("" hides it)
};
type NavItem = { label: string; href: string };
export type Shelf = NavItem & { image: string };

const iris = (hex: string) => ({ "--c": hex }) as CSSProperties;

/*
 * The URL is unknown while prerendering pages with runtime params (order numbers), so only these two small
 * links read it, each inside Suspense with a plain-link fallback; the rest of the header stays static.
 */
function Current({ href, ...props }: ComponentProps<typeof Link> & { href: string }) {
  const path = usePathname();
  // /shop/glasses/round is still Glasses; /shop is Lenses, not a page above the other categories.
  const under = !/\/shop$/.test(href) && path.startsWith(`${href}/`);
  return <Link href={href} aria-current={path === href ? "page" : under || undefined} {...props} />;
}
function NavLink(props: ComponentProps<typeof Link> & { href: string }) {
  return (
    <Suspense fallback={<Link {...props} />}>
      <Current {...props} />
    </Suspense>
  );
}

function Switch({ lang, ...props }: ComponentProps<"a"> & { lang: Locale }) {
  const href = usePathname().replace(/^\/(en|ar)(?=\/|$)/, `/${lang}`);
  return (
    <a
      {...props}
      lang={lang}
      href={href}
      onClick={(e) => {
        e.currentTarget.href = href + location.search + location.hash;
      }}
    />
  );
}
function LanguageLink(props: ComponentProps<"a"> & { lang: Locale }) {
  return (
    <Suspense fallback={<a {...props} href={`/${props.lang}`} />}>
      <Switch {...props} />
    </Suspense>
  );
}

export function Header({ lang, d, strip, categories, families, links, linksEnd, tryOn, whatsapp }: Props) {
  const router = useRouter();
  const { wishCount } = useShop();
  const { bag, openBag, wallet } = useCommerce();
  const bagCount = bag?.item_count ?? 0;
  const credit = wallet && Number(wallet.balance) > 0 ? money(wallet.balance, lang) : ""; // signed in with credit
  const [menu, setMenu] = useState(false);
  const [search, setSearch] = useState(false);
  const [bar, setBar] = useState({ hidden: false, scrolled: false });
  // With several categories they come first, and "All shades" goes: it's the same page as Lenses.
  const own = [...links, ...linksEnd].filter((l) => !categories.some((c) => c.href === l.href));
  const items = [...categories, ...own];
  const middle = Math.floor(items.length / 2); // All shades · Bestsellers · Try on · Offers · Gift cards · About
  const progress = useRef<HTMLSpanElement>(null);
  const menuButton = useRef<HTMLButtonElement>(null);
  const n = d.nav;
  const base = `/${lang}`;
  const other = lang === "en" ? "ar" : "en";

  // Following any header link (or opening the try-on) closes the menu and search.
  // ponytail: browser back/forward with the mobile menu open leaves it open; listen to popstate if it matters.
  // On bubble, not capture: React applies a capture-phase update before the link's own handler runs, so the menu
  // (and its links) were gone by then. Try on did a plain page load instead of opening, and every menu link reloaded.
  const closeOnLink = (e: MouseEvent) => {
    if (!(e.target as Element).closest("a[href],[data-vto-sku]")) return;
    setMenu(false);
    setSearch(false);
  };

  useEffect(() => {
    document.body.classList.toggle("locked", menu);
  }, [menu]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (menu) {
        setMenu(false);
        menuButton.current?.focus();
      } else setSearch(false);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [menu]);

  // Hide on scroll down past the hero, show on scroll up (the mockup's header behaviour) + reading progress.
  useEffect(() => {
    let last = scrollY,
      ticking = false;
    const update = () => {
      ticking = false;
      const y = scrollY,
        delta = y - last;
      last = y;
      setBar((b) => {
        const hidden = matchMedia("(prefers-reduced-motion: reduce)").matches
          ? false
          : y > 500 && delta > 2
            ? true
            : delta < -2 || y < 500
              ? false
              : b.hidden;
        const scrolled = y > 24;
        return hidden === b.hidden && scrolled === b.scrolled ? b : { hidden, scrolled };
      });
      const max = document.documentElement.scrollHeight - innerHeight;
      if (progress.current) progress.current.style.transform = `scaleX(${max > 0 ? Math.min(1, y / max) : 0})`;
    };
    const onScroll = () => {
      if (!ticking) {
        ticking = true;
        requestAnimationFrame(update);
      }
    };
    addEventListener("scroll", onScroll, { passive: true });
    return () => removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    document.body.classList.toggle("hdr-hidden", bar.hidden);
  }, [bar.hidden]);

  const submitSearch = (form: HTMLFormElement) => {
    const q = String(new FormData(form).get("q") ?? "").trim();
    // A search looks through everything the shop sells.
    router.push(`${base}/shop${q ? `${categories.length ? "/search" : ""}?q=${encodeURIComponent(q)}` : ""}`);
  };

  return (
    <>
      <a className="skip" href="#main">
        {d.common.skip}
      </a>
      {strip.length > 0 && (
        <div className="announce">
          <span>{strip[0]}</span>
          {strip[1] && (
            <>
              <i className="sep" aria-hidden="true" />
              <span className="hide-sm">{strip[1]}</span>
            </>
          )}
        </div>
      )}
      <header
        onClick={closeOnLink}
        className={`header on-dark${bar.hidden ? " is-hidden" : ""}${bar.scrolled ? " is-scrolled" : ""}`}
      >
        <div className="header__in">
          <div className="header__left">
            <button
              ref={menuButton}
              type="button"
              className="iconbtn menu-btn"
              aria-label={n.openMenu}
              aria-expanded={menu}
              onClick={() => setMenu(true)}
            >
              <Icon name="menu" size={22} />
            </button>
            <Link className="logo" href={base}>
              <span className="logo__w">Primzee</span>
              <span className="logo__s">{d.common.brandTagline}</span>
            </Link>
          </div>
          {/* Try on always sits in the middle of the menu, whatever links staff set (owner, 2026-11-22). */}
          <nav className="nav" aria-label={n.primary}>
            {items.slice(0, middle).map((l) => (
              <NavLink key={l.href} href={l.href}>
                {l.label}
              </NavLink>
            ))}
            {tryOn && (
              <TryOnLink sku={tryOn.sku} href={tryOn.href} className="nav__try">
                <span className="nav__try-t">{n.tryOn}</span>
              </TryOnLink>
            )}
            {items.slice(middle).map((l) => (
              <NavLink key={l.href} href={l.href}>
                {l.label}
              </NavLink>
            ))}
          </nav>
          <div className="header__right">
            <span className="header__secure">
              <Icon name="lock" size={16} /> {n.secureCheckout}
            </span>
            {tryOn && (
              // Phones and tablets, where the menu row folds away: the camera stays in the bar.
              <TryOnLink sku={tryOn.sku} href={tryOn.href} className="nav__try nav__try--bar">
                <span className="nav__try-t">{n.tryOn}</span>
              </TryOnLink>
            )}
            <LanguageLink className="nav__lang hide-md" lang={other} hrefLang={other} aria-label={n.languageLabel}>
              {n.language}
            </LanguageLink>
            <button
              type="button"
              className="iconbtn"
              aria-label={search ? n.closeSearch : n.search}
              aria-expanded={search}
              onClick={() => setSearch((s) => !s)}
            >
              <Icon name={search ? "close" : "search"} size={20} />
            </button>
            <Link
              className={`iconbtn hide-md${credit ? " iconbtn--wallet" : ""}`}
              href={credit ? `${base}/account?tab=wallet` : `${base}/account`}
              aria-label={credit ? t(n.accountWallet, { amount: credit }) : n.account}
            >
              <Icon name="user" size={20} />
              {credit && (
                <span className="walletchip price" aria-hidden="true">
                  {credit}
                </span>
              )}
            </Link>
            <Link
              className="iconbtn hide-md"
              href={`${base}/wishlist`}
              aria-label={t(n.wishlistCount, { n: wishCount })}
            >
              <Icon name="heart" size={20} />
              {wishCount > 0 && <span className="count">{wishCount}</span>}
            </Link>
            <button
              type="button"
              className="iconbtn"
              id="bag-btn"
              aria-label={t(n.bag, { n: bagCount })}
              onClick={openBag}
            >
              <Icon name="bag" size={20} />
              {bagCount > 0 && <span className="count">{bagCount}</span>}
            </button>
          </div>
        </div>
        {search && (
          <div className="search">
            <form
              className="search__form"
              role="search"
              onSubmit={(e) => {
                e.preventDefault();
                submitSearch(e.currentTarget);
              }}
            >
              <label className="sr-only" htmlFor="q">
                {categories.length ? n.searchAll : n.searchLabel}
              </label>
              <input
                id="q"
                name="q"
                type="search"
                placeholder={categories.length ? n.searchAll : n.searchPlaceholder}
                autoComplete="off"
                autoFocus
                enterKeyHint="search"
              />
              <button className="btn" type="submit">
                {n.search} <Icon name="arrow" size={16} />
              </button>
            </form>
            <div className="search__hints">
              <span className="eyebrow">{n.explore}</span>
              {categories.map((c) => (
                <Link key={c.href} className="chip" href={c.href}>
                  {c.label}
                </Link>
              ))}
              {!categories.length &&
                families.map((f) => (
                  <Link key={f.value} className="chip" href={`${base}/shop/${f.value}`}>
                    <i className="iris" style={iris(f.hex)} />
                    {f.label}
                  </Link>
                ))}
            </div>
          </div>
        )}
        <span className="progress" ref={progress} aria-hidden="true" />
      </header>
      {menu && (
        <div
          className="mmenu"
          data-lenis-prevent
          role="dialog"
          aria-modal="true"
          aria-label={n.menu}
          onClick={closeOnLink}
        >
          <div className="mmenu__top">
            <span className="logo">
              <span className="logo__w">Primzee</span>
              <span className="logo__s">{d.common.brandTagline}</span>
            </span>
            <button
              type="button"
              className="iconbtn"
              aria-label={n.closeMenu}
              autoFocus
              onClick={() => {
                setMenu(false);
                menuButton.current?.focus();
              }}
            >
              <Icon name="close" size={22} />
            </button>
          </div>
          <nav aria-label={n.mobile}>
            {categories.length > 0 && (
              <>
                <p className="eyebrow mmenu__label">{n.byCategory}</p>
                <div className="mcats">
                  {categories.map((c) => (
                    <Link key={c.href} className="mcat" href={c.href}>
                      <span className="mcat__img" aria-hidden="true">
                        {c.image && <Image src={c.image} alt="" width={160} height={160} sizes="72px" />}
                      </span>
                      {c.label} <Icon name="arrow" size={16} />
                    </Link>
                  ))}
                </div>
              </>
            )}
            <p className="eyebrow mmenu__label">{n.byColour}</p>
            <div className="mtiles">
              {families.map((f) => (
                <Link key={f.value} className="mtile" href={`${base}/shop/${f.value}`}>
                  <span className="mtile__img" style={iris(f.hex)} aria-hidden="true">
                    {f.image && <Image src={f.image} alt="" width={204} height={188} sizes="45vw" />}
                  </span>
                  {f.label}
                </Link>
              ))}
              <Link className="mtile mtile--all" href={`${base}/shop`}>
                {n.allShades} <Icon name="arrow" size={16} />
              </Link>
            </div>
            <div className="mmenu__links">
              {own
                .filter((l) => l.href !== `${base}/shop`)
                .map((l) => (
                  <Link key={l.href} href={l.href}>
                    {l.label} <Icon name="arrow" size={16} />
                  </Link>
                ))}
              {tryOn && (
                <TryOnLink sku={tryOn.sku} href={tryOn.href} className="mmenu__try">
                  {n.tryOn}
                </TryOnLink>
              )}
            </div>
          </nav>
          <div className="mmenu__foot">
            {credit && (
              <Link href={`${base}/account?tab=wallet`}>
                {n.wallet} <span className="price">{credit}</span> <Icon name="arrow" size={14} />
              </Link>
            )}
            <Link href={`${base}/account`}>
              {n.account} <Icon name="arrow" size={14} />
            </Link>
            <Link href={`${base}/wishlist`}>
              {n.wishlist} ({wishCount}) <Icon name="arrow" size={14} />
            </Link>
            <Link href={`${base}/account/orders`}>
              {n.orders} <Icon name="arrow" size={14} />
            </Link>
            <Link href={`${base}/track`}>
              {n.track} <Icon name="arrow" size={14} />
            </Link>
            <Link href={`${base}/help`}>
              {n.help} <Icon name="arrow" size={14} />
            </Link>
            {whatsapp && (
              <a href={whatsapp} target="_blank" rel="noopener noreferrer">
                {d.info.whatsapp} <Icon name="chat" size={14} />
              </a>
            )}
            <LanguageLink lang={other} hrefLang={other}>
              {n.language} <Icon name="globe" size={14} />
            </LanguageLink>
          </div>
        </div>
      )}
    </>
  );
}
