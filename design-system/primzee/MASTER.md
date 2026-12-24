# Design System Master File

> **LOGIC:** When building a specific page, first check `design-system/pages/[page-name].md`.
> If that file exists, its rules **override** this Master file.
> If not, strictly follow the rules below.

---

**Project:** PRIMZEE
**Generated:** 2026-11-20 13:06:22
**Category:** E-commerce Luxury (tokens from the approved mockup)
**Design Dials:** Motion 6/10 (Standard)

---

## Global Rules

> Source of truth for colour, type and components is the **approved PRIMZEE mockup** (`PRIMZE_Luxury_Redesign.html`), per the platform design doc. The generator's pink "Liquid Glass" palette and Inter were replaced with it. Everything below is the mockup's real tokens, plus the ui-ux-pro-max accessibility fixes (marked **a11y fix**).

### Color Palette (light surfaces, `:root, .on-light`)

| Role | Value | CSS Variable |
|------|-------|--------------|
| Background | `#FFFFFF` | `--bg` |
| Background 2 / panel 2 | `#F4F3F3` | `--bg-2`, `--panel-2` |
| Foreground (text) | `#0E0E0F` | `--fg` |
| Foreground 2 (body copy) | `rgba(14,14,15,.72)` | `--fg-2` |
| Muted | `#69666B` (5.6:1 on white) | `--muted` |
| Accent (eyebrows, em, focus) | `#6E3462` | `--gold` |
| Brand plum (button hover) | `#5A2D4E` | `--plum`, `--btn-hb` |
| CTA | `#0E0E0F` on `#FFFFFF` text | `--cta`, `--cta-fg` |
| Sale | `#8E2C6B` | `--sale` |
| Error | `#B3261E` | `--error` |
| Success | `#2E6B3F` | `--success` |
| Lines | `rgba(14,14,15,.1)` / `.2` | `--line`, `--line-2` |

**Dark bands (`.on-dark`)** for header, hero, studio, lookbook and footer: `--bg #0A0A0B`, `--fg #FFFFFF`, `--fg-2 rgba(255,255,255,.74)`, `--muted #A3A0A6`, `--gold #E2C3D9`, `--cta #FFFFFF` / `--cta-fg #0A0A0B`, `--sale #EDB6D9`. There is no user-switchable dark mode (deliberate).

Components read tokens only. Never put raw hex in a component.

### Typography

- **Headings:** Playfair Display (500, `letter-spacing:-.02em`, `line-height:1`); `em` inside headings uses Playfair italic 400 in `--gold`.
- **Body and UI:** Manrope 400–800, base `400 16px/1.7`.
- Both are self-hosted with `next/font` (`display: swap`); no Google Fonts `<link>`.
- **Scale in use:** eyebrow `700 12px/1.4 .14em`; lede `400 17px/1.65`; `.h-lg clamp(34px,4.4vw,64px)/1.02`; `.h-xl` and hero larger; price `600`, `tabular-nums`.
- **a11y fix:** no text below **12px**. The mockup had 10–11px labels (`brandtag`, `card__cmp`, thumbs at 9.5px on mobile); they are raised to 12px with the tracking kept.
- Arabic (`/ar`): same scale; letter-spacing reset to `0` on Arabic text (tracking breaks Arabic joining).

### Layout and spacing

| Token | Value |
|-------|-------|
| `--gutter` | `clamp(16px,4vw,56px)` |
| `--max` | `1440px` |
| `--header` | `84px` |
| `--radius` | `24px` (cards, panels); pills `999px` |
| `--space-section` | `clamp(48px,6vw,80px)` a side: every section (`.section`, `.blk`) |
| `--space-head` | `clamp(20px,2.6vw,36px)` under a section heading |
| Section titles (`.h2`, `.title`) | `clamp(30px,3.2vw,46px)`; page titles (`.h-lg`, `.title--xl`) up to 56px |
| Breakpoints checked | 375 / 768 / 1024 / 1440 |

