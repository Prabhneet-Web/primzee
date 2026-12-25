"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Suspense, useEffect, useRef, useState, type ComponentProps, type CSSProperties, type MouseEvent } from "react";

import type { Dictionary } from "@/app/[lang]/dictionaries";
import type { Locale } from "@/lib/api";
import { money, t } from "@/lib/format";

import { useCommerce } from "./commerce";
import { Ink } from "./ink";
import { Logo } from "./Logo";
import { useShop } from "./providers";
import { Rounds } from "./Rounds";
import { ShowCurrent } from "./ShowCurrent";
import { VIEWS } from "./shop/state";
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
type NavLinkProps = ComponentProps<typeof Link> & { href: string; not?: string[] };
function Current({ href, not = [], ...props }: NavLinkProps) {
  const path = usePathname();
  // /shop/glasses/round is still Glasses, and /shop/brown is Lenses (/shop), unless the address belongs to another link.
  const under = path.startsWith(`${href}/`) && !not.some((other) => `${path}/`.startsWith(`${other}/`));
  const [near, setNear] = useState(false); // the mouse is on it, or a finger: its page is fetched before the click
  return (
    <Link
      href={href}
      aria-current={path === href ? "page" : under || undefined}
      prefetch={near || "auto"}
      onPointerEnter={() => setNear(true)}
      {...props}
    />
  );
}
function NavLink({ not, ...props }: NavLinkProps) {
  return (
    <Suspense fallback={<Link {...props} />}>
      <Current not={not} {...props} />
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
  // Lenses · Glasses · Eyelashes · Try on · Bestsellers · Offers…; with only Lenses, Try on sits in the middle.
  const middle = categories.length || Math.floor(items.length / 2);
  const header = useRef<HTMLElement>(null);
  const menuButton = useRef<HTMLButtonElement>(null);
  const n = d.nav;
  const base = `/${lang}`;
  const other = lang === "en" ? "ar" : "en";
  // /shop is Lenses: any address under it that isn't a view or another category (a colour, daily…). While only Lenses
  // sell it's "All shades", which none of those pages is.
  const shop = `${base}/shop`;
  const notLenses = categories.length
    ? [...categories.slice(1).map((c) => c.href), ...VIEWS.map((v) => `${shop}/${v}`)]
    : [shop];
  const menuLink = (l: NavItem) => (
    <NavLink
      key={l.href}
      href={l.href}
      not={l.href === shop ? notLenses : undefined}
      className={categories.some((c) => c.href === l.href) ? "is-cat" : undefined}
    >
      {l.label}
    </NavLink>
  );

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
      } else if (search) {
        setSearch(false);
        header.current?.querySelector<HTMLElement>(".header__search")?.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [menu, search]);

  // It leaves as you read down and is back at the first move up. It stays at the top of the page, while the menu or
  // search is open and while the keyboard is in it; always with reduced motion.
  useEffect(() => {
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    let last = scrollY,
      run = 0; // how far in one direction: a finger's small wobble doesn't count
    const onScroll = () => {
      const y = scrollY,
        delta = y - last;
      last = y;
      run = Math.sign(delta) === Math.sign(run) ? run + delta : delta;
      const stay = still || y < 160 || run < -8 || header.current?.querySelector(":focus-visible,[aria-expanded=true]");
      setBar((b) => {
        const hidden = stay ? false : run > 14 || b.hidden;
        const scrolled = y > 24;
        return hidden === b.hidden && scrolled === b.scrolled ? b : { hidden, scrolled };
      });
    };
    addEventListener("scroll", onScroll, { passive: true });
    return () => removeEventListener("scroll", onScroll);
  }, []);

  // The ink in every button opens from where the mouse comes in or the finger lands, and leaves where the mouse left.
  useEffect(() => {
    const at = (e: PointerEvent) => {
      const btn = e.target instanceof Element && e.target.closest<HTMLElement>(".btn");
      if (!btn || (e.type !== "pointerdown" && e.relatedTarget instanceof Node && btn.contains(e.relatedTarget)))
        return;
      const box = btn.getBoundingClientRect();
      btn.style.setProperty("--px", `${e.clientX - box.left}px`);
      btn.style.setProperty("--py", `${e.clientY - box.top}px`);
    };
    const when = ["pointerover", "pointerout", "pointerdown"] as const;
    when.forEach((type) => document.addEventListener(type, at, { passive: true }));
    document.ontouchstart = () => {}; // iPhones show :active only on a page that listens for touches
    return () => when.forEach((type) => document.removeEventListener(type, at));
  }, []);

  useEffect(() => {
    document.body.classList.toggle("hdr-hidden", bar.hidden);
  }, [bar.hidden]);

  const submitSearch = (form: HTMLFormElement) => {
    const q = String(new FormData(form).get("q") ?? "").trim();
    // A search looks through everything the shop sells.
    router.push(`${base}/shop${q ? `${categories.length ? "/search" : ""}?q=${encodeURIComponent(q)}` : ""}`);
    document.getElementById("main")?.focus({ preventScroll: true }); // the search closes (onBlur): it lies over the results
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
        ref={header}
        onClick={closeOnLink}
        onFocus={(e) => e.target.matches(":focus-visible") && setBar((b) => ({ ...b, hidden: false }))}
        onBlur={(e) => e.relatedTarget && !e.currentTarget.contains(e.relatedTarget) && setSearch(false)}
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
            <Link className="header__logo" href={base}>
              <Logo bar />
            </Link>
          </div>
          {/* Try on follows the categories; with only Lenses it sits in the middle of the menu (owner, 2026-11-22). */}
          <nav className="nav" aria-label={n.primary}>
            {items.slice(0, middle).map(menuLink)}
            {tryOn && (
              <TryOnLink sku={tryOn.sku} href={tryOn.href} className="nav__try">
                <span className="nav__try-t">{n.tryOn}</span>
              </TryOnLink>
            )}
            {items.slice(middle).map(menuLink)}
            <Ink />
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
              className="iconbtn header__search"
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
            {/* On phones the same words stand in the row right under it. */}
            <div className={`search__hints${categories.length ? " hide-md" : ""}`}>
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
      </header>
      {categories.length > 0 && (
        // Where the menu row folds away (phones, tablets, small laptops): the same links, one tap away.
        <nav className="catrow on-dark" aria-label={n.primary}>
          <div className="catrow__in">
            {items.map(menuLink)}
            <Suspense>
              <ShowCurrent />
            </Suspense>
            <Ink />
          </div>
        </nav>
      )}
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
            <Logo tone="black" />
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
          {categories.length > 0 ? (
            <Rounds categories={categories} label={n.byCategory} />
          ) : (
            <>
              <p className="eyebrow mmenu__label">{n.byColour}</p>
              <div className="mtiles">
                {families.map((f) => (
                  <Link key={f.value} className="mtile" href={`${base}/shop/${f.value}`}>
                    <span className="mtile__img" style={iris(f.hex)} aria-hidden="true">
                      {f.image && <Image src={f.image} alt="" width={204} height={188} sizes="90px" />}
                    </span>
                    {f.label}
                  </Link>
                ))}
                <Link className="mtile mtile--all" href={`${base}/shop`}>
                  {n.allShades} <Icon name="arrow" size={16} />
                </Link>
              </div>
            </>
          )}
          <nav className="mmenu__links" aria-label={n.mobile}>
            {own
              .filter((l) => l.href !== `${base}/shop`)
              .map((l) => (
                <Link key={l.href} href={l.href}>
                  {l.label}
                </Link>
              ))}
            {tryOn && (
              <TryOnLink sku={tryOn.sku} href={tryOn.href} className="mmenu__try">
                {n.tryOn}
              </TryOnLink>
            )}
          </nav>
          <div className="mmenu__quick">
            <Link
              href={credit ? `${base}/account?tab=wallet` : `${base}/account`}
              aria-label={credit ? t(n.accountWallet, { amount: credit }) : undefined}
            >
              <Icon name="user" size={20} />
              <span>
                {n.account}
                {credit && <small className="price">{credit}</small>}
              </span>
            </Link>
            <Link href={`${base}/wishlist`} aria-label={t(n.wishlistCount, { n: wishCount })}>
              <Icon name="heart" size={20} /> {n.wishlist}
              {wishCount > 0 && <span className="count">{wishCount}</span>}
            </Link>
            <LanguageLink lang={other} hrefLang={other} aria-label={n.languageLabel}>
              <Icon name="globe" size={20} /> {n.language}
            </LanguageLink>
          </div>
          <div className="mmenu__foot">
            <Link href={`${base}/account?tab=orders`}>{n.orders}</Link>
            <Link href={`${base}/track`}>{n.track}</Link>
            <Link href={`${base}/help`}>{n.help}</Link>
            {whatsapp && (
              <a href={whatsapp} target="_blank" rel="noopener noreferrer">
                {d.info.whatsapp}
              </a>
            )}
          </div>
        </div>
      )}
    </>
  );
}
