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

**A product is always whole (owner, 2026-12-25: "The glasses are cutting"):** a frame, a lash or the eye wearing a lens is never cut by a photo's edge or curve, and nothing lies on it, at any width from 320 to 2560. A photo gets a frame of its own size, never a wide strip.

**Phones (owner, 2026-12-25: "Make sure the mobile view doesn't look clumsy"):**
- One thing leads each screen. At most four text sizes. Nothing is said twice; no empty counts; no label that's true for every item.
- The header is 124px at most with the offer strip, and hides while reading down. What sticks never covers the thing being used.
- A sideways row fades out at its edge; the current item is always in view.
- Targets are 44px, 8px apart; fields use 16px text.

Use logical properties (`margin-inline`, `padding-inline-start`, `inset-inline-end`) everywhere so `/ar` RTL mirrors without overrides.

### Motion tokens

| Token | Value |
|-------|-------|
| `--ease` | `cubic-bezier(.22,.61,.36,1)` |
| `--ease-out` | `cubic-bezier(.16,1,.3,1)` |
| `--ease-io` | `cubic-bezier(.77,0,.18,1)` |
| `--open`, `--close` | the signature's two curves: opening (460 ms) and closing (150 ms) like an eye |

Micro-interactions (hover, press, toggles) take 150–300ms. Page-level choreography (word reveals, drawer 600ms) is kept from the mockup. Every animation is skipped under `prefers-reduced-motion`.

**The signature (owner, 2026-12-25): things open like an eye, from the pupil outwards.** One language everywhere, in `components/open.ts` and `components/ink.tsx`:
- **Opening:** a photo opens from the pupil (a face or eye) or from the middle of the product. Another colour in the same eye: only the iris changes, lids and skin stay. Another person: one quick blink.
- **Ink stroke:** one brush stroke under the current tab or link, which travels to the next one. One ring does the same for round pictures.
- **Where the eyes are** in each catalogue photo is measured once in `lib/eyes.json`; for a photo that isn't there, lists use the usual place and a product page shows it whole, with a fade.
- Real photos only, and only cropped, masked or scaled. Never recoloured.
- What opens on scroll starts just before it reaches the screen, and its photos load ahead, so nothing seems late (owner, 2026-12-25).
- Only `transform`, `opacity`, `clip-path` and `mask` animate. Words, prices and buttons never wait for an animation. What moves on its own rests within about 13 seconds or can be paused.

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

`.card` has no shadow. The photo has the leaf corners; faces, frames and lashes sit on one eye line across a row. Then the name (Playfair, two lines at most), one quiet line of details, the shades, and one row with the price at the start and the bag button at the end. Heart in the photo's upper corner, at most one badge, no brand line when the brand is the shop's own.
- **Mouse:** the second photo opens from the pupil. **Touch:** the shop's switch ("Product / On the face", "Face / Eye") turns every card.
- **Adding from a card** keeps the shopper in the list: a small circle with the product goes to the bag, and a message offers "View bag".
- **Try on** is words on a computer and a round camera button on a phone.

### Inputs and forms

- Every input has a visible `<label for>`; required fields are marked with `*` and `aria-hidden` text.
- Errors appear below the field in `--error`, with `role="alert"` and `aria-invalid`.
- Validate on blur; after a failed submit, focus the first invalid field.
- Inputs are at least 44px tall with a 16px font (prevents iOS zoom); use the `tel`/`email` input types and `autocomplete`.
- A notice (`.notice`) is a tinted box with 14px corners, no line at its side.
- The message at the foot of the screen (`toast`): a confirmation has a tick and goes by itself; a failure (`toast(text, "error")`) has none and stays longer. An open panel would cover it, so close the panel first.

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

The designer's files, never retyped: **white on dark** (header, phone menu, footer, intro, gift card, the app at night), **black on light** (Admin sign-in, packing slips, the app by day). No tagline beside it: it keeps clear space the height of its letters on every side, so the tagline sits lower in the footer and the intro.

