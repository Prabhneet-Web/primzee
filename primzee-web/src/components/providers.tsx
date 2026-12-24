"use client";

import Link from "next/link";
import {
  createContext,
  use,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";

import type { Locale } from "@/lib/api";
import { referral } from "@/lib/client";
import { t } from "@/lib/format";

import { ItemPic } from "./illustrations";
import { Icon } from "./ui";

type CompareItem = { slug: string; hex: string; kind?: string; image?: string }; // no kind: kept before glasses (lenses)
type Strings = {
  saved: string;
  removed: string;
  limit: string;
  sameKind: string;
  wait: string;
  tray: string;
  trayTitle: string;
  traySelected: string;
  trayClear: string;
};

type Shop = {
  lang: Locale;
  /** A short note; with `action`, a button on it (Undo) and a little longer to reach it. */
  toast: (message: string, action?: { label: string; run: () => void }) => void;
  /** "One moment…" and a spinner until the next toast (`toast("")`: nothing more to say), 20 s at most. */
  wait: () => void;
  wished: (variantCode: string) => boolean;
  toggleWish: (variantCode: string) => void;
  wishCount: number;
  wishList: string[];
  replaceWish: (codes: string[]) => void;
  compare: CompareItem[];
  toggleCompare: (item: CompareItem) => void;
  recent: string[];
  viewed: (slug: string) => void;
  clearRecent: () => void;
};

const ShopContext = createContext<Shop | null>(null);

export function useShop(): Shop {
  const shop = use(ShopContext);
  if (!shop) throw new Error("useShop outside <ShopProvider>");
  return shop;
}

/**
 * Per-browser conveniences (wishlist before sign-in, compare picks) in localStorage, read with
 * useSyncExternalStore: the server snapshot is empty, so hydration matches and the stored value applies right
 * after; other tabs stay in sync. If storage is blocked (private mode), values live in memory for the visit.
 */
const memory = new Map<string, string>();

function readRaw(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return memory.get(key) ?? null;
  }
}

function useStored<T>(key: string, fallback: T): [T, (value: T) => void] {
  const subscribe = useCallback(
    (onChange: () => void) => {
      const handler = (e: Event) => {
        if (!(e instanceof StorageEvent) || e.key === key) onChange();
      };
      addEventListener("storage", handler);
      addEventListener("primzee-store", handler);
      return () => {
        removeEventListener("storage", handler);
        removeEventListener("primzee-store", handler);
      };
    },
    [key],
  );
  const raw = useSyncExternalStore(
    subscribe,
    () => readRaw(key),
    () => null,
  );
  const value = useMemo(() => {
    try {
      return raw ? (JSON.parse(raw) as T) : fallback;
    } catch {
      return fallback;
    }
  }, [raw, fallback]);
  const set = useCallback(
    (next: T) => {
      const text = JSON.stringify(next);
      try {
        localStorage.setItem(key, text);
      } catch {
        memory.set(key, text);
      }
      dispatchEvent(new Event("primzee-store"));
    },
    [key],
  );
  return [value, set];
}

const NONE: never[] = [];

export function ShopProvider({ lang, strings, children }: { lang: Locale; strings: Strings; children: ReactNode }) {
  const [wish, setWish] = useStored<string[]>("primzee-wish", NONE);
  const [compare, setCompare] = useStored<CompareItem[]>("primzee-compare", NONE);
  const [recent, setRecent] = useStored<string[]>("primzee-recent", NONE); // product slugs, newest first
  const [message, setMessage] = useState("");
  const [action, setAction] = useState<{ label: string; run: () => void } | "wait" | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(() => {
    document.body.classList.toggle("has-tray", compare.length > 0);
  }, [compare.length]);

  useEffect(() => {
    const ref = new URLSearchParams(location.search).get("ref"); // a friend's shared link
    if (ref && /^[A-Za-z0-9]{4,30}$/.test(ref)) referral.keep(ref);
  }, []);

  const toast = useCallback((text: string, act?: { label: string; run: () => void }) => {
    setMessage(text);
    setAction(act ?? null);
    clearTimeout(timer.current);
    // Two sentences need longer than two words: some 14 letters a second.
    timer.current = setTimeout(() => setMessage(""), act ? 6000 : Math.max(3500, text.length * 70));
  }, []);

  const wait = useCallback(() => {
    clearTimeout(timer.current);
    setMessage(strings.wait);
    setAction("wait");
    // The page it waited for never came (they went elsewhere). An add with no answer takes up to 20 s: 15, then 5 to
    // look in the bag.
    timer.current = setTimeout(() => setMessage(""), 20_000);
  }, [strings.wait]);

  const toggleWish = useCallback(
    (code: string) => {
      const had = wish.includes(code);
      const next = had ? wish.filter((c) => c !== code) : [...wish, code];
      setWish(next);
      toast(had ? strings.removed : strings.saved);
    },
    [wish, setWish, toast, strings.removed, strings.saved],
  );

  const toggleCompare = useCallback(
    (item: CompareItem) => {
      const had = compare.some((c) => c.slug === item.slug);
      if (!had && compare.length >= 2) return toast(strings.limit);
      if (!had && compare.some((c) => (c.kind ?? "lenses") !== (item.kind ?? "lenses"))) return toast(strings.sameKind);
      const next = had ? compare.filter((c) => c.slug !== item.slug) : [...compare, item];
      setCompare(next);
    },
    [compare, setCompare, toast, strings.limit, strings.sameKind],
  );

  const viewed = useCallback(
    (slug: string) => {
      if (recent[0] !== slug) setRecent([slug, ...recent.filter((s) => s !== slug)].slice(0, 12));
    },
    [recent, setRecent],
  );

  const value = useMemo<Shop>(
    () => ({
      lang,
      toast,
      wait,
      wished: (c) => wish.includes(c),
      toggleWish,
      wishCount: wish.length,
      wishList: wish,
      replaceWish: setWish,
      compare,
      toggleCompare,
      recent,
      viewed,
      clearRecent: () => setRecent([]),
    }),
    [lang, toast, wait, wish, setWish, toggleWish, compare, toggleCompare, recent, viewed, setRecent],
  );

  return (
    <ShopContext value={value}>
      {children}
      {compare.length > 0 && (
        <div className="tray" id="tray" role="region" aria-label={strings.tray}>
          <div className="tray__thumbs">
            {compare.map((c) => (
              <span className="tray__lens" key={c.slug}>
                <ItemPic {...c} />
              </span>
            ))}
            {compare.length < 2 && <span className="tray__slot" aria-hidden="true" />}
          </div>
          <p className="tray__txt">
            <b>{strings.trayTitle}</b>
            {t(strings.traySelected, { n: compare.length })}
          </p>
          <button type="button" className="textbtn" onClick={() => setCompare([])}>
            {strings.trayClear}
          </button>
          {compare.length === 2 ? (
            <Link className="btn" href={`/${lang}/compare?p=${compare.map((c) => c.slug).join(",")}`}>
              {strings.trayTitle}
            </Link>
          ) : (
            <button type="button" className="btn" disabled>
              {strings.trayTitle}
            </button>
          )}
        </div>
      )}
      <div className={`toast${message ? " show" : ""}`} role="status" aria-live="polite">
        {message && (
          <>
            {action === "wait" ? <i className="toast__wait" aria-hidden="true" /> : <Icon name="check" size={16} />}
            <span>{message}</span>
            {action && action !== "wait" && (
              <button
                type="button"
                className="toast__act"
                onClick={() => {
                  action.run();
                  setMessage("");
                }}
              >
                {action.label}
              </button>
            )}
          </>
        )}
      </div>
    </ShopContext>
  );
}
