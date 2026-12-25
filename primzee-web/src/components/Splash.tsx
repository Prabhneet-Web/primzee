import Image from "next/image";
import type { CSSProperties } from "react";
import { preload } from "react-dom";

import logo from "@/assets/logo-white.webp";
import { Logo } from "@/components/Logo";
import type { Locale, ProductCard, Variant } from "@/lib/api";
import { attr, familyOf, photosOf } from "@/lib/attributes";
import { CATEGORY, getBanners, getCategories, getProducts } from "@/lib/catalog";
import { irisOf, pupilsOf } from "@/lib/eyes";
import { money } from "@/lib/format";

/** A photo placed by what's looked at in it: the iris of a close-up (its centre and radius), or the middle between a
 *  face's pupils (and half the way between them), as shares of the photo. `px py tilt`: the pupil a close-up shows. */
type Spot = { x: number; y: number; r: number; px?: number; py?: number; tilt?: number };
export type Place = Spot & { src: string; sizes: string; style: CSSProperties }; // style: the same, for .at-eye

/** One product (a lens: one shade) the home opening can show. */
export type Look = {
  code: string;
  name: string;
  product: string;
  shade: string;
  hex: string;
  price: string;
  href: string;
  tryHref: string;
  canTry: boolean;
  eye?: Place; // lenses: the close-up
  face?: Place; // somebody wearing it
};

/** `wide`: how wide the photo is drawn at r = 1, on a phone and on a computer. */
const place = (src: string, wide: [number, number], spot: Spot): Place => ({
  src,
  sizes: `(max-width:760px) ${Math.round(wide[0] / spot.r)}px, ${Math.round(wide[1] / spot.r)}px`,
  style: { "--x": spot.x, "--y": spot.y, "--r": spot.r } as CSSProperties,
  ...spot,
});

const USUAL = { left: { x: 0.42, y: 0.33 }, right: { x: 0.64, y: 0.33 } }; // where our portraits' eyes are, for a new photo
const photo = (p: ProductCard, v: Variant, role: string) =>
  photosOf(p, v.variant_code).find((m) => m.media_role === role)?.media_url;

function look(lang: Locale, p: ProductCard, v: Variant): Look {
  const lens = p.product_kind === "lenses";
  const eye = lens ? photo(p, v, "eye_closeup") : undefined;
  const face = photo(p, v, "model");
  const { left, right } = pupilsOf(face) ?? USUAL;
  const page = `/${lang}/p/${p.product_slug}?shade=${encodeURIComponent(v.variant_code)}`;
  return {
    code: v.variant_code,
    name: lens ? v.variant_name : p.product_name,
    product: p.product_name,
    shade: v.variant_name,
    hex: v.color_hex,
    price: money(p.price_from, lang),
    href: page,
    tryHref: `${page}&view=preview`,
    canTry: v.vto_available,
    eye: eye ? place(eye, [50, 200], irisOf(eye)) : undefined,
    face: face
      ? place(face, [50, 127], {
          x: (left.x + right.x) / 2,
          y: (left.y + right.y) / 2,
          r: (right.x - left.x) / 2,
          px: right.x,
          py: right.y,
          tilt: Math.atan2(right.y - left.y, right.x - left.x),
        })
      : undefined,
  };
}

/** What the home opening shows, by category, Lenses first: products the home banners link to (Admin), then
 *  - lenses: one shade of each other colour family, starting with the first hazel or brown one, the closest to a natural
 *    eye. Never a photo of the other eye: only the iris changes, the lids stay;
 *  - anything else: a different colour each, those for women first, as the catalogue marks them. */
export async function getLooks(lang: Locale) {
  const [categories, banners, { results }] = await Promise.all([
    getCategories(lang),
    getBanners(lang, "home_hero"),
    getProducts(lang, { category: null, sort: "bestselling" }),
  ]);
  // The product a banner links to, from a link as staff paste it: with ?shade=…, #…, or the full https address.
  const linked = banners.map(
    (b) => new URL(b.link_url || "/", "https://primzee.com").pathname.split("/p/")[1]?.split("/")[0],
  );
  const rank = (p: ProductCard) =>
    linked.includes(p.product_slug)
      ? linked.indexOf(p.product_slug) - linked.length
      : Number(attr(p.attributes, "frame_for")?.value !== "women");
  const products = results.toSorted((a, b) => rank(a) - rank(b));

  const shades = (list: ProductCard[]) => {
    const seen = new Set<string>();
    const picks = list.flatMap((p) =>
      p.variants
        .filter((v) => photo(p, v, "eye_closeup") && !irisOf(photo(p, v, "eye_closeup")).flip)
        .filter((v, i) => {
          const family = familyOf(v)?.value ?? v.variant_code;
          const take = (linked.includes(p.product_slug) && i === 0) || !seen.has(family);
          if (take) seen.add(family);
          return take;
        })
        .map((v) => ({ p, v })),
    );
    const natural = picks.find(({ v }) => ["hazel", "brown"].includes(familyOf(v)?.value ?? "")) ?? picks[0];
    return [...new Set([natural, ...picks])].slice(0, 6); // six fit a phone's width with room between them
  };
  const worn = (list: ProductCard[]) => {
    const all = list.flatMap((p) => p.variants.filter((v) => photo(p, v, "model")).map((v) => ({ p, v }))[0] ?? []);
    const each = all.filter(({ v }, i) => all.findIndex((o) => o.v.variant_name === v.variant_name) === i);
    return [...new Set([...each, ...all])].slice(0, 4);
  };

  return (
    categories
      .toSorted((a, b) => Number(b.category_slug === CATEGORY) - Number(a.category_slug === CATEGORY))
      // ponytail: products join a category by kind; two categories of one kind would share them.
      .flatMap((category) => {
        const mine = products.filter((p) => p.product_kind === category.product_kind);
        const looks = (category.product_kind === "lenses" ? shades(mine) : worn(mine)).filter(Boolean);
        return looks.length ? [{ category, looks: looks.map(({ p, v }) => look(lang, p, v)) }] : [];
      })
  );
}

