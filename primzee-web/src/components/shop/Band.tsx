"use client";

import Form from "next/form";
import Image, { getImageProps } from "next/image";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  Suspense,
  useEffect,
  useLayoutEffect,
  useOptimistic,
  useRef,
  useState,
  useTransition,
  type CSSProperties,
  type MouseEvent,
  type ReactNode,
} from "react";
import { flushSync, preload } from "react-dom";

import type { Dictionary } from "@/app/[lang]/dictionaries";
import { Ink } from "@/components/ink";
import { blink, still } from "@/components/open";
import { OptionPic } from "@/components/shapes";
import { Icon } from "@/components/ui";
import type { Locale } from "@/lib/api";
import { t } from "@/lib/format";

import { leadOf, leadUrl, markBusy, nameOf, placeOf, shopUrl, titleOf, type Shelf, type View } from "./state";

export type Photo = { src: string; x: number; y: number; d: number };
type Props = {
  lang: Locale;
  d: Dictionary["shop"];
  shelves: (Shelf & { kind: string; photo?: Photo; worn: Record<string, Photo | undefined>; onSale: boolean })[];
  photos: Partial<Record<View, Photo>>;
  offer: ReactNode; // the Offers page's code, with Copy
};

// How wide the whole face is around the part in view (.worn img): about one and a half times the photo's frame.
const SIZE = { width: 1000, height: 1000, sizes: "(max-width: 760px) 62vw, (max-width: 1279px) 480px, 52vw" };

/**
 * What the page is, somebody wearing it, and the main filter as round pictures. Choosing one answers before its products
 * arrive: the ring goes there, the name changes and the person blinks into the next one.
 */
export function Band({ lang, d, shelves, photos, offer }: Props) {
  const router = useRouter();
  const path = usePathname();
  const [pending, start] = useTransition();
  const [ahead, goAhead] = useOptimistic<string | null>(null); // the address on its way
  useEffect(() => (pending ? markBusy() : undefined), [pending]);

  const place = placeOf(shelves, ...(ahead ?? path).split("?")[0].split("/").slice(3));
  const { state, slug, category, picked, several } = place;
  if (place.missing) return null; // not sold now, or no such page: the page says so itself
  const { view } = state;
  const title = titleOf(d, place);
  const tabs = view === "offers" ? shelves.filter((c) => c.onSale || c.category_slug === slug) : shelves; // no empty ones
  const name = Math.max(0, picked ? title.lastIndexOf(picked.value_label) : 0); // "Glasses: " before the choice
  const lead = leadOf(category?.filters ?? []);
  const shades = category?.kind === "lenses"; // lenses keep their own words
  const lede =
    view === "offers"
      ? d[shades ? "offersLede" : "offersLedeAny"]
      : view === "bestsellers"
        ? d[shades ? "bestLede" : "bestLedeAny"]
        : view
          ? undefined
          : (picked ?? category)?.description; // edited in PRIMZEE Admin (colours and options, categories)
  const photo =
    view && (!several || !slug) ? photos[view] : ((picked && category?.worn[picked.value]) ?? category?.photo);

  const looks = (query: URLSearchParams) =>
    lead && (
      <nav className="looks" aria-label={t(d.filterBy, { name: lead.attribute_name })}>
        {[undefined, ...lead.options].map((o) => {
          const href = leadUrl(lang, state, lead, o?.value, query);
          const next = o && category?.worn[o.value];
          return (
            <Link
              key={o?.value ?? "all"}
              scroll={false}
              href={href}
              aria-current={
                (state.pick[lead.attribute_code] ?? query.get(nameOf(lead)) ?? undefined) === o?.value
                  ? "true"
                  : undefined
              }
              onPointerEnter={() => {
                // The next person's photo, on the way to the tap.
                if (!next) return;
                const { props } = getImageProps({ src: next.src, alt: "", ...SIZE });
                preload(props.src, { as: "image", imageSrcSet: props.srcSet, imageSizes: props.sizes });
              }}
              onClick={(e: MouseEvent) => {
                if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return; // a new tab
                e.preventDefault();
                start(() => {
                  goAhead(href);
                  router.push(href, { scroll: false });
                });
              }}
            >
              <span className="looks__pic">
                {o ? <OptionPic of={lead.attribute_code} option={o} /> : <Icon name="grid" size={22} />}
              </span>
              {o ? o.value_label : d.all}
            </Link>
          );
        })}
        <Ring />
      </nav>
    );
  // Only what depends on the rest of the address waits for it.
  const ways = (query: URLSearchParams) => (
    <>
      {view === "search" && (
        <Form className="shopfind" action={`/${lang}/shop/search`} key={query.get("q")}>
          <Icon name="search" size={20} />
          <input
            type="search"
            name="q"
            aria-label={d.searchLabel}
            placeholder={d.searchPlaceholder}
            defaultValue={query.get("q") ?? ""}
          />
        </Form>
      )}
      {several && view && tabs.length > 1 && (
        <nav className="shelves" aria-label={d.categories}>
          {[undefined, ...tabs].map((c) => (
            <Link
              key={c?.category_slug ?? "all"}
              href={shopUrl(lang, {
                view,
                category: c?.category_slug,
                pick: {},
                sort: query.get("sort") ?? undefined,
                q: query.get("q") ?? undefined,
              })}
              aria-current={c?.category_slug === slug ? "page" : undefined}
            >
              {c ? c.category_name : d.all}
            </Link>
          ))}
          <Ink />
        </nav>
      )}
      {!(several && view) && looks(query)}
    </>
  );

  return (
    <section className={`shophead on-dark${photo ? " shophead--worn" : ""}`}>
      {photo && <Person photo={photo} kind={category?.kind ?? "lenses"} />}
      <div className="wrap shophead__in">
        <div className="shophead__t">
          <h1 className="title title--xl">
            {name > 0 && <small>{title.slice(0, name)}</small>}
            {title.slice(name)}
          </h1>
          {lede && <p className="lede">{lede}</p>}
        </div>
        {view === "offers" && offer}
        <Suspense fallback={ways(new URLSearchParams())}>
          <Query of={ways} ahead={ahead} />
        </Suspense>
      </div>
    </section>
  );
}

