"use client";

import Link from "next/link";

import type { Shelf } from "./Header";
import { Face } from "./ui";

/** What the shop sells, as round pictures with their names, in the footer. */
export function Rounds({ categories, label }: { categories: Shelf[]; label: string }) {
  return (
    <nav className="rounds" aria-label={label}>
      {categories.map((c) => (
        <Link key={c.href} href={c.href}>
          <span className="rounds__pic">
            {/* her frame or her lashes, whole inside the circle */}
            {c.image && <Face src={c.image} span={0.3} sizes="200px" />}
          </span>
          {c.label}
        </Link>
      ))}
    </nav>
  );
}
