# Design System Master File

> **LOGIC:** When building a specific page, first check `design-system/pages/[page-name].md`.
> If that file exists, its rules **override** this Master file.
> If not, strictly follow the rules below.

---

**Project:** PRIMZEE Admin
**Generated:** 2026-11-20 13:06:22
**Category:** E-commerce operations admin (PRIMZEE brand)
**Design Dials:** Variance 2/10 (Centered / Minimal) | Motion 2/10 (Subtle) | Density 5/10 (Comfortable)
**Revised:** 2026-11-21 for the shop owner and managers, who are not technical users (see "Who uses it"); 2026-11-28 new type (Inter + Playfair titles), warm neutrals, dark menu panel and one design for empty and error states.

---

## Global Rules

> Brand comes from the approved PRIMZEE mockup (plum, noir, Playfair), so staff see the same product family. The generator's slate/emerald palette and Fira fonts were replaced. Since 2026-11-28 the admin's interface face is Inter (the shop keeps Manrope): the owner found Manrope not good enough for a working tool.

### Who uses it (2026-11-21)

The daily users are the **owner and shop managers**, not data-entry specialists. The first version followed the generator's density 8 and was too hard to use. Every screen now follows these rules:

- **Plain words.** No jargon without an explanation: "item" not SKU, "batch" not lot, "lens image" not texture, "colour strength" not opacity, "Activity log" not audit log.
- **One sentence under every page title** (`Typography.Paragraph type="secondary" className="intro"`) saying what the page is for.
- **Grouped menu with counts**: Dashboard and Reports, then Sales, Products and stock, Customers, Marketing, Website, Settings. Badges show waiting work (to pack and ship, returns, refunds, reviews, questions) from `GET /admin/badges`, refreshed every minute.
- **Search in the header** for orders, customers and products.
- **Search everything** (header, Ctrl+K or "/"):
  - The API (`GET admin/search`) covers orders, customers, products and shades, returns, promotions and codes, gift cards, banners, pages, staff, delivery options, pickup points, time windows, colours and options, and reward levels. Each group appears only for roles allowed to open it.
  - The admin itself matches every setting (it opens the setting highlighted), every screen (including plain words like "pickup" or "invite"), and all website text.
  - A new list or setting must be added there too.