**Spacing rule (owner, 2026-11-22):** the mockup's 90–170px section padding read as empty. Two sections now sit about 100–160px apart, not 230–316px. Don't add section padding over 80px or headings over 56px. The hero keeps its own rules (Home hero, below).

Use logical properties (`margin-inline`, `padding-inline-start`, `inset-inline-end`) everywhere so `/ar` RTL mirrors without overrides.

### Motion tokens

| Token | Value |
|-------|-------|
| `--ease` | `cubic-bezier(.22,.61,.36,1)` |
| `--ease-out` | `cubic-bezier(.16,1,.3,1)` |
| `--ease-io` | `cubic-bezier(.77,0,.18,1)` |

Micro-interactions (hover, press, toggles) take 150–300ms. Page-level choreography (word reveals, drawer 600ms) is kept from the mockup. Every animation is skipped under `prefers-reduced-motion`.

---

## Component Specs (from the mockup)

### Buttons

```css
.btn{display:inline-flex;align-items:center;justify-content:center;gap:10px;min-height:52px;padding:0 28px;
  background:var(--cta);border:1px solid var(--cta);color:var(--cta-fg);border-radius:999px;font:700 15px/1 var(--sans)}
.btn:hover{background:var(--btn-hb);border-color:var(--btn-hbd);color:var(--btn-hf)} /* plum fill */
.btn--ghost{background:transparent;color:var(--fg);border-color:var(--line-2)}
.btn[disabled],.btn[aria-busy=true]{opacity:.5;cursor:not-allowed}
```
One primary (`.btn`) per view; secondary actions use `.btn--ghost` or `.link`.

### Icon buttons, chips, swatches (touch targets)

- `.iconbtn` 44×44 circle, with `aria-label` always.
- `.chip` min-height **44px** (**a11y fix**, was 42).
- `.swatch`: the visual circle stays 34px on cards and 56px on the product page, but the hit area is extended to **44px** with `::before` (**a11y fix**).
- `.card__cmp` min-height **44px** (**a11y fix**, was 40).
- Keep at least 8px between adjacent targets.

### Cards

`.card` is a flex column with no shadow. The media sits on a tinted `aura` (`--c` = shade hex), and the real packshot fades in on hover (fine pointers only). Title in Playfair, price in Manrope 600 tabular.

### Inputs and forms

- Every input has a visible `<label for>`; required fields are marked with `*` and `aria-hidden` text.
- Errors appear below the field in `--error`, with `role="alert"` and `aria-invalid`.
- Validate on blur; after a failed submit, focus the first invalid field.
- Inputs are at least 44px tall with a 16px font (prevents iOS zoom); use the `tel`/`email` input types and `autocomplete`.

### Overlays

- Scrim: `rgba(0,0,0,.62)` with `blur(3px)`.
- Bag drawer slides in from the inline end, `width:min(470px,100%)`, with `role="dialog"`, `aria-modal` and `inert` when closed.
- Escape closes the drawer, menu and search; focus returns to the button that opened it.

### Focus

- `:focus-visible{outline:2px solid var(--gold);outline-offset:4px}` (**a11y fix**, was 1px).

### Icons

- Use the mockup's inline SVG `ICONS` map (24 viewBox, stroke 1.4, round caps). New icons are copied as path data from Phosphor *Light* into the same map. No icon package, no emoji.

---

## Style Guidelines

**Style:** Editorial luxury minimal. Noir and white bands, a plum accent, a serif display with italic emphasis, real photography, and a tight, even rhythm (see the spacing rule).

### Logo (owner, 2026-12-16)

The designer's files, never retyped: **white on dark** (header, footer, intro, gift card, the app at night), **black on light** (phone menu, Admin sign-in, packing slips, the app by day). No tagline beside it: it keeps clear space the height of its letters on every side, so the tagline sits lower in the footer and the intro.