- Horizontal logo: 180px at its narrowest (200px from 1280px up). Below that the symbol stands alone, in its small-size drawing (phones under 375px, browser tabs, app icons: on `#0A0A0B`).
- Stacked logo: the app's launch screen.
- Use `<Logo>`: `primzee-web/src/components/Logo.tsx`, `primzee-admin/src/Logo.tsx`, `primzee-app/lib/widgets/logo.dart`. The images are the supplied PNGs trimmed and scaled (about 10 KB; the supplied SVGs are 2 MB).

### Page Pattern

**Header (owner, 2026-11-22, replaces colour-first).** Logo at the start; then one row of text links that staff edit in Admin › Settings › Website (`header_links`, defaults All shades, Bestsellers, Offers, Gift cards, About); then language, search, account, wishlist and bag. **Try on always sits in the middle of the row**, whatever links staff set (the website inserts it at half the list). It is the menu's one action: a plum gradient pill with a soft glow, camera icon and label; below 1024px the row folds into the menu button and Try on stays in the bar as a plum circle. On a product page it opens the camera try-on on the version being looked at, elsewhere on the first bestseller the try-on has; tapped before the try-on has loaded it waits for it ("One moment…"), and without a try-on it opens the shade's page with its preview. Bestsellers (`/shop/bestsellers`) and Offers (`/shop/offers`, only shades below their was-price, with the code chosen in Admin) are real pages; a colour picked inside one stays inside it (`?family=`). The colour families live in the shop filters, the phone menu tiles and the search panel, not the top row. Links never wrap.
- The current page is marked (`aria-current`).
- With seven or more links (Glasses and Eyelashes on) the row tightens at 1320px and folds at 1240px, so it never touches the logo or the wallet balance.
- The phone bar keeps menu, logo, Try on, search and bag.
- **The phone menu, "Eye level" (owner, 2026-12-26).** Black, carrying on from the header: the X stands exactly on the menu button, the language at the other end. One gaze a row: the category's name (Playfair) and count at the start, its picture an eye that opens from its inner corner to the edge of the screen (`--lid`), one after the other. Lenses shows one real iris (a colour family's photo, violet if there is one); the others show their category picture from Admin, placed by her eyes (`lib/eyes`), what she wears whole. Try on is the fourth eye, plum with a camera for its iris, and the only plum there. Below it everything is plain text in two columns. No grey boxes, no round portraits. From 600px it's a 420px panel over the dimmed page.
- It's a native `<dialog>`: it traps the focus, lies over the cookie notice, and its backdrop is the only thing that also covers what iPhones (iOS 26) show above the page and under Safari's bar. Anything full-screen should be one.
- Research behind it: every major coloured-lens shop leads with colour, and Baymard puts categories at the first level, not under "Shop". So there are no Daily/Monthly/Studio tabs; those are filters.

**About (short and crisp, 2026-11-22; moving, owner 2026-12-25):** four blocks only. (1) Breadcrumb, then the title, a one-line intro and two buttons (Explore the collection, Try on) beside the photo (Admin image slot `media.aboutStory`, shown 4:3), which opens like an eye. (2) The catalogue in numbers, taken from the API, never typed; each digit rolls into place. (3) The philosophy, lighting up word by word as she reads, beside the three principles, whose icons draw themselves. (4) One plum band that stays while she scrolls: one real eye after another opens over the last, each in another colour family, then the quote and a single button. Everything follows the scroll, so nothing has to be waited for; without scroll timelines or with reduced motion it stands complete. Don't add blocks that repeat the home page or the footer.

**Scrolling (2026-11-22, 2026-12-25):** every page opens at the top, and Back returns at once to where she was: no `scroll-behavior:smooth` on html, because browsers then glide to that place from the top. A button that should glide asks for it itself (`behavior:"smooth"`, and `"instant"` with reduced motion). Links to a #section land under the header (`scroll-padding-top`); a page whose words stream in needs `<Reveals />` among them for that. Scroll anchoring is off on both html and body, because streamed results made the browser follow the footer down. A route whose page sits inside `<Suspense>` gives it a fallback with real height (an empty `.pagehead` or `.shophead`), so Next has a top of the page to scroll to. Next goes there only once the page itself is in: a loading screen that takes the place of a whole page inside a layout (`shop/layout.tsx`) holds `<ToTop />`, or the footer shows first.