- **Editable, not hard-coded.** Business lists (contact topics, stock reasons, reorder and reminder choices), the website's menus and the order of the home page sections are store settings (kinds `options`, `links`, `sections`) edited in Settings › Lists and Home page and menus. Settings is one section at a time with one "Save changes".
- **Daily work in bulk.** Tick orders to print packing slips together, or mark them packed (first-expiring batches, shown for checking first), shipped (waybill per order) or delivered (total cash shown). Order status is a wrapping row of pill buttons with plain counts, not tabs.
- **Adding a product is guided:** name and details → shades and photos → powers and prices → go live (lists what's missing).
- **Reduced motion:** antd's own motion is switched off (`motion: false`), never shortened with CSS; that left pop-ups unplaced.
- **Unsaved work:** a click outside a drawer or dialog never closes it (`ConfigProvider` `mask.closable: false`); Escape, the X and Cancel still do. Long editors use `useUnsaved()` from `format.tsx` (`onValuesChange` sets it, a successful save clears it), and the shell's one `useLeaveGuard()` asks "Leave without saving?" before another screen opens or the tab closes.
- **Role-aware actions:** a role only sees buttons, tabs and links it can use (`useCan()`); a screen the role can open never loads data it may not read. Checked per role by visiting every screen.
- **English and Arabic.** Every label goes through `t("English text")` (`src/i18n.ts`); the Arabic is in `src/ar.ts`, and `node scripts/i18n-check.mjs` must report 0 missing. Arabic switches the layout to right-to-left (`ConfigProvider direction="rtl"`), loads Almarai, and keeps Latin digits (`ar-QA-u-nu-latn`). Lens powers are isolated left-to-right so "−2.00" can't flip.

### Color Palette (revised 2026-11-28, owner: "font and design not up to the mark")

Warm neutrals with a trace of plum, so the greys sit with the brand. The values live once in `src/theme.ts` (antd tokens) and once as CSS variables on `:root` in `src/index.css` (`--ink`, `--muted`, `--page`, `--line`, `--hair`, `--plum`, `--plum-soft`, `--noir`); components use those, never new hex values.

| Role | Hex | Where |
|------|-----|-------|
| Primary (buttons, links in the menu, focus ring) | `#5A2D4E` | `colorPrimary`, `--plum` |
| Text | `#1B181B` | `colorText`, `--ink` |
| Secondary text (6.4:1 on white, 5.9:1 on the page) | `#625D63` | `colorTextSecondary`, `--muted` |
| Page background | `#F6F4F3` | `colorBgLayout`, `--page` |
| Surface (cards, tables, header) | `#FFFFFF` | `colorBgContainer` |
| Border / hairline | `#E6E2E3` / `#EFECEC` | `colorBorder` / `colorBorderSecondary` |
| Menu panel | `#18141A` noir; items `#CFC8CE`, group titles `#9A9199`, current item white on 10% white with a `#E1B9D6` bar on the reading edge | `Layout.siderBg`, `Menu.dark*` |
| Success / Warning / Error / Info | `#2E6B3F` / `#9A5B00` / `#B3261E` / `#2D5A8E`, each with a pinned text and tint for 4.5:1 | `color*Text`, `color*Bg` |

Status colour always comes with a text label and an icon (`Tag` + icon), never colour alone. Tags are soft filled pills (`ConfigProvider tag={{ variant: "filled" }}`).

### Typography (revised 2026-11-28)

- **Inter** for the whole interface (variable, optical sizes; loaded in `index.html`). Base `14px`, line height 1.6. Weights: 400 body, 500 buttons and tags, 600 titles and column heads.
- **Playfair Display 600** for page titles (`h1.ant-typography`, 30px): the brand's voice, used only there. The logo is an image (`src/Logo.tsx`; rules in `design-system/primzee/MASTER.md`). A record's code as its title (an order number, `h1.num`) stays in Inter.
- **Arabic:** IBM Plex Sans Arabic (400–700, loaded only in Arabic) for Arabic letters and for page titles; Latin and digits stay Inter. No letter-spacing or uppercase in Arabic.
- Card titles 15px/600; table column titles 12.5px/600 in the secondary grey; modal titles 18px.
- Numbers in tables use tabular figures (every `.ant-table`); KPI figures stay proportional (`.fig`). Money is formatted `QAR 1,234.500`, with 3 decimals only if the currency needs them.
- No text under 12px.

### Spacing (density 5/10)

| Usage | Value |
|-------|-------|
| Icon gaps | `8px` |
| Card padding | `20px` |
| Gaps between cards | `16px` |
| Page padding | `28px 32px` desktop, `20px 16px` phone |
| Content max width | `1440px`, centred |

AntD: `theme.defaultAlgorithm` (never `compactAlgorithm`), `borderRadius: 10`, controls 38px on desktop and 44px on touch screens (warehouse tablets).

---

## Component Specs (AntD)

- **Layout:** sticky dark `Layout.Sider` (`theme="dark"`, noir) with the white logo and grouped nav filtered by permissions (slides over the page below 992px); white sticky header with a filled search field, the language switch and an account menu; a skip link; `Breadcrumb` on detail pages.
- **Surfaces:** cards 12px radius, 1px hairline border and a barely-there shadow (`0 1px 2px`); pop-ups use the one floating shadow (`boxShadowSecondary`). Radius 8 on controls, 12 on cards, 20 on full-screen cards.
- **When there's nothing to show** (`src/states.tsx`): never antd's `Result` illustrations. `<ErrorState error retry>` words a failed load from what failed: offline ("You're offline", retries by itself when the network returns), the server not answering ("Can't reach PRIMZEE"), no access, not found (with a way back), the server's fault, or the API's own sentence. `<State>` is the same layout for anything else (no access, nothing to print). Icon in a soft 56px tile (plum; red for the server's fault, amber for a refused request), one sentence of what happened, one of what to do, then the button that does it. Failures are announced (`role="alert"`). `page` makes it the whole screen with the logo above (used when the admin can't load who you are; it also offers Sign out).
- **Tables:** server-side pagination, sorting (`aria-sort`) and filters; sticky header; row click opens the detail page; skeleton while loading; `Empty` with an action when there are no rows; `Result` with Retry on error. Lists over 50 rows paginate (no infinite DOM).
- **Forms:** `Form` with visible labels and validation messages below fields (stating cause and fix), the submit button `loading` while saving, and an unsaved-changes confirm when leaving.
- **Destructive actions** (cancel order, refund, delete, archive): `danger` button set apart from the primary, `Popconfirm`/`Modal.confirm` stating the effect, and an "undo" toast where reversible.
- **Feedback:** `message.success` (auto-dismiss 3s, `aria-live` polite) after saves.
- **Icons:** `@ant-design/icons` only (Outlined set), matching antd's own internal icons.
- **Dashboard:** depends on the role. Managers (`reports.finance`) open on **Overview**; other staff open on **Jobs to do**; either can switch (`?view=`). Overview: KPI tiles (value with the currency set small, change with arrow + sign + colour, sparkline, then a footer row per comparison: "The 30 days before … QAR x", "Refunds taken off … QAR y"; three tiles a row at most, so nothing wraps), sales over time (this period solid `#9B3F86` with a light fill, the period before dashed `#8A8690`, legend, tooltip, table view), "Needs attention", best-selling shades with colour swatches, payment and delivery splits, latest orders, running low, and "Money owed and promised" (finance only). Every card has a one-line explanation; KPI tiles have an (i) that works on click, tap and focus.
- **Charts** (one kit, `src/charts.tsx`; axis maths in `src/scale.ts`, checked by `npm test`). Recharts only for time series and sparklines (kept left-to-right in Arabic); ranked bars of named things are plain HTML (`Bars`) so they flip for Arabic and keep exact values visible.
  - **Colour, validated not eyeballed** (dataviz `validate_palette.js` on white): series order `#9B3F86` plum, `#eb6834` orange, `#2a78d6` blue, `#1baf7a` aqua, worst neighbouring pair ΔE 21.9 under colour blindness. Past four series, fold the rest into "Other" (`#B9B4B8`), never a fifth hue. A net or total line is ink (`#3D3A3C`). Magnitude uses the one-hue plum `RAMP` with APCA-picked label ink. Brand plum `#5A2D4E` fails the band (L 0.37) and chroma (0.08): never a data colour.
  - **Form:** one y-axis per chart, never two scales (two measures → two charts, small multiples). Part of a whole → tall segmented bar (`SplitBar`); in vs out → diverging columns from a zero line.
  - **Marks:** bars ≤ 24px, 4px rounded data end (down for negatives), 2px white gap in stacks; 2px lines; only the end point gets a marker and its value (halo-backed); solid hairline grid; axis ticks on clean steps (0 / 5,000 / 10,000…, compact from 10,000); month ticks short with the year at January and the first month.
  - **Reading:** HTML legend (block for bars, stroke for lines) for two or more series; tooltip leads with the value, then the series name; every chart card has a **Table** switch with the same numbers (the relief for aqua's sub-3:1 contrast); refetch dims the last chart instead of flashing a skeleton.
  - **Figures:** KPI values use proportional digits (`.fig`); tabular digits (`.num`) only in table columns. Optional 12-month `Spark` under a figure: grey line, the current period one plum dot.

---

## Style Guidelines

**Style:** Calm, comfortable admin in PRIMZEE colours. No decorative motion, no glass; the only gradient is the soft fill under the sales line.

### Page Pattern

List → detail → action. Every list page has a filter bar, status tabs (where the object has states) and bulk actions.

### Loading (src/loading.tsx, 2026-11-23)

- **Never a bare spinner or grey paragraphs.** `<Loading shape="…">` draws the screen that's coming:
  - `table` where a table goes;
  - `report` (figures, charts, table) and `statement` (money lines);
  - `detail` (order, return, customer) and `form` (editors, settings);
  - `dashboard`, `grid` (images), `rows` (inside a card) and `page` (code still arriving).
- **First load:** `<AppLoading>` draws the menu and header in grey.
- **Timing:** skeletons fade in only after 250 ms, so fast answers never flash. Screen readers hear "Loading…" once (an `<output>`).
- **The bar:** `<TopBar>` (class `loadbar`, 3 px plum) shows while a page or a new period loads for the first time. Background refreshes (badges, data already on screen) don't show it. It runs the other way in Arabic.
- **Tables:** a table with no rows yet shows grey rows cut into columns instead of AntD's spinner (CSS in index.css, for AntD 6's `.ant-spin-spinning > .ant-spin-container` markup). Tables refreshing rows already on screen keep AntD's spinner and dim.
- **Reduced motion:** the shimmer and the bar stop.

### Staff accounts (People › Staff, 2026-11-23)

- **No email.** An owner (`staff.manage`) adds staff with a password they type or make ("Make one": 4×4 characters, no look-alikes) and copy to hand over in person or by message. "Ask them to choose their own password when they next sign in" is ticked by default.
- **Choosing their own:** until they do, the admin shows only "Choose your own password" and the API refuses every other admin call (`password_change_required`).
- **Forgot password = ask an owner:** "Set a new password" on the staff member signs them out on every device at once (sessions are checked on every request, not only when the 15-minute token ends). The sign-in page says so; there is no reset-by-email page.
- **Change password** (account menu): current password, then new twice; other devices are signed out, this one stays.
- The Activity log records adds, resets and changes, never a password.

### Accounts (Admin › Accounts, 2026-11-22)

- **One page, tabs in the URL** (`?tab=`): Overview · Profit and loss · Balance sheet · Cash · Bank · Bills and expenses · Journal · Month end · Sales · Stock. The period is `?from=&to=` with presets in the range picker; this month by default. Staff without `reports.finance` see "Reports" with Sales and Stock only. Code: `src/pages/Accounts.tsx` (shared helpers, overview, statements, cash, expenses, batch costs) and `src/pages/accounts/{Bank,Spending,Books,MonthEnd}.tsx`.
- **Every number comes from the ledger** (`accounting/ledger.py`) via `admin/accounts/*`; the UI never adds up money except to total what's shown.
- **Problems first:** the Overview leads with the ledger's checks (books balance, books vs the shop's records, closed months unchanged, month to close, bank lines unmatched, missing costs...), each with one button that goes where it's fixed. Green "nothing needs attention" when clear.
- **Statements:** lines in plain words, "Less:" for deductions, subtotals bold, zero as "—", change vs the previous period with ▲/▼ and words. Running balances read "QAR 1,200.00 Dr/Cr".
- **Hand-entered money** is only expenses, bills and supplier payments, transfers and adjustments, each in a drawer, deletable with a confirm. Batch costs are set in bulk (pick a shade → one cost → apply); corrections re-value the batch.
- **Closed months:** every date picker greys out closed days (`useLock()`), the header shows "Closed through …", Month end has the checklist (Must fix / Check / Note / Done, icon + word, never colour alone), close with a confirm, reopen = owner only with a reason, history below.
- **Bank:** import a CSV (columns guessed, date format detected, preview with "n of m read"), then each line is Matched, "Looks like … [Match]" or "[Record it]"; the opening balance is offered once from the statement's balance column.
- Tables scroll inside themselves (`scroll.x`) so the page never scrolls sideways at 360px; amounts never wrap mid-number. Tabs overflow into AntD's "…" menu on phones.
- **Analytics** (`src/pages/accounts/Analytics.tsx`, API `accounting/analytics.py`): Performance (KPIs vs previous period, what each order earns, break-even, 12-month charts), Profit (by product/shade/power/payment/delivery/code/first-or-returning; totals must tie to the P&L and say so with a ✓), Customers (new vs returning, repeat rate, lifetime value, cohorts, best customers with masked phones), Marketing (API `accounting/insights.py`: **campaigns with what they cost** (marketing expenses and bills carry a `campaign`, picked in a Campaign field that appears for the Marketing category and suggests names in use), sales for each QAR spent and cost of a new customer, untagged marketing named; visit → order funnel, try-on opens → adds → orders and its share of sales, website vs app, source / medium, looked at vs added vs ordered per product), Operations (**on time** against what the shopper was promised: the end of their delivery window, else the end of the method's last day; pickup = ready to collect; **late right now** with links to the orders; delivery speed as "usually" and "9 in 10 within", packing vs on the road; **return rate per product** for the boxes delivered in the period, with reasons and the return window noted; sales by city or zone; bags left behind), Cash and stock (runway, cash flow, aged money owed both ways, stock cover, slow and expiring stock, **What to reorder** for 30/60/90 days at the last 90 days' pace against sellable stock). Performance compares with the days before or **the same days a year earlier** (switch; the period it compares with is written above the cards), plus a this-year-vs-last-year line chart. Every chart has a screen-reader table; empty states explain what to enter to fill them; zero deductions show "—".
- **Which "sales":** the Dashboard and Marketing count orders when they're **taken** (demand); Accounts and the rest of Analytics count them when **delivered** (the books). Every such figure says which in its help text, and the Dashboard's Sales card shows "Not delivered yet" with a link to Accounts for the same days, so the two numbers reconcile on screen.
- **Every table downloads** (a small "CSV" button in its card header, `?export=<table>`), as the Profit table does.
- **Weekly email** (`accounting.tasks.send_weekly_summary`, Sunday 08:00 Doha): last Sunday to Saturday against the week before, to every active staff member with `reports.finance`, each in their language; Settings › Reports switches it off. Counts are worded without plurals ("Orders late right now: 3") so English and Arabic both read right.
- Sentences set in the `.fig` style (which never wraps) must allow wrapping (`whiteSpace: normal`), or they push 360px phones sideways.
- **Report queries** keep their answer for a minute between tab switches (`staleTime: 60_000`); any successful save anywhere marks them stale (`MutationCache` in `main.tsx`).
- **Keyboard and axe (checked 2026-11-23):** each chart is one Tab stop (Recharts accessibility layer), arrow keys move its tooltip, the focus ring draws inside the chart; axe (WCAG 2.1 A/AA) is clean on the Dashboard, Returns and every Accounts tab and Analytics view, in English and Arabic. AntD's hidden table "measure row" is made `inert` (it copies select-all checkboxes).
- Money cells in tables never wrap (`.ant-table .num { white-space: nowrap }`); wide tables use `scroll={{ x: "max-content" }}` without pinned columns.
---