- Horizontal logo: 180px at its narrowest (200px from 1280px up). Below that the symbol stands alone, in its small-size drawing (phones under 375px, browser tabs, app icons: on `#0A0A0B`).
- Stacked logo: the app's launch screen.
- Use `<Logo>`: `primzee-web/src/components/Logo.tsx`, `primzee-admin/src/Logo.tsx`, `primzee-app/lib/widgets/logo.dart`. The images are the supplied PNGs trimmed and scaled (about 10 KB; the supplied SVGs are 2 MB).

### Page Pattern

**Header (owner, 2026-11-22, replaces colour-first).** Logo at the start; then one row of text links that staff edit in Admin › Settings › Website (`header_links`, defaults All shades, Bestsellers, Offers, Gift cards, About); then language, search, account, wishlist and bag. **Try on always sits in the middle of the row**, whatever links staff set (the website inserts it at half the list). It is the menu's one action: a plum gradient pill with a soft glow, camera icon and label; below 1024px the row folds into the menu button and Try on stays in the bar as a plum circle. On a product page it opens the camera try-on on the version being looked at, elsewhere on the first bestseller the try-on has; tapped before the try-on has loaded it waits for it ("One moment…"), and without a try-on it opens the shade's page with its preview. Bestsellers (`/shop/bestsellers`) and Offers (`/shop/offers`, only shades below their was-price, with the code chosen in Admin) are real pages; a colour picked inside one stays inside it (`?family=`). The colour families live in the shop filters, the phone menu tiles and the search panel, not the top row. Links never wrap.
- The current page is marked (`aria-current`).
- With seven or more links (Glasses and Eyelashes on) the row tightens at 1320px and folds at 1240px, so it never touches the logo or the wallet balance.
- The phone bar keeps menu, logo, Try on, search and bag.
- The phone menu leads with colour photo tiles.
- Research behind it: every major coloured-lens shop leads with colour, and Baymard puts categories at the first level, not under "Shop". So there are no Daily/Monthly/Studio tabs; those are filters.

**About (short and crisp, 2026-11-22):** four blocks only. (1) Breadcrumb, then the title, a one-line intro and two buttons (Explore the collection, Try on) beside the photo (Admin image slot `media.aboutStory`, shown 4:3). (2) The catalogue in numbers, taken from the API, never typed: shades, colour families, power range and the lowest price. (3) The philosophy beside the three principles as a list, each with an iris in one of the catalogue's colour-family colours. (4) One plum band with the quote and a single button. Don't add blocks that repeat the home page or the footer (colour grid, try-on band, help links).

**Scrolling (2026-11-22):** every page opens at the top. `<html data-scroll-behavior="smooth">` lets Next turn the CSS smooth scroll off during page changes. Scroll anchoring is off on both html and body, because streamed results made the browser follow the footer down. A route whose page sits inside `<Suspense>` gives it a fallback with real height (an empty `.pagehead` or `.shophead`), so Next has a top of the page to scroll to.

**Home (lean):** hero (unchanged) → ticker → shop by colour → bestsellers → try-on band (`#try`) → offer band (`#offers`) → recently viewed. Staff switch and reorder these in Admin › Settings › Website.

**Home with Glasses or Eyelashes on (2026-12-17):** the page stays lens-first (the hero takes turns, below), and each other category that's on gets a spotlight band after the colour families (`spotlights`, `Spotlights` in `components/home/Sections.tsx`): a dark panel with the plum glow (its name, "Choose your *shape*" from its main filter, the Admin description, the main filter as round pictures, its count and lowest price, one button) beside its top three cards. The second band mirrors on wide screens; below 1100px the panel stacks above the cards, two cards on phones. The panel has no photo: the category tiles above already show it. With only Lenses on there are no bands.