/** Runs at the end of the page (layout.tsx): once every picture of the splash can be drawn, it plays (.intro-go). First it
 *  says where the last eye goes, for the browser reads that when an animation begins: on the home page it lands on the
 *  opening's own eye (the same photo) while the black fades; anywhere else its pupil opens onto the page. */
export const PLAY = `(function(h){var i=document.getElementById('intro');if(!i||!h.classList.contains('intro-on'))return;
Promise.all([].map.call(i.querySelectorAll('img'),function(m){return new Promise(function(ok){if(m.naturalWidth)ok();else m.addEventListener('load',ok)})
.then(function(){return m.decode()}).catch(function(){})})).then(function(){if(h.classList.contains('intro-out'))return;
var a=document.querySelector('.hero__macro>img'),w=i.querySelector('.intro__eye'),b=w.querySelector('img');
if(a){a=a.getBoundingClientRect();b=b.getBoundingClientRect();w=w.getBoundingClientRect();var s=a.width/b.width;if(a.bottom>200)
[['s',s],['x',a.left-w.left-s*(b.left-w.left)+'px'],['y',a.top-w.top-s*(b.top-w.top)+'px'],['black',0],['way','none']].forEach(function(p){h.style.setProperty('--in-'+p[0],p[1])})}
h.classList.add('intro-go')})})(document.documentElement)`;

/** Once a visit, the first thing drawn, over a page that comes in underneath: the logo, what the shop sells, and one eye
 *  that shows each in turn. It plays when its pictures are ready (PLAY) and is skipped when they take too long; CSS plays
 *  and ends it (globals.css, v15 · splash); a tap, a key or a scroll ends it at once (PRE_PAINT). Its pictures are lazy:
 *  while it's hidden (seen before, reduced motion, no scripts) none is fetched. */
export async function Splash({ lang, line }: { lang: Locale; line: string }) {
  const [categories, acts] = await Promise.all([getCategories(lang), getLooks(lang)]);
  const shades = acts.flatMap((a) => a.looks.flatMap((l) => l.eye ?? []));
  const names = categories.length > 1 ? categories.map((c) => c.category_name) : [line];
  // Several categories: somebody wearing each. Lenses alone: one eye through three shades.
  const pics =
    categories.length > 1
      ? acts.slice(0, 3).flatMap((a) => (a.looks[1]?.eye ? a.looks[1] : a.looks[0]).face ?? [])
      : [shades[2], shades[1]].filter(Boolean);
  if (!shades[0]) return null;
  preload(logo.src, { as: "image", fetchPriority: "high" }); // it opens with the logo
  return (
    <div id="intro" className="intro on-dark" aria-hidden="true">
      <Logo />
      {pics.map((p, k) => (
        <div key={p.src} className="intro__look" style={{ "--k": k, "--n": pics.length } as CSSProperties}>
          <Image
            className={`at-eye${p.tilt === undefined ? "" : " at-eye--two"}`}
            src={p.src}
            alt=""
            width={1000}
            height={1000}
            sizes="(max-width:760px) 150px, 300px" // small: the home opening's own eye stays the largest picture
            fetchPriority="low"
            style={p.style}
          />
        </div>
      ))}
      <div className="intro__eye">
        <div>
          <Image
            className="at-eye"
            src={shades[0].src}
            alt=""
            width={1000}
            height={1000}
            sizes={shades[0].sizes}
            fetchPriority="low"
            style={shades[0].style}
          />
        </div>
      </div>
      <p className="intro__names" style={{ "--n": names.length } as CSSProperties}>
        {names.map((name, k) => (
          <b key={name} style={{ "--k": k } as CSSProperties}>
            {name}
          </b>
        ))}
      </p>
    </div>
  );
}
