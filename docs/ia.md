# PRIMZEE information architecture

The contract for every shopper surface (PRIMZEE Web now, PRIMZEE App later) and for PRIMZEE Admin. Screens, tabs and options here map one-to-one to `/api/v1` endpoints.

## Decisions (confirmed)
| Topic | Decision |
|---|---|
| Payments | **Cards, Apple Pay and Google Pay (hosted gateway) plus cash on delivery** at launch. Wallets and other methods come later as new values of `payment_method`, with no redesign. |
| Powers | **Power picker with optional Rx.** 0.00 or a power, the same for both eyes or per eye, plus a professional-advice tick box. A prescription upload is optional and never blocks checkout. |
| Language | **English and Arabic (RTL) at launch**, at `/en` and `/ar`. |
| Stock | **Lot and expiry tracked.** Picked at packing, traceable per shipped box, and near-expiry stock is never sold. |
| Sign-in (shoppers, web and app) | **Google, Apple, or phone number with a code sent by WhatsApp only** (no SMS, no shopper email codes). Guests can still check out; a WhatsApp-verified phone is required for COD. A Google/Apple shopper verifies a phone by WhatsApp at checkout. PRIMZEE Admin staff sign in with email and password (staff accounts only, lockout after repeated failures). |

## Research. What the shopper site and admin need

### A1. Findings that change the design
| # | Finding | What we do |
|---|---|---|
| 1 | Qatar optical retailers such as Magrabi QA sell coloured lenses with a **power (sphere) field plus box quantity**, link to an eye test, offer **same-day Doha delivery before 11:00** and free shipping, and mark contact lenses **non-returnable**. | The product page gets a power picker in place of the mockup's "Non-prescription/Prescription" toggle. A same-day cutoff setting drives a delivery promise on the product page and at checkout. Returns are for unopened boxes only. |
| 2 | Coloured-lens specialists list **diameter and graphic diameter**, an **effect** (natural to bold), and whether a shade **suits dark eyes**. On-eye colour depends on the natural iris, which is the top reason for returns. | New attributes added as data: `effect_intensity`, `graphic_diameter`, `suits_dark_eyes` (filterable). "Worn" photos are shot on brown eyes, since most GCC shoppers have dark eyes. VTO "Try on" sits on every shade. |
| 3 | Lens recalls are issued **by lot number and expiry date**. Retailers must find and stop the affected lots. | Lot and expiry are tracked on stock receipts and on shipped items, and near-expiry stock is never sold (decided). |
| 4 | Qatar's e-commerce licence (MoCI Decision 25/2026) requires a displayed **return and exchange policy, complaint handling and consumer-protection info**. The Theqa trustmark is optional. | Add Returns, Terms and Contact & complaints pages, with the licence number in the footer. |
| 5 | Qatar's data protection law (PDPPL) requires processing to be consent-based. It needs an **explicit opt-in for marketing cookies and messages**, and gives rights to access, correct, erase and withdraw consent. | A cookie banner (necessary vs analytics/marketing). An unticked marketing opt-in, stored with its timestamp. Account › Privacy offers export and delete. |
| 6 | Payments: cards are about 39% of Qatar checkout volume. **Cash on delivery** is still used by first-time buyers. Apple Pay is widely supported. QPay/Himyan debit cards need a NAPS-capable gateway. Tabby operates in Qatar. | Cards and COD at launch (decided). The gateway shortlist must support Apple Pay and NAPS/Himyan. |
| 7 | MOPH treatment of cosmetic lenses is unclear in public sources. Eyewa states that a prescription is advised even for 0.00 lenses. | Power picker with optional Rx (decided). Legal check before launch (open item). |
| 8 | Schema product text is in one language only, but Qatar shoppers expect Arabic. | Add `_ar` columns; English and Arabic at launch (decided). |

