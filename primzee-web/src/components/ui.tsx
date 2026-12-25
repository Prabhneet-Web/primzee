import Image from "next/image";
import Link from "next/link";
import { Fragment, type ComponentProps, type CSSProperties, type JSX, type ReactNode } from "react";

import type { Dictionary } from "@/app/[lang]/dictionaries";
import { pupilsOf } from "@/lib/eyes";

/** The mockup's icon set (24 grid, 1.4 stroke). New icons follow the same style. */
const ICONS = {
  chev: <path d="m6 9 6 6 6-6" />,
  search: (
    <>
      <circle cx="11" cy="11" r="7" />
      <path d="m20 20-4-4" />
    </>
  ),
  user: (
    <>
      <circle cx="12" cy="8" r="4" />
      <path d="M4 21a8 8 0 0 1 16 0" />
    </>
  ),
  heart: (
    <path d="M20.8 5.6a5.5 5.5 0 0 0-7.8 0L12 6.7l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8L12 22l8.8-8.6a5.5 5.5 0 0 0 0-7.8Z" />
  ),
  bag: (
    <>
      <path d="M4 8h16l1 13H3L4 8Z" />
      <path d="M9 9V6a3 3 0 0 1 6 0v3" />
    </>
  ),
  menu: <path d="M3 8h18M3 16h12" />,
  grid: <path d="M5 5h5v5H5zM14 5h5v5h-5zM5 14h5v5H5zM14 14h5v5h-5z" />,
  wallet: (
    <>
      <path d="M4 7.5V18a1.5 1.5 0 0 0 1.5 1.5h13A1.5 1.5 0 0 0 20 18V9.5A1.5 1.5 0 0 0 18.5 8h-13A1.5 1.5 0 0 1 4 6.5 1.5 1.5 0 0 1 5.5 5H17" />
      <path d="M16 13.75h.01" />
    </>
  ),
  mail: (
    <>
      <rect x="3" y="5" width="18" height="14" rx="2" />
      <path d="m3 7 9 6 9-6" />
    </>
  ),
  info: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 11v5M12 8h.01" />
    </>
  ),
  sliders: (
    <>
      <path d="M4 7h10M18 7h2M4 17h4M12 17h8" />
      <circle cx="16" cy="7" r="2" />
      <circle cx="10" cy="17" r="2" />
    </>
  ),
  close: <path d="M18 6 6 18M6 6l12 12" />,
  clock: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 2" />
    </>
  ),
  plus: <path d="M12 5v14M5 12h14" />,
  minus: <path d="M5 12h14" />,
  // scales
  compare: (
    <path d="M12 4v16M8 20h8M5 7.5h14M5 7.5 2.5 14a2.6 2.6 0 0 0 5 0L5 7.5ZM19 7.5 16.5 14a2.6 2.6 0 0 0 5 0L19 7.5Z" />
  ),
  arrow: <path d="M4 12h16m-6-6 6 6-6 6" />,
  truck: (
    <>
      <path d="M3 6h12v11H3zM15 10h4l3 4v3h-7" />
      <circle cx="7" cy="18" r="2" />
      <circle cx="18" cy="18" r="2" />
    </>
  ),
  shield: (
    <>
      <path d="m12 2 8 4v6c0 5-3 8-8 10-5-2-8-5-8-10V6l8-4Z" />
      <path d="m9 12 2 2 4-4" />
    </>
  ),
  check: <path d="m5 12 4 4L19 6" />,
  lock: (
    <>
      <rect x="5" y="10" width="14" height="12" rx="2" />
      <path d="M8 10V7a4 4 0 0 1 8 0v3" />
    </>
  ),
  eye: (
    <>
      <path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6S2 12 2 12Z" />
      <circle cx="12" cy="12" r="3" />
    </>
  ),
  globe: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18" />
    </>
  ),
  camera: (
    <>
      <path d="M4 8h3.5L9 5.5h6L16.5 8H20v11H4V8Z" />
      <circle cx="12" cy="13" r="3.25" />
    </>
  ),
  chat: <path d="M4 5h16v11H9l-5 4V5Z" />,
  pin: (
    <>
      <path d="M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21Z" />
      <circle cx="12" cy="9.5" r="2.5" />
    </>
  ),
  box: <path d="m12 3 9 5v8l-9 5-9-5V8l9-5ZM3 8l9 5 9-5M12 13v8" />,
  refresh: <path d="M20 10.5A8 8 0 0 0 5.6 7L3 9.5M3 4.5v5h5M4 13.5A8 8 0 0 0 18.4 17l2.6-2.5M21 19.5v-5h-5" />,
  bell: <path d="M6 9.5a6 6 0 0 1 12 0c0 5.5 2.5 7 2.5 7h-17S6 15 6 9.5ZM10 20a2.2 2.2 0 0 0 4 0" />,
  star: <path d="m12 3.5 2.6 5.6 6.1.7-4.5 4.2 1.2 6L12 17l-5.4 3 1.2-6-4.5-4.2 6.1-.7L12 3.5Z" />,
  gift: (
    <path d="M4 11.5h16V21H4zM3 7.5h18v4H3zM12 7.5V21M12 7.5S10.5 3 8 3a2.2 2.2 0 0 0 0 4.5h4ZM12 7.5S13.5 3 16 3a2.2 2.2 0 0 1 0 4.5h-4Z" />
  ),
  logout: <path d="M14 4H5v16h9M10 12h11m-3.5-3.5L21 12l-3.5 3.5" />,
} satisfies Record<string, JSX.Element>;