**Home hero, "Three acts" (owner, 2026-12-17):** with only Lenses on, the hero is exactly as designed. With more, each category that's on and has a picture takes a turn, Lenses first, then Admin's order:
- Only the plum word changes ("Your eyes, *in any shade / frame / curl.*"), as a crossfade. The h1's text for screen readers names them all ("in any shade, frame or curl").
- The picture crossfades. The card previews the category's products: the drawn lens and colour dots for lenses, the product photo and photo dots for the rest.
- The tag, intro and buttons follow the turn. The facts row has one link per category; the ticker mixes shades with frame shapes and lash styles.
- A glass pill at the picture's top corner holds the tabs (the category names) and a pause button (hidden under reduced motion). Choosing a tab or a dot stops the turns.
- Every changing block keeps all its versions in one grid cell (`.hero__swap`, `.hero__word`), so nothing below it moves.
- Staff control: words in Admin › Website text (`home.heroWord.*`, `home.heroCount.*`); products and pictures from hero slides linked to a product, else the category's top three and its Admin picture.

**Shop listing (owner, 2026-12-16: full redesign):** a black header band with the category's photo and its main filter as round pictures, then one slim row (count, Filters, Sort), then the products. Rules: [pages/shop.md](pages/shop.md).

**Account (owner, 2026-12-16: full redesign):** a black member band with the wallet and points, then the sections in a side list (a list screen on phones). Rules: [pages/account.md](pages/account.md).

**Two black bands only:** `.shophead` and `.accthead` carry on from the black menu, with a plum glow at the inline-end. Other pages keep the plain `.pagehead`.

**Side panel or bottom sheet (`components/Sheet.tsx`):** a native `<dialog>`, from the inline-end on wide screens, from the bottom on phones. For filters and for every add or edit form in the account. The title and buttons stay, the middle scrolls; Escape, the X and a tap outside close it.

**Try-on on cards:** every product card has a small "Try on" pill at the top corner, opposite the leaf curve, for its shown shade. Like every `[data-vto-sku]` button it stays hidden until the try-on confirms that shade.

**The try-on's "Add to cart"** (website and app): with one thing to buy (a frame in one size) it goes straight in the bag (the website opens the bag, the app's message leads to it); on the website so does what is already chosen on the page behind. With a choice left its page opens at that choice and says why (`?pick=power` for a lens, `?pick=item` for a size, a curl, a length or a pack). On the website a page already open on it stays as it is, with what is chosen there, and goes to what is missing. Sold out says so. Quick add on a card follows the same rule, but adds a lens with no power.

**Product page:** the on-eye photo is the first view, filling the stage. The same "Try on" pill sits at its top start corner, opposite the badge; the full-width try-on button stays in the details. Thumbnails never break a word. On phones a fixed buy bar (price plus the action) appears once the main button has scrolled away, after the cookie choice.

**No page reads as a bare form (owner, 2026-11-22):**
- Panels are soft cards (`.panel`: no border, 20px radius, `--bg-2`).
- Long forms use numbered sections (`.sform`, as on the checkout).
- A form page pairs the form with a `Perks` side panel (`components/ui.tsx`): icon, title, a line of text, and optionally a link. Contact shows other ways to reach us plus quick answers from the help pages staff publish. Track shows where to find the number. Account (signed out) shows why to sign in.
- The gift card page shows a live card preview beside the form.
- Fields are checked as people leave them (`:user-invalid`: an outline plus an icon), and the worded errors still show on submit.

**Forms everywhere:** a plain-words label above (14px, 600, not uppercase), a 52px box with 12px corners, a plum focus ring, help and error text under the field.

**Checkout:**
- Focused: no shop menu or footer columns (`#site:has(.co)`); the header shows "Secure checkout".
- Numbered sections; choices are bordered rows, delivery as a list with the price at the end.
- Promo and gift card codes and the courier note fold behind links.
- A sticky summary on wide screens; on phones a folding "Your order · total" at the top.