### A2. Shopper information architecture (web now; the app mirrors it)
**Global elements**
- **Announcement bar**: banner `home_strip`, e.g. PRIMZEE10, free delivery, same-day cutoff.
- **Desktop header**:
  - Left: **Shop ▾** mega menu with the 5 colour families, Daily/Monthly/All, *Effect: Natural/Bold* and 2 featured shades. Then Daily · Monthly · Shade Studio · ***Try on*** (opens VTO).
  - Centre: logo.
  - Right: Offers · About · Search · Account · Wishlist (count) · Bag (count) · ***EN/ع***.
- **Mobile menu**: the same links plus family chips, Account, Wishlist, Orders, *Help/WhatsApp* and *language*.
- **Footer**:
  - Shop (all, daily, monthly, families).
  - Help (*Track order, Delivery, Returns & exchanges, Lens care guide, FAQ, Contact & complaints*).
  - PRIMZEE (About, Shade Studio, Offers).
  - Legal (*Terms, Privacy, Cookie settings*).
  - Newsletter with consent, payment icons, WhatsApp, and the licence/CR number.
- **Overlays**: bag drawer, search, compare tray, toast, cookie banner, floating WhatsApp button.

*Italics = new versus the mockup.*

| Route | In mockup | Sections / tabs | Options and features | API |
|---|---|---|---|---|
| `/` Home | yes | Hero with an auto-cycling shade picker · ticker · Bestsellers (All/Daily/Monthly) · lookbook · statement · Shop by colour family · Shade Studio (illustrated before/after, family, shade, day/evening, *"Try on with camera"*) · Ways to wear (daily / monthly / welcome offer / care) | Hero and banners are managed in admin. Bestsellers come from the `merch_badge` attribute plus 30-day sales. | `banners`, `products?sort=bestselling`, `categories` |
| `/shop`, `/shop/{family\|daily\|monthly}` | yes | Page header with family copy, filter bar, grid | Chips: family, wear, *effect*, *suits dark eyes*, *"in stock in my power"*. Price range, search, sort (featured, price ↑/↓, *newest, bestselling*, A–Z). Result count, load more, empty state. | `products`, `filters` |
| `/p/{product_slug}?shade=` | yes | Breadcrumb · gallery (Lens / Packaging / Worn / Shade preview) · info · accordions · More shades | Shade swatches (variants) · ***Try on*** (hidden if no texture) · ***Power***: "0.00 (no power)…−8.00, same for both eyes", or *"different power per eye"* (R/L, which gives 2 bag lines) · pack size (if more than one) · boxes stepper · price, was-price, Sale · *stock per SKU* ("Only 2 left in −3.00") · *delivery promise* · Add to bag · wishlist · compare. Accordions: Details, Specifications (*diameter, graphic diameter, base curve, water, material, replacement, lenses per box, power range*), *How to wear & care*, Delivery & returns, *Reviews (average, count, verified buyer, write if purchased)*. Medical disclaimer. | `products/{slug}`, `…/reviews` |
| Bag drawer + `/bag` | yes | Lines and summary | Change shade/power (swaps the SKU), quantity, remove, *free-delivery progress bar*, subtotal, secure checkout | `cart` |
| `/checkout` | yes (4 steps) | 01 Contact · 02 Address · 03 Delivery · 04 Payment · summary | Phone required (+974) and email optional; *sign in with Google, Apple or a WhatsApp code, or continue as guest*. *Qatar address* (zone/street/building/unit, optional map pin, saved addresses). Standard (free) / Express (QAR 25) / *Same-day Doha*. Hosted card / Apple Pay / Google Pay, or **cash on delivery**. COD is shown only if enabled and under the COD limit, and it requires a phone verified by a WhatsApp code. Coupon. Consents: terms and returns, *"power as advised by your eye-care professional"* (for powered lines), unticked marketing opt-in. Stock errors shown inline. | `checkout/quote`, `orders` (Idempotency-Key), `orders/{n}/payments` |
| `/order/{n}/confirmation` | yes | Reference, items, next steps | Card orders poll `pending_payment` → `paid` (set to paid by webhook only). COD orders show "Pay QAR X on delivery". | `orders/{n}` |
| `/account` | partly (password → Google / Apple / WhatsApp code) | Overview · Orders · Addresses · Wishlist · *Prescriptions* (if Rx) · *Profile & preferences* (name, language, marketing) · *Privacy* (download / delete) · Linked sign-ins (Google, Apple, phone) · Sign out / *sign out everywhere* | | `me`, `me/addresses` |
| `/account/orders[/{n}]` | yes | List; detail with a timeline (order + shipment events) | Tracking link, invoice (print), Buy again, *Cancel* (before packing), *Request return* (unopened, within the window), *Write review* (after delivery) | `orders`, `…/tracking`, `…/cancel`, `…/returns` |
| `/track` | new | Order number + phone, then a read-only order detail | Guest tracking | `order-lookup` |
| `/wishlist` | yes | Grid | Guests save locally; merged at sign-in | `wishlist` |
| `/compare` | yes | 2 shades side by side | Client-side only | `products` |
| `/about` | yes | Story, manifesto, principles | Static | — |
| `/help`, `/lens-care`, `/delivery`, `/returns`, `/terms`, `/privacy`, `/contact` | new | Static MDX pages (EN/AR) | Contact: WhatsApp, phone, email, complaint form (emailed to support) | `contact` |

