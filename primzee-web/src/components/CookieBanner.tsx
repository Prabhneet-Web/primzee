"use client";

import Link from "next/link";
import { useEffect, useState, useSyncExternalStore } from "react";

import type { Dictionary } from "@/app/[lang]/dictionaries";

import { keepArrival, LANDING_KEY } from "./Track";

type Consent = { analytics: boolean; marketing: boolean; at: string };
export const CONSENT_KEY = "primzee-consent";

function stored(): string | null {
  try {
    return localStorage.getItem(CONSENT_KEY);
  } catch {
    return "blocked";
  } // storage blocked: don't nag every page
}

/** PDPPL: necessary cookies only, until the shopper opts in. "Cookie settings" links reopen it (#cookies). One line and
 *  one row of buttons, so a small phone still shows the page's own; the rest is under "Settings". */
export function CookieBanner({ d, privacy }: { d: Dictionary["cookies"]; privacy: { label: string; href: string } }) {
  const choice = useSyncExternalStore(
    (cb) => {
      addEventListener("storage", cb);
      return () => removeEventListener("storage", cb);
    },
    stored,
    () => "ssr",
  );
  const [open, setOpen] = useState(false);
  const [settings, setSettings] = useState(false);
  const [analytics, setAnalytics] = useState(false);
  const [marketing, setMarketing] = useState(false);

  useEffect(() => {
    const reopen = () => {
      let was: Partial<Consent> | null = null;
      try {
        was = JSON.parse(stored() ?? "null") as Consent | null;
      } catch {
        /* storage blocked: nothing kept */
      }
      setAnalytics(Boolean(was?.analytics));
      setMarketing(Boolean(was?.marketing));
      setOpen(true);
      setSettings(true);
    };
    if (location.hash === "#cookies") reopen();
    // Next's links change the address without a hashchange, and a second tap on one doesn't change it at all.
    // Not the banner's own link: that would undo what she just ticked.
    const tapped = (e: MouseEvent) => (e.target as Element).closest('a[href$="#cookies"]:not(.cookie a)') && reopen();
    document.addEventListener("click", tapped);
    return () => document.removeEventListener("click", tapped);
  }, []);

  if (choice === "ssr" || (choice !== null && !open)) return null;

  const save = (c: Omit<Consent, "at">) => {
    try {
      localStorage.setItem(CONSENT_KEY, JSON.stringify({ ...c, at: new Date().toISOString() }));
      if (!c.analytics)
        localStorage.removeItem(LANDING_KEY); // analytics withdrawn: forget where they came from
      else keepArrival(); // allowed after landing: keep the link that brought them, as if allowed from the start
    } catch {
      /* blocked */
    }
    dispatchEvent(new StorageEvent("storage", { key: CONSENT_KEY }));
    setOpen(false);
  };

  return (
    <div className="cookie on-light" role="region" aria-label={d.title}>
      <p className="cookie__text">{d.text}</p>
      {settings && (
        <div className="cookie__settings">
          <label>
            <input type="checkbox" checked disabled /> <span>{d.necessaryText}</span>
          </label>
          <label>
            <input type="checkbox" checked={analytics} onChange={(e) => setAnalytics(e.target.checked)} />{" "}
            <span>
              {d.analytics}: {d.analyticsText}
            </span>
          </label>
          <label>
            <input type="checkbox" checked={marketing} onChange={(e) => setMarketing(e.target.checked)} />{" "}
            <span>{d.marketing}</span>
          </label>
          <Link href={privacy.href}>{privacy.label}</Link>
        </div>
      )}
      <div className="cookie__btns">
        <button type="button" className="btn btn--ghost" onClick={() => save({ analytics: false, marketing: false })}>
          {d.necessary}
        </button>
        {settings ? (
          <button type="button" className="btn" onClick={() => save({ analytics, marketing })}>
            {d.save}
          </button>
        ) : (
          <button type="button" className="btn" onClick={() => save({ analytics: true, marketing: true })}>
            {d.accept}
          </button>
        )}
        {!settings && (
          <button type="button" className="textbtn" onClick={() => setSettings(true)}>
            {d.settings}
          </button>
        )}
      </div>
    </div>
  );
}