export type IconName = keyof typeof ICONS;

export function Icon({ name, size = 18, className = "" }: { name: IconName; size?: number; className?: string }) {
  return (
    <svg
      className={`i i-${name} ${className}`}
      aria-hidden="true"
      focusable="false"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.4"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {ICONS[name]}
    </svg>
  );
}

type Segment = { text: string; tag: "em" | "b" | null };

/** Dictionary strings may carry <em> and <b> only; parsed into elements, never injected as HTML. */
function segments(text: string): Segment[] {
  return text
    .split(/(<em>.*?<\/em>|<b>.*?<\/b>)/g)
    .filter(Boolean)
    .map((part) =>
      part.startsWith("<em>")
        ? { text: part.slice(4, -5), tag: "em" }
        : part.startsWith("<b>")
          ? { text: part.slice(3, -4), tag: "b" }
          : { text: part, tag: null },
    );
}

export const plain = (text: string) =>
  segments(text)
    .map((s) => s.text)
    .join("");

export function Rich({ text }: { text: string }) {
  return <>{segments(text).map((s, i) => (s.tag ? <s.tag key={i}>{s.text}</s.tag> : s.text))}</>;
}

/** Word-by-word reveal heading (the mockup's data-reveal="lines"), split on the server: no DOM mutation later. */
export function Reveal({
  as: Tag = "h2",
  text,
  className,
  id,
  style,
  slot,
  label,
}: {
  as?: "h1" | "h2" | "p";
  text: string;
  className?: string;
  id?: string;
  style?: CSSProperties;
  /** Draws the word holding "{word}" (the home hero's changing word); `label` is then what screen readers hear. */
  slot?: (word: string) => ReactNode;
  label?: string;
}) {
  let index = 0;
  const words = (value: string) =>
    value.split(/(\s+)/).map((word, i) =>
      /^\s+$/.test(word) || !word ? (
        word
      ) : (
        <span className="w" aria-hidden="true" key={i}>
          <span className="wi" style={{ "--wi": index++ } as CSSProperties}>
            {slot && word.includes("{word}") ? slot(word) : word}
          </span>
        </span>
      ),
    );
  return (
    <Tag className={className} id={id} data-reveal="lines" style={style}>
      <span className="sr-only">{plain(label ?? text)}</span>
      {segments(text).map((s, i) =>
        s.tag ? (
          <s.tag key={i} aria-hidden="true">
            {words(s.text)}
          </s.tag>
        ) : (
          <span key={i} aria-hidden="true">
            {words(s.text)}
          </span>
        ),
      )}
    </Tag>
  );
}