Offers is its own page, `/shop/offers` (products with `on_sale=true`, plus the welcome code from `app-config.home_offer`); Bestsellers is `/shop/bestsellers` (`sort=bestselling`). The home `#offers` section stays (updated 2026-11-22). **Later app mapping**: bottom tabs Home · Shop · Try on · Bag · Account, the same screens, push notifications for order steps, and VTO in a WebView.

### A3. Admin information architecture
| Section | Screens | Key actions | Roles (permissions `resource.action`) |
|---|---|---|---|
| Dashboard | Today/7d/30d revenue, orders and average order value. To-do counts: to pack, pending payment, returns, reviews, low stock, expiring lots. Sales chart, top shades and powers, VTO publish status. | — | all (revenue shown only to finance and super admin) |
| Orders | Status tabs (Pending payment, To process, Packed, Shipped, Delivered, Cancelled/Failed, Returned). Search by number, phone or email; date filter. Detail: lines, customer, address, payments and events, shipments and events, history, notes. | Process · print packing slip and invoice · **pack (pick a lot per line)** · create shipment (Aramex label carrying the COD amount, or own same-day delivery with tracking) · mark delivered (COD: also marks cash collected) · cancel (releases stock, refunds if paid) · resend notification | order_manager; support (read) |
| Returns | Queue by status | Approve/reject · receive (condition) · restock if unopened · refund | order_manager; finance (refund); support (create) |
| Catalogue › Products | List (status, category, brand, stock). Editor tabs: Details (EN/AR) · Attributes · **Shades** (variant, swatch hex, family, media by role, **VTO texture and opacity with preview**) · **SKUs** (**generator**: power range × step × pack sizes, giving SKUs with price, compare-at and barcode; bulk price/status edit) · Status (draft/active/archived) | Duplicate, CSV import/export | operations_manager |
| Catalogue › Categories, Attributes, Brands | Category tree; attributes and options (hex); per-category required and variant-axis flags | — | operations_manager |
| Inventory | **Stock grid** (shade × power, per warehouse: on hand / reserved / available) · Receive stock (scan barcode, qty, **lot, expiry**) · Adjust (reason) · Movements ledger · Low stock · Expiring lots · Warehouses | — | inventory_manager |
| Customers | Search; profile (orders, addresses, prescriptions, consents); data requests (export/erase) | — | support, super_admin |
| Marketing | Promotions and coupons (type, value, minimum order, cap, dates, per-code and per-customer limits, first-order flag) with usage; Banners (placement, EN/AR desktop and mobile images, link, schedule); newsletter export | — | operations_manager |
| **Content** (added 2026-11-20: every shopper-facing word and image is admin-managed) | Pages: Home (hero, bestsellers, lookbook, statements, families, Shade Studio, ways to wear, offer), About, Help/FAQ, Lens care, Delivery, Returns, Terms, Privacy. Each has EN/AR fields, images and SEO title/description. Also: colour-family and wear descriptions (on attribute options), product care and delivery text, footer blurb and medical notice (store settings), media library | Edit, preview, publish | operations_manager |
| Reviews | Moderation queue | Approve/reject | operations_manager, support |
| Try-on | Shades with and without a texture, preview, publish log | Publish now | operations_manager |
| Reports | Sales (by day, product, shade, power, web/app, card/COD) · payments and refunds · **COD outstanding vs collected** (reconcile Aramex remittance) · coupons · stock and valuation · expiry; CSV export | Mark COD remittance received | finance, operations |
| Settings | Store (support contacts, announcement, same-day cutoff, return window, reservation minutes, minimum expiry days) · shipping methods · payment methods on/off · notification templates (EN/AR × email/SMS/WhatsApp/push) · app config (minimum versions) · **staff and roles** · **audit log** | — | super_admin |

