"use client";

import Image from "next/image";
import Link from "next/link";
import type { CSSProperties } from "react";

import { irisOf } from "@/lib/eyes";

import { useChoices } from "./choices";

export type Family = {
  key: string;
  label: string;
  count?: string;
  href: string;
  cta: string;
  shade: { name: string; price: string; eye: string };
};

/** The colour families as a wall of real eyes, one of them wide open: the next opens as the last one closes. On a
 *  phone the open eye stays in its place above, and every colour has a small one under it. Only transforms and clips
 *  move. */
export function Eyes({ families, label }: { families: Family[]; label: string }) {
  const c = useChoices(0, (i) => i in families);
  return (
    <nav
      className="wall"
      aria-label={label}
      style={{ "--n": families.length } as CSSProperties}
      data-moved={c.moved || undefined}
      {...c.row}
    >
      {families.map((f, i) => {
        const { x, y, r } = irisOf(f.shade.eye);
        return (
          <Link
            key={f.key}
            className="lid"
            href={f.href}
            style={{ "--i": i, "--x": x, "--y": y, "--w": 0.46 / r } as CSSProperties}
            {...c.on(i)}
            {...c.link(i)}
          >
            <span className="lid__name">
              <span className="lid__dot">
                <Image className="face" src={f.shade.eye} alt="" width={96} height={96} sizes="200px" />
              </span>
              {f.label} {f.count && <small>{f.count}</small>}
            </span>
            <span className="lid__eye">
              <Image
                src={f.shade.eye}
                alt=""
                width={1000}
                height={1000}
                sizes={c.sizes(i, "(max-width: 999px) 104vw, 760px", "(max-width: 999px) 200px, 340px")}
                decoding="sync"
              />
            </span>
            <span className="lid__more">
              <span>
                <b>{f.shade.name}</b> <span className="price">{f.shade.price}</span>
              </span>
              <span className="btn">{f.cta}</span>
            </span>
          </Link>
        );
      })}
    </nav>
  );
}
