"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Suspense,
  useEffect,
  useRef,
  useState,
  type ComponentProps,
  type CSSProperties,
  type MouseEvent,
  type SyntheticEvent,
} from "react";

import type { Dictionary } from "@/app/[lang]/dictionaries";
import type { Locale, Schemas } from "@/lib/api";
import { irisOf } from "@/lib/eyes";
import { money, t } from "@/lib/format";

import { useCommerce } from "./commerce";
import { Ink } from "./ink";
import { Logo } from "./Logo";
import { useShop } from "./providers";
import { ShowCurrent } from "./ShowCurrent";
import { VIEWS } from "./shop/state";
import { TryOnLink } from "./TryOn";
import { Face, Icon } from "./ui";

export type Family = { value: string; label: string; hex: string; image: string };

type Props = {
  lang: Locale;
  d: Pick<Dictionary, "nav" | "common" | "footer" | "info">;
  strip: string[];
  categories: Shelf[]; // what the shop sells, first in every menu; empty while that's only Lenses
  families: Family[]; // the colour families staff keep in Admin › Colours and options: phone menu, search
  links: NavItem[]; // staff-edited, after the colours
  linksEnd: NavItem[]; // staff-edited, before Try on and the icons
  tryOn?: { sku: string; href: string }; // a bestseller shade: the try-on opens there, else its page with a preview
  whatsapp: string; // a chat with the store, the message ready ("" hides it)
};
type NavItem = { label: string; href: string };
export type Shelf = NavItem & { image: string; kind: Schemas["CategoryTree"]["product_kind"]; note?: string };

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

/** The picture beside a category in the phone menu, its middle on the middle of the opening: her eyes, or for Lenses one
 *  iris (`eye`, a colour family's photo). It opens once it's here. */
function Gaze({ shelf, eye }: { shelf: Shelf; eye?: string }) {
  const props = {
    sizes: "(min-width: 600px) 340px, 60vw",
    onLoad: (e: SyntheticEvent<HTMLImageElement>) => (e.currentTarget.parentElement!.dataset.in = ""),
  };
  if (eye) {
    const { x, y, r } = irisOf(eye);
    const place = { "--w": 0.2 / r, "--x": x, "--y": y } as CSSProperties;
    return <Image {...props} className="face" src={eye} alt="" width={640} height={640} style={place} />;
  }
  return shelf.image && <Face {...props} src={shelf.image} span={shelf.kind === "glasses" ? 0.28 : 0.36} />;
}