### A4. Deliberately not in v1 (add when numbers ask)
- Subscriptions and auto-reorder ("Buy again" covers repeat orders).
- Loyalty, gift cards, photo reviews, reviewer eye-colour filter, back-in-stock alerts.
- Abandoned-cart emails, live chat (the WhatsApp link covers it), a blog. Pages are admin-managed (see Content in A3); UI labels such as buttons and form errors stay in code, translated EN/AR.
- OpenSearch, multi-warehouse, multi-currency.

## Sources
- [Magrabi Qatar coloured lens product page](https://magrabi.com/qa-en/color-contact-lenses/leila---leila-monthly-color-contact-lenses---rayana-cosmic-brown-p-191776001) · [Magrabi QA Freshlook (same-day Doha)](https://www.magrabi.com/qa-en/color-contact-lenses/freshlook-one-day-color-contact-lenses-purehazel-p-59485008) · [Eyewa: choosing non-prescription coloured lenses](https://eyewa.com/blog/?p=1242)
- [TTDeye Snowflake Black (dark eyes, diameter)](https://ttdeye.it.com/products/ttdeye-snowflake-black-1-year-ttdeye-snowflake-black) · [Barn2: selling contact lenses online](https://barn2.com/blog/how-to-sell-contact-lenses-online/) · [Lens.com: safe coloured contacts](https://www.lens.com/contact-lenses/safe-colored-contacts/)
- [FDA recall (lot and expiry)](https://www.accessdata.fda.gov/scripts/cdrh/cfdocs/cfRES/res.cfm?id=212775) · [MHRA Acuvue lot recall](https://gov.uk/government/news/contact-lenses-recall-1-day-acuvue-moist-for-astigmatism-mhra-urges-patients-to-check-their-boxes-for-recalled-lots)
- [Tamimi: Qatar e-commerce licensing 2026](https://www.tamimi.com/news/qatar-introduces-new-licensing-requirements-for-e-commerce-activities/) · [Crowell: Decision 25/2026](https://crowell.com/en/insights/client-alerts/qatar-introduces-licensing-framework-for-e-commerce-activities-without-a-physical-premises) · [UNESCWA: Qatar consumer protection](https://unescwa.org/sites/default/files/inline-files/ABLF-2023-consumer-CP-Qatar-english.pdf)
- [Chambers: Qatar data protection 2026](https://practiceguides.chambers.com/practice-guides/data-protection-privacy-2026/qatar) · [Baker McKenzie: Qatar enforcement](https://insightplus.bakermckenzie.com/bm/data-technology/qatar-data-protection-enforcement-update)
- [Sadad: Qatar payments 2026](https://sadad.qa/en/?p=2920814) · [CartDNA: Qatar payment guide](https://cartdna.com/en/shopify-payment-guide/middle-east/qatar) · [Giraffy: BNPL in Qatar](https://giraffy.com/qa/en/finance/bnpl) · [Checkout.com: Tamara](https://cfworker-www.checkout.com/payment-methods/tamara)
- [Medical device registration in the GCC (Qatar)](https://meddeviceguide.com/blog/gcc-medical-device-registration-qatar-kuwait-bahrain-oman-guide)