function Query({ of, ahead }: { of: (query: URLSearchParams) => ReactNode; ahead: string | null }) {
  const now = useSearchParams();
  return of(new URLSearchParams(ahead === null ? now : ahead.split("?")[1]));
}

/** Somebody wearing it, cropped to the eyes. The next person's photo loads behind; then one blink, and she's there. */
function Person({ photo, kind }: { photo: Photo; kind: string }) {
  const [shown, setShown] = useState(photo);
  const lids = useRef<HTMLDivElement>(null);
  const last = useRef(photo.src); // a quicker choice wins
  useEffect(() => {
    last.current = photo.src;
  }, [photo.src]);
  return (
    <div className={`worn worn--${kind}`}>
      <div ref={lids}>
        {(photo.src === shown.src ? [shown] : [shown, photo]).map((p) => (
          <Image
            key={p.src}
            src={p.src}
            alt=""
            {...SIZE}
            preload={p === photo && p === shown}
            hidden={p !== shown}
            loading={p === shown ? undefined : "eager"}
            style={{ "--x": p.x, "--y": p.y, "--d": p.d } as CSSProperties}
            onLoad={async (e) => {
              if (p === shown) return;
              await e.currentTarget.decode().catch(() => {});
              if (last.current === p.src && lids.current)
                blink(lids.current, () => last.current === p.src && flushSync(() => setShown(p)), "50%");
            }}
          />
        ))}
      </div>
    </div>
  );
}

/** One ring on the round pictures: it travels to the one you choose, and brings it into sight. The chosen picture has
 *  a ring of its own until this one is in place, and without scripts. */
function Ring() {
  const ref = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const ring = ref.current!,
      row = ring.parentElement!;
    const place = () => {
      const link = row.querySelector<HTMLElement>("[aria-current=true]");
      const pic = link?.querySelector<HTMLElement>(".looks__pic");
      row.toggleAttribute("data-ring", Boolean(pic?.offsetWidth));
      if (!link || !pic?.offsetWidth) return;
      const first = !ring.style.transform;
      ring.style.transform = `translate(${pic.offsetLeft}px,${pic.offsetTop}px)`;
      row.scrollTo({
        left: link.offsetLeft - (row.clientWidth - link.offsetWidth) / 2,
        behavior: first || still() ? "instant" : "smooth",
      });
      void ring.offsetWidth; // the first time it is simply there
      ring.classList.add("is-on");
    };
    const chosen = new MutationObserver(place);
    chosen.observe(row, { subtree: true, childList: true, attributeFilter: ["aria-current"] });
    const sized = new ResizeObserver(place); // calls once at the start; then the fonts, a turned phone
    for (const el of row.children) if (el !== ring) sized.observe(el); // a font that comes late moves the names, not the row
    sized.observe(row);
    return () => {
      chosen.disconnect();
      sized.disconnect();
    };
  }, []);
  return <span className="ring" ref={ref} aria-hidden="true" />;
}