export function Header({ lang, d, strip, categories, families, links, linksEnd, tryOn, whatsapp }: Props) {
  const router = useRouter();
  const { wishCount } = useShop();
  const { bag, openBag, wallet } = useCommerce();
  const bagCount = bag?.item_count ?? 0;
  const credit = wallet && Number(wallet.balance) > 0 ? money(wallet.balance, lang) : ""; // signed in with credit
  const [menu, setMenu] = useState<number | null>(null); // open: where its button stands, so the X lands right on it
  const [search, setSearch] = useState(false);
  const [bar, setBar] = useState({ hidden: false, scrolled: false });
  // With several categories they come first, and "All shades" goes: it's the same page as Lenses.
  const own = [...links, ...linksEnd].filter((l) => !categories.some((c) => c.href === l.href));
  const items = [...categories, ...own];
  // Lenses · Glasses · Eyelashes · Try on · Bestsellers · Offers…; with only Lenses, Try on sits in the middle.
  const middle = categories.length || Math.floor(items.length / 2);
  const header = useRef<HTMLElement>(null);
  const drawer = useRef<HTMLDialogElement>(null);
  const n = d.nav;
  const base = `/${lang}`;
  const other = lang === "en" ? "ar" : "en";
  // /shop is Lenses: any address under it that isn't a view or another category (a colour, daily…). While only Lenses
  // sell it's "All shades", which none of those pages is.
  const shop = `${base}/shop`;
  const notLenses = categories.length
    ? [...categories.slice(1).map((c) => c.href), ...VIEWS.map((v) => `${shop}/${v}`)]
    : [shop];
  // The phone menu's first picture is a real iris, one of the shop's own shades; violet, the plum's neighbour, if it's there.
  const eye = (families.find((f) => f.value === "violet" && f.image) ?? families.find((f) => f.image))?.image;
  const allShades: Shelf = { label: n.allShades, href: shop, image: "", kind: "lenses" };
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

  // Following any header link (or opening the try-on) closes the search.
  // On bubble, not capture: React applies a capture-phase update before the link's own handler runs, so the menu
  // (and its links) were gone by then. Try on did a plain page load instead of opening, and every menu link reloaded.
  const closeOnLink = (e: MouseEvent) => {
    if (!(e.target as Element).closest("a[href],[data-vto-sku]")) return;
    setSearch(false);
  };

  // The browser's own dialog, over everything: focus stays inside, Escape closes it, focus goes back to the button. The
  // phone's Back closes it too: the page under it has changed.
  useEffect(() => {
    const dialog = drawer.current;
    if (menu === null || !dialog) return;
    const close = () => dialog.close();
    dialog.showModal();
    addEventListener("popstate", close);
    return () => {
      removeEventListener("popstate", close);
      close();
    };
  }, [menu]);

  useEffect(() => {
    if (!search) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setSearch(false);
      header.current?.querySelector<HTMLElement>(".header__search")?.focus();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [search]);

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
              type="button"
              className="iconbtn menu-btn"
              aria-label={n.openMenu}
              aria-expanded={menu !== null}
              onClick={(e) => {
                e.currentTarget.focus(); // Safari gives a tapped button no focus, so the dialog couldn't give it back
                setSearch(false);
                setMenu(e.currentTarget.getBoundingClientRect().top);
              }}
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
      <dialog
        className="mmenu on-dark"
        data-lenis-prevent=""
        ref={drawer}
        aria-label={n.menu}
        onClose={() => setMenu(null)}
        // On the way down, before the link's own click: the try-on opens over a closed menu, and keeps the focus.
        // The menu's content stays until the dialog says it's closed. A click beside it (tablets) lands on the dialog.
        onClickCapture={(e) =>
          (e.target === drawer.current || (e.target as Element).closest("a[href]")) && drawer.current?.close()
        }
      >
        {menu !== null && (
          // The dialog's focus starts here, not on the X: Safari would draw its ring round it after a tap
          <div className="mmenu__in" tabIndex={-1}>
            <div className="mmenu__top" style={{ "--top": `${menu}px` } as CSSProperties}>
              <button
                type="button"
                className="iconbtn"
                aria-label={n.closeMenu}
                onClick={() => drawer.current?.close()}
              >
                <Icon name="close" size={22} />
              </button>
              <Link className="mmenu__logo" href={base}>
                <Logo bar />
              </Link>
              <LanguageLink className="mmenu__lang" lang={other} hrefLang={other} aria-label={n.languageLabel}>
                {n.language}
              </LanguageLink>
            </div>
            <nav className="gazes" aria-label={n.byCategory}>
              {(categories.length ? categories : [allShades]).map((c, i) => (
                <NavLink
                  key={c.href}
                  className="gaze"
                  style={{ "--i": i } as CSSProperties}
                  href={c.href}
                  not={c.href === shop ? notLenses : undefined}
                >
                  <span className="gaze__pic">
                    <span className="lids">
                      <Gaze shelf={c} eye={c.kind === "lenses" ? eye : undefined} />
                    </span>
                  </span>
                  <span className="gaze__name">{c.label}</span>
                  {c.note && <span className="gaze__note">{c.note}</span>}
                </NavLink>
              ))}
            </nav>
            {!categories.length && (
              <nav className="mtiles" aria-label={n.byColour}>
                {families.map((f) => (
                  <Link key={f.value} href={`${shop}/${f.value}`}>
                    <span className="mtiles__pic" style={iris(f.hex)}>
                      {f.image && <Image src={f.image} alt="" width={160} height={160} sizes="140px" />}
                    </span>
                    {f.label}
                  </Link>
                ))}
              </nav>
            )}
            {tryOn && (
              <TryOnLink sku={tryOn.sku} href={tryOn.href} className="gaze gaze--try">
                <span className="gaze__pic">
                  <span className="lids" data-in="" />
                </span>
                <span className="gaze__name">{n.tryOn}</span>
                <span className="gaze__note">{n.tryOnNote}</span>
              </TryOnLink>
            )}
            <nav className="mmenu__links" aria-label={n.mobile}>
              {own.filter((l) => l.href !== shop).map(menuLink)}
            </nav>
            <div className="mmenu__links mmenu__you">
              <Link
                href={credit ? `${base}/account?tab=wallet` : `${base}/account`}
                aria-label={credit ? t(n.accountWallet, { amount: credit }) : undefined}
              >
                <Icon name="user" size={20} />
                <span>
                  {n.account} {credit && <small className="price">{credit}</small>}
                </span>
              </Link>
              <Link href={`${base}/wishlist`} aria-label={t(n.wishlistCount, { n: wishCount })}>
                <Icon name="heart" size={20} />
                <span>
                  {n.wishlist} {wishCount > 0 && <small>{wishCount}</small>}
                </span>
              </Link>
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
      </dialog>
    </>
  );
}
