"use client";

import { useRouter } from "next/navigation";
import Script from "next/script";
import { useEffect, useRef, type ReactNode } from "react";

import type { Dictionary } from "@/app/[lang]/dictionaries";
import { useShop } from "@/components/providers";
import type { Locale } from "@/lib/api";
import { client as api } from "@/lib/client";

import { count } from "./Track";
import { Icon } from "./ui";

const VTO_URL = process.env.NEXT_PUBLIC_VTO_URL ?? "https://vto.imailcode.workers.dev"; // the address the CSP allows

declare global {
  interface Window {
    VTO?: { open(sku: string): void; close(): void | Promise<void> }; // resolves once its Back entry is gone
  }
}

/**
 * Loads the virtual try-on (our VTO app). Its SDK shows each [data-vto-sku] button only when the try-on has that
 * shade, and opens it full screen. The try-on's "Add to cart" sends just the shade, and lenses need a power: so it
 * opens that shade's page with the power picker focused.
 */
export function TryOn({ lang, clientCode, d }: { lang: Locale; clientCode: string; d: Dictionary["tryOn"] }) {
  const router = useRouter();
  const { toast } = useShop();
  useEffect(() => {
    const onAdd = async (event: Event) => {
      const sku = (event as CustomEvent<{ sku?: unknown }>).detail?.sku;
      await window.VTO?.close(); // first, or the try-on's history step could land on top of the product page
      if (typeof sku !== "string") return;
      const { data } = await api.GET("/api/v1/store/products", { params: { query: { variant: sku } } });
      const product = data?.results[0];
      const shade = product?.variants.find((v) => v.variant_code === sku);
      if (!product || !shade) return toast(d.unavailable, "error");
      router.push(`/${lang}/p/${product.product_slug}?shade=${encodeURIComponent(sku)}&pick=power`); // says why there
    };
    const onReady = () => count("tryon_open"); // it opened on a device that can run it (not just a click)
    addEventListener("vto:addtocart", onAdd);
    addEventListener("vto:ready", onReady);
    return () => {
      removeEventListener("vto:addtocart", onAdd);
      removeEventListener("vto:ready", onReady);
    };
  }, [lang, router, toast, d]);
  return <Script id="vto-sdk" src={`${VTO_URL}/v1/sdk.js`} data-client={clientCode} strategy="lazyOnload" />;
}

/** Hidden until the try-on confirms it has this shade. Keyed by shade so the SDK re-checks when it changes. */
export function TryOnButton({
  sku,
  label,
  className = "btn btn--ghost",
  ariaLabel,
}: {
  sku: string;
  label: string;
  className?: string;
  ariaLabel?: string; // when the visible label alone is ambiguous (one per product card)
}) {
  return (
    <button key={sku} type="button" className={className} data-vto-sku={sku} aria-label={ariaLabel} hidden>
      <Icon name="camera" size={18} /> {label}
    </button>
  );
}

/**
 * Always visible (the header, the home band): opens the try-on when it has this shade, otherwise goes to `href`
 * (the shade's page with its preview). A hidden probe asks the SDK; the link itself carries no data-vto-sku, so a
 * try-on that can't load never opens a blank overlay.
 */
export function TryOnLink({
  sku,
  href,
  className,
  children,
}: {
  sku: string;
  href: string;
  className: string;
  children: ReactNode;
}) {
  const probe = useRef<HTMLButtonElement>(null);
  return (
    <>
      <a
        className={className}
        href={href}
        onClick={(e) => {
          if (probe.current?.hidden !== false || !window.VTO) return;
          e.preventDefault();
          window.VTO.open(sku);
        }}
      >
        <Icon name="camera" size={18} />
        {children}
      </a>
      <button ref={probe} type="button" className="vto-probe" data-vto-sku={sku} hidden tabIndex={-1} aria-hidden />
    </>
  );
}
