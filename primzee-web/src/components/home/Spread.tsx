"use client";

import Image from "next/image";
import Link from "next/link";
import type { CSSProperties, ReactNode } from "react";

import { Icon } from "@/components/ui";
import { itemOf } from "@/lib/eyes";

import { useChoices } from "./choices";

export type Choice = {
  key: string;
  label: string;
  href: string;
  cta: string;
  count: number;
  dense: number; // a lash's density, from 0 to 1
  item?: { name: string; price: string; href: string; photo: string; worn?: string };
};

/** One product, as large as the page, of the frame shape or lash style that's chosen under it; the next opens over it
 *  like an eye. Frames stand before their shape's name; lashes grow along a ruler, from the lightest style to the
 *  fullest. */
export function Spread({
  ruler,
  choices,
  label,
  all,
  children,
}: {
  ruler: boolean;
  choices: Choice[]; // at least one with a product
  label: string;
  all: { label: string; href: string };
  children: ReactNode; // the heading
}) {
  const c = useChoices(
    choices.findIndex((x) => x.item),
    (i) => Boolean(choices[i]?.item),
  );
  const now = choices[c.pick].item!;
  // The pictures open the product too; its name below is the one link a keyboard or a screen reader meets.
  const open = { href: now.href, tabIndex: -1, "aria-hidden": true };
  return (
    <div className={`spread${ruler ? " spread--ruler" : ""}`} data-moved={c.moved || undefined}>
      <Link className="spread__stage" {...open}>
        {choices.map(({ key, label, item }, i) => {
          const at = itemOf(item?.photo) ?? { x: 0.5, y: 0.5, w: 0.9 };
          return (
            item && (
              <span className="spread__sheet" key={key} {...c.on(i)}>
                {!ruler && (
                  <span className="spread__word" style={{ "--len": Math.max(label.length, 5) } as CSSProperties}>
                    {label}
                  </span>
                )}
                <Image
                  className={ruler ? "put put--strip" : "put"}
                  style={{ "--k": 1 / at.w, "--x": at.x, "--y": at.y } as CSSProperties}
                  src={item.photo}
                  alt=""
                  width={1400}
                  height={650}
                  sizes={c.sizes(i, "(max-width: 800px) 100vw, 1100px")}
                  decoding="sync"
                />
              </span>
            )
          );
        })}
      </Link>
      <div className="spread__head">{children}</div>
      <div className="spread__go">
        <Link className="btn" href={choices[c.pick].href}>
          {choices[c.pick].cta} <Icon name="arrow" size={16} />
        </Link>
        <Link className="link" href={all.href}>
          {all.label}
        </Link>
      </div>
      {choices.some((x) => x.item?.worn) && (
        <Link className="spread__worn" {...open}>
          {choices.map(({ key, item }, i) => (
            // Also without a photo: it covers the one before it.
            <span className="spread__sheet" key={key} {...c.on(i)}>
              {item?.worn && (
                <Image
                  src={item.worn}
                  alt=""
                  fill
                  sizes={c.sizes(i, ruler ? "(max-width: 800px) 45vw, 50vw" : "320px")}
                  decoding="sync"
                />
              )}
            </span>
          ))}
        </Link>
      )}
      <Link className="spread__now" href={now.href}>
        <b>{now.name}</b> <span className="price">{now.price}</span>
      </Link>
      <nav className="spread__names" aria-label={label} {...c.row}>
        {choices.map((x, i) => (
          <Link key={x.key} href={x.href} data-on={i === c.pick || undefined} {...c.link(i)}>
            {ruler && <Hairs dense={x.dense} along={choices.length > 1 ? i / (choices.length - 1) : 0.5} />}
            <span>{x.label}</span>
            {!ruler && <sup aria-hidden="true">{x.count}</sup>}
          </Link>
        ))}
      </nav>
    </div>
  );
}

/** Six hairs of the ruler: longer, thicker and leaning further the fuller the style, and the further along it stands. */
function Hairs({ dense, along }: { dense: number; along: number }) {
  const hair = [0, 9, 3, 12, 5, 8].map((more, i) => {
    const x = 8 + i * 16.8,
      h = 34 + dense * 52 + along * 8 + more,
      w = 1 + along * 2.2,
      tip = x + 10 + along * 8;
    return `M${x - w} 100Q${x + 1} ${100 - h * 0.6} ${tip} ${100 - h}Q${x + w + 3} ${100 - h * 0.5} ${x + w} 100Z`;
  });
  return (
    <svg viewBox="0 0 100 100" preserveAspectRatio="none" fill="currentColor" aria-hidden="true">
      <path d={hair.join("")} />
    </svg>
  );
}
