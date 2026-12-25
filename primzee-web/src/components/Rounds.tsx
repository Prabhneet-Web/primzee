"use client";

import Link from "next/link";
import type { CSSProperties } from "react";

import type { Shelf } from "./Header";
import { Face } from "./ui";

/** What the shop sells, as round pictures with their names: at the top of the phone menu, where they open one after the
 *  other, and in the footer, where they're simply there. */
export function Rounds({ categories, label }: { categories: Shelf[]; label: string }) {
  return (
    <nav className="rounds" aria-label={label}>
      {categories.map((c, i) => (
        <Link key={c.href} href={c.href}>
          <span className="rounds__pic" style={{ "--i": i } as CSSProperties}>
            {c.image && (
              <span className="lids">
                <Face
                  src={c.image}
                  span={0.3} // her frame or her lashes, whole inside the circle
                  sizes="200px"
                  onLoad={(e) => (e.currentTarget.parentElement!.dataset.in = "")} // in the menu it opens once it's here
                />
              </span>
            )}
          </span>
          {c.label}
        </Link>
      ))}
    </nav>
  );
}