**Home (lean):** hero (unchanged) → ticker → shop by colour → bestsellers → try-on band (`#try`) → offer band (`#offers`) → recently viewed. Staff switch and reorder these in Admin › Settings › Website.

**The middle of the home page (owner, 2026-12-25: "Need better design in this area"):** four spreads from edge to edge, each with one thing larger than life. They touch each other, and words begin 4% from the screen's edge, also on a very wide screen (these bands only; other sections keep `--max`). One black button in each names what's chosen ("Shop Round glasses"); "all" is a text link.
- **Colours** (`Eyes.tsx`): a wall of real eyes, one per colour family, one of them wide open with its shade, price and button. Under 1000px the open eye stays in its place above, with a small round iris for every colour under it: nothing she taps may move away. Admin's family picture decides which shade stands for a family; a family without an eye photo isn't on the wall.
- **Glasses** (`Spread.tsx`): one frame as large as the page before the giant name of its shape; a small worn photo with name and price, never over the name's letters; the shapes as a row of words.
- **Eyelashes** (`Spread.tsx`, `ruler`): the eye wearing the strip from the edge of the screen, and a ruler of hairs from the lightest style to the fullest. Under 700px the ruler is a list of names: its marks would be too narrow to tap.
- **Try on** (`Scan.tsx`): her face over half the screen in two shades with a line to move, plum beside it, and the same eyes in five shades to choose from. The heading's second line lies over her hair, never over an eye.
- They all choose alike (`choices.ts`): pointing at one shows it, a click goes there. By finger the first tap shows, the second goes there, and sliding across shows one after another. Tab shows the one in focus.
- With only Lenses on there are no glasses or lash spreads, and a category whose products have no photo of their own has none either.
- The large pictures are links too. Under 1200px a spread is stacked; between 1000px and 1199px the lash strip stands beside the eye, so both fit the screen with the ruler.

**Home opening (owner, 2026-12-25, replaces "Three acts"):** one large eye. Each category that's on and is worn in a photo takes a turn, Lenses first, then Admin's order.
- Lenses: the iris changes from shade to shade. Glasses and lashes: somebody wearing them. It loops (owner, 2026-12-26: "Should loop and make it little faster"): about 9 seconds a round, each round with the next shades and products. There's a pause button, and any choice stops it; a mouse resting on a category only holds it.
- Only the last word changes ("Your eyes, in any *shade / frame / curl.*"). The h1's text for screen readers names them all.
- Name and price are one link to the product shown. Round dots choose the shade or product.
- **Shop by category**, along the bottom: picture, name, count and lowest price. A mouse resting on one shows it above and a click goes there. On touch, the first tap shows it and the second goes there.
- Which shades: products linked by Admin's home hero banners first, then one shade of each other colour family.

**Splash:** once a visit, the first thing drawn: the logo, the names of what's sold, and one eye that shows each and lands on the opening's own eye. It plays in 1.2 seconds once its pictures are there; when they aren't within 0.4 seconds it's skipped. A tap, a key or a scroll ends it. Check a change by filming it, not by measuring.

**Wording follows what's sold:** the line under the logo, the splash, page titles and the footer are made from the categories that are on ("Lenses · Glasses · Eyelashes"). Never write "lenses" for the whole shop.

**Shop listing (owner, 2026-12-16: full redesign):** a black header band with the category's photo and its main filter as round pictures, then one slim row (count, Filters, Sort), then the products. Rules: [pages/shop.md](pages/shop.md).

**Account (owner, 2026-12-16: full redesign):** a black member band with the wallet and points, then the sections in a side list (a list screen on phones). Rules: [pages/account.md](pages/account.md).

**Two black bands only:** `.shophead` and `.accthead` carry on from the black menu, with a plum glow at the inline-end. Other pages keep the plain `.pagehead`.