**Measuring (for Admin › Analytics › Marketing), `src/components/Track.tsx`:**
- Anonymous daily counts only (`POST /store/events`): a visit (arriving from outside; not a reload, Back, or the payment page sending them back), a product view, opening checkout, the try-on opening. Bag adds are counted by the API. Nothing about the shopper is sent or stored, so no consent is needed for these.
- Where they came from (`utm_*` from the landing link, else the referring site, else "(direct)") is kept in memory and, **only when the shopper allowed analytics cookies**, saved for 30 days (first arrival wins) and sent with the order. Turning analytics off deletes it. The cookie banner's Analytics line says this (`cookies.analyticsText`). Campaign names are kept in lower case.
- What is added by the try-on's "Add to cart", at once or after the choice it asked for (`?pick=…` with the same shade), is sent as `from_tryon`.
- Returns: the shopper picks a reason (fixed list, words in the dictionaries under `order.returnReasons`); their own words are optional.

**Loading (`src/components/Skeleton.tsx`):**
- Never an empty area. `<Skeleton shape="…" lang={lang}>` is built from the page's own layout classes (card, pdp, split, lines), so nothing moves when content arrives. Shapes:
  - `shop` (band, pictures, cards);
  - `account` (side list, rows);
  - `grid`;
  - `pdp`;
  - `bag` (bag and checkout);
  - `order`;
  - `rows` (account sections);
  - `page`.
- **Timing:** it fades in after 250 ms. Screen readers hear "Loading…" once. The shimmer stops with reduced motion.
- **Route screens:** `shop/loading.tsx` and `p/[slug]/loading.tsx` give instant feedback on navigation. They take the language from `getLocale()` (root params, safe to prerender); never `useParams()` in a fallback.
- **The home page has no loading screen,** so nothing can show before the hero.

Other pages follow `docs/ia.md`.

---

## Motion

**Stagger List** (Standard) — Trigger: load or scroll | Duration: 300-450ms | Easing: `back.out(1.4)`

```js
gsap.from('.grid-item', { opacity: 0, scale: 0.92, y: 16, duration: 0.4, stagger: { each: 0.06, from: 'start', grid: 'auto' }, ease: 'back.out(1.4)' });
```

**Framework notes:** grid: 'auto' lets GSAP infer rows/columns from a CSS grid layout for a natural wave stagger

- ✅ Combine with from: 'center' for a bento-grid layout to draw the eye inward first
- ❌ Don't use back.out on dense data tables; the overshoot reads as sloppy on informational UI
- ⚡ Group DOM writes; avoid interleaving layout reads (getBoundingClientRect) between staggered tweens

---

## Anti-Patterns (Do NOT Use)

- ❌ Vibrant & Block-based
- ❌ Playful colors

### Additional Forbidden Patterns

- ❌ **Emojis as icons**: use the mockup SVG icon map
- ❌ **Missing cursor:pointer** — All clickable elements must have cursor:pointer
- ❌ **Layout-shifting hovers** — Avoid scale transforms that shift layout
- ❌ **Low contrast text** — Maintain 4.5:1 minimum contrast ratio
- ❌ **Instant state changes** — Always use transitions (150-300ms)
- ❌ **Invisible focus states** — Focus states must be visible for a11y

---

## Pre-Delivery Checklist

Before delivering any UI code, verify:

- [ ] No emojis used as icons (use SVG instead)
- [ ] All icons from the mockup SVG map (stroke 1.4)
- [ ] `cursor-pointer` on all clickable elements
- [ ] Hover states with smooth transitions (150-300ms)
- [ ] Light mode: text contrast 4.5:1 minimum
- [ ] Focus states visible for keyboard navigation
- [ ] `prefers-reduced-motion` respected
- [ ] Responsive: 375px, 768px, 1024px, 1440px
- [ ] No content hidden behind fixed navbars
- [ ] No horizontal scroll on mobile
- [ ] Touch targets at least 44px, no text under 12px
- [ ] `/ar` renders RTL with logical properties, no mirrored-layout bugs
- [ ] axe passes (contrast, labels, ARIA)