/** Somebody's photo placed by their eyes (lib/eyes), so people who take turns, or stand side by side, share one eye
 *  line. `span`: how far apart the pupils are, as a share of the box's width; the box sets how high (--eyes). A photo
 *  whose eyes aren't known fills the box as usual. */
export function Face({
  span,
  className = "",
  ...props
}: { src: string; span: number } & Omit<ComponentProps<typeof Image>, "src" | "alt" | "width" | "height" | "style">) {
  const p = pupilsOf(props.src);
  const x = p ? (p.left.x + p.right.x) / 2 : 0.5;
  // Never narrower than the box, wherever in the photo she stands.
  const width = p && Math.max(span / (p.right.x - p.left.x), 0.5 / x, 0.5 / (1 - x));
  return (
    <Image
      {...props}
      alt=""
      width={640}
      height={640}
      className={`${p ? "face" : "face face--plain"} ${className}`}
      style={p && ({ "--w": width, "--x": x, "--y": (p.left.y + p.right.y) / 2 } as CSSProperties)}
    />
  );
}

export function Crumbs({ items, label }: { items: { label: string; href?: string }[]; label: string }) {
  return (
    <nav className="crumbs" aria-label={label}>
      {items.map((item, i) =>
        item.href ? (
          <Fragment key={i}>
            <Link href={item.href}>{item.label}</Link>
            <span aria-hidden="true">/</span>
          </Fragment>
        ) : (
          <span key={i} aria-current="page">
            {item.label}
          </span>
        ),
      )}
    </nav>
  );
}

export function EmptyState({
  eyebrow,
  icon,
  title,
  text,
  action,
  as: Heading = icon ? "h3" : "h2",
}: {
  eyebrow?: string;
  icon?: IconName; // in place of the eyebrow, under a section's own title
  title: string;
  text: string;
  action: ReactNode;
  as?: "h1" | "h2" | "h3"; // h1 when the empty state is the whole page (not found)
}) {
  return (
    <div className="empty">
      {icon ? (
        <span className="empty__i">
          <Icon name={icon} size={26} />
        </span>
      ) : (
        <p className="eyebrow">{eyebrow}</p>
      )}
      <Heading>
        <Rich text={title} />
      </Heading>
      <p>{text}</p>
      {action}
    </div>
  );
}

/** Something that couldn't load (the server or the network): says so, with a retry. Never dressed up as "nothing
 *  here", never a skeleton left on screen. */
export function LoadFailed({ d, onRetry }: { d: Dictionary["error"]; onRetry: () => void }) {
  return (
    <EmptyState
      eyebrow={d.eyebrow}
      title={d.title}
      text={d.text}
      action={
        <button type="button" className="btn btn--ghost" onClick={onRetry}>
          {d.retry}
        </button>
      }
    />
  );
}

/** The side of a form page: short reasons or answers, each with an icon (so the page isn't just a form). */
export function Perks({
  title,
  items,
}: {
  title?: string;
  items: { icon: IconName; title: string; text?: string; href?: string }[];
}) {
  return (
    <aside className="side">
      {title && <h2 className="side__t">{title}</h2>}
      <ul className="perks">
        {items.map((item) => {
          const body = (
            <>
              <span className="perks__i">
                <Icon name={item.icon} size={20} />
              </span>
              <span>
                <b>{item.title}</b>
                {item.text && <small>{item.text}</small>}
              </span>
              {item.href && <Icon name="arrow" size={16} className="perks__go" />}
            </>
          );
          return (
            <li key={item.title}>
              {item.href ? (
                item.href.startsWith("/") ? (
                  <Link href={item.href}>{body}</Link>
                ) : (
                  <a href={item.href} target={item.href.startsWith("http") ? "_blank" : undefined} rel="noopener">
                    {body}
                  </a>
                )
              ) : (
                <div>{body}</div>
              )}
            </li>
          );
        })}
      </ul>
    </aside>
  );
}