**Side panel or bottom sheet (`components/Sheet.tsx`):** a native `<dialog>`, from the inline-end on wide screens, from the bottom on phones. For filters and for every add or edit form in the account. The title and buttons stay, the middle scrolls; Escape, the X and a tap outside close it. The page behind it, and behind the bag drawer, stays where it was.

**Try-on on cards:** every product card has a Try on button for its shown shade. Like every `[data-vto-sku]` button it stays hidden until the try-on confirms that shade.

**The try-on's "Add to cart"** (website and app): with one thing to buy (a frame in one size) it goes straight in the bag (the website opens the bag, the app's message leads to it); on the website so does what is already chosen on the page behind. With a choice left its page opens at that choice and says why (`?pick=power` for a lens, `?pick=item` for a size, a curl, a length or a pack). On the website a page already open on it stays as it is, with what is chosen there, and goes to what is missing. Sold out says so. Quick add on a card follows the same rule, but adds a lens with no power.

**Product page:** the on-eye photo is the first view, filling the stage; a card's photo travels to it. The stage slides by finger, with a thin position line on phones and thumbnails with words on a computer. Below it, measurements and details stand side by side (owner, 2026-12-25: "Too much white space"): the product with its sizes drawn on it, and beside it what it's made of, the rest folded under "More details". Nothing the drawing says is said again. Try on is a chip on the photo on computers, for all three kinds, so the main button is on the first screen. That holds down to a 1280×720 laptop. A worn photo always fills the stage and never zooms in past the frame's arms or a lash's tips (`lib/eyes.json`: the fifth number is where the arms end). On tablets the photo is at most half the screen high. The main button is never grey: without a power or a size it takes the shopper to that choice. On phones a fixed buy bar (photo, price and the same action) shows whenever the main button isn't on the screen, after the cookie choice.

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
- A refused gift card is let go, with its reason; the panel stays open to correct it. A card added to the wallet is used at once.
- A lost connection shows "Try again" and keeps what she typed. Placing an order leaves by a full page load: Next keeps the last pages as they were, and this one was busy.

**Measuring (for Admin › Analytics › Marketing), `src/components/Track.tsx`:**
- Anonymous daily counts only (`POST /store/events`): a visit (arriving from outside; not a reload, Back, or the payment page sending them back), a product view, opening checkout, the try-on opening. Bag adds are counted by the API. Nothing about the shopper is sent or stored, so no consent is needed for these.
- Where they came from (`utm_*` from the landing link, else the referring site, else "(direct)") is kept in memory and, **only when the shopper allowed analytics cookies**, saved for 30 days (first arrival wins) and sent with the order. Turning analytics off deletes it. The cookie banner's Analytics line says this (`cookies.analyticsText`). Campaign names are kept in lower case.
- What is added by the try-on's "Add to cart", at once or after the choice it asked for (`?pick=…` with the same shade), is sent as `from_tryon`.
- Returns: the shopper picks a reason (fixed list, words in the dictionaries under `order.returnReasons`); their own words are optional.

**Loading (`src/components/Skeleton.tsx`):**
- Never an empty area. `<Skeleton shape="…" lang={lang}>` is built from the page's own layout classes (card, pdp, split, lines), so nothing moves when content arrives; the product's is at least a screen high, so the footer never flashes. Shapes:
  - `account` (side list, rows);
  - `grid`;
  - `pdp`;
  - `bag` (bag and checkout);
  - `order`;
  - `rows` (account sections);
  - `page`.
- **Timing:** it fades in after 250 ms. Screen readers hear "Loading…" once. The shimmer stops with reduced motion.
- **Route screens:** `p/[slug]/loading.tsx` gives instant feedback on navigation; under `/shop` the band stays and the list shows `grid`. It takes the language from `getLocale()` (root params, safe to prerender); never `useParams()` in a fallback.
- **The home page has no loading screen,** so nothing can show before the hero.

Other pages follow `docs/ia.md`.

---

## Motion

See Motion tokens and the signature above. No animation library: CSS and Web Animations.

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