## Motion

**Scroll Reveal** (Subtle) — Trigger: scroll (viewport enter) | Duration: 300-400ms | Easing: `power1.out`

```js
gsap.from(el, { opacity: 0, y: 12, duration: 0.35, ease: 'power1.out', scrollTrigger: { trigger: el, start: 'top 90%', toggleActions: 'play none none reverse' } });
```

**Framework notes:** Requires the ScrollTrigger plugin registered once via gsap.registerPlugin(ScrollTrigger)

- ✅ Keep the y offset small (8-16px) so it reads as a fade, not a slide
- ❌ Don't reveal below-the-fold content needed for SEO/crawlers as invisible-by-default without a no-JS fallback
- ⚡ toggleActions 'play none none reverse' avoids re-triggering on every scroll direction change

---

## Anti-Patterns (Do NOT Use)

- ❌ Slow updates
- ❌ No automation

### Additional Forbidden Patterns

- ❌ **Emojis as icons**: use `@ant-design/icons`
- ❌ **Missing cursor:pointer** — All clickable elements must have cursor:pointer
- ❌ **Layout-shifting hovers** — Avoid scale transforms that shift layout
- ❌ **Low contrast text** — Maintain 4.5:1 minimum contrast ratio
- ❌ **Instant state changes** — Always use transitions (150-300ms)
- ❌ **Invisible focus states** — Focus states must be visible for a11y

---

## Pre-Delivery Checklist

Before delivering any UI code, verify:

- [ ] No emojis used as icons (use SVG instead)
- [ ] All icons from `@ant-design/icons` Outlined
- [ ] `cursor-pointer` on all clickable elements
- [ ] Hover states with smooth transitions (150-300ms)
- [ ] Light mode: text contrast 4.5:1 minimum
- [ ] Focus states visible for keyboard navigation
- [ ] `prefers-reduced-motion` respected
- [ ] Responsive: 375px, 768px, 1024px, 1440px
- [ ] No content hidden behind fixed navbars
- [ ] No horizontal scroll on mobile
- [ ] Every new label wrapped in `t()`, with Arabic added (`node scripts/i18n-check.mjs` reports 0 missing)
- [ ] Checked in Arabic (right-to-left) as well as English
- [ ] No unexplained jargon; the page has its one-line intro
