# PRIMZEE Shop: full test campaign (and two warehouse follow-ups)

**Date:** 2026-11-28
**Scope:**
- **Part 1:** every page and every shopper flow of the shop, as a guest and signed in, in English and Arabic, on desktop (1440px) and phone (390px).
- **Part 2:** two warehouse follow-ups the owner raised while testing the admin.

**Where it ran:** a separate test database (`primzee_qa`) with its own API (port 8001), shop build (3100) and admin (5174). The owner's own database and admin were never touched.

**Fixes:** on `fix/shop-admin-data` (PR #6), with a test for each.

**Verdict:** ready, once PRs #3 to #6 are merged in order. Nothing found loses money or stock. The worst findings misled shoppers: an order page saying "not found" to a signed-out owner, a return form with no way forward, US-style dates, and line prices that looked discounted twice.

## How it was tested

| # | Session | What it did | Size |
|---|---|---|---|
| S1 | **Page sweep** | Every shop route: home, shop, the 9 colour, wear and offer pages, the 10 products, bag, checkout, wishlist, compare, gift cards, about, contact, track, the 6 help pages, unknown pages and links, and every account tab plus an order. Guest and signed in, English and Arabic, 1440 and 390px. Each view was checked for status, console errors, failed requests, axe (WCAG 2.1 AA, serious and critical), sideways scrolling, one page heading, title, description, canonical and hreflang, pictures without alt text, and English shop words on Arabic pages. Every link found was then opened. | 212 views and 106 links; re-swept after the fixes: 220 views and 120 links with no issues |
| S2 | **Shopper flows** | Signed-in checkout paid on delivery; staff pack, ship and deliver; a return; a review; cancelling; tracking as a guest (right and wrong phone); buying a gift card; the contact form; the newsletter; adding, editing and removing an address; saving the profile and downloading the data; a wrong wallet code; search; the cookie banner; the wishlist; promo codes (wrong and right); the order page signed in and signed out. | 20 flows, run again on fresh orders after the fixes |
| S3 | **Regression tests** | Each finding below that could come back became a browser or API test. | 6 new shop tests, 2 new admin tests, 1 API test extended |

## Findings

**Severity:**
- **High:** money or stock goes wrong.
- **Medium:** a shopper or staff member is blocked, misled, or search engines are misled.
- **Low:** wording, accessibility or tidiness.

All are **before** this work: they already existed on `main`.

| ID | Sev. | What happened | Status |
|---|---|---|---|
| WEB-01 | Medium | No `robots.txt` and no `sitemap.xml` (both 404), although the shop's routing expects them. | **Fixed:** robots keeps search engines out of account, checkout, orders and reorder links; the sitemap lists every shop page in both languages with its twin, and refreshes with the catalogue. Test added. |
| WEB-02 | Medium | The home page, shop, the 9 colour, wear and offer pages, gift cards, about, contact and track had no canonical address. Gift cards, contact and track also told search engines their Arabic version was the Arabic home page. | **Fixed:** each page names itself and its own page in the other language. Test added. |
| WEB-03 | Low | The 6 help pages had no description for search results when Admin's search description is empty (as in the demo data). | **Fixed:** the page's opening words (about 155 characters) are used until Admin sets one. Test added. |
| WEB-04 | Medium | A signed-out shopper opening their order (a link from a message, or a sign-in that ran out) was told "This page has moved on". | **Fixed:** "Sign in to see this order" with the sign-in panel; once signed in, the order loads. Test added. |
| WEB-05 | Medium | Asking for a return with every box count left at 0 showed "Check the highlighted fields" in a passing message, with nothing highlighted: no way forward. | **Fixed:** "Choose how many boxes to return." under the box counts, and the cursor moves to the first count. Test added. |
| WEB-06 | Medium | Order pages showed dates US-style with seconds in English ("11/28/2026, 11:13:21 PM") and with Arabic-Indic digits in Arabic. The account's order list did the same. The wallet, rewards and gift cards already used the Qatar style. | **Fixed:** day first, no seconds ("28 Nov 2026, 23:13"), and Latin digits in Arabic as for prices. Test added. |
| WEB-07 | Medium | With a promo code, each line showed its price after the discount while the subtotal was before it, so QAR 116.10 − QAR 12.90 read as a double discount (the total was right). Same in the bag and on the order page. | **Fixed:** lines show their price before the code, so they add up to the subtotal and the discount is taken once below. Test added. |
| WEB-08 | Low | A shade the shopper had reviewed on an earlier order still offered "Write a review" on every later order, then refused it after the form was filled in. Lenses are bought again every month, so this would come up often. | **Fixed:** the API says which lines are already reviewed; the order page shows "Reviewed". API and browser tests added. |
| WEB-09 | Low | Tracking showed the courier's code ("aramex tracking AWB-…"). | **Fixed:** the courier's name, in both languages ("Aramex", "أرامكس"). Test added. |
| WEB-10 | Low | An expired reorder link's page had no page heading for screen readers. | **Fixed:** the message is the page heading. Test added. |
| WEB-11 | Low | Unknown addresses inside a known section (`/en/p/not-a-product`, `/en/nope`) answer 200 while showing the "not found" page. | **Won't fix:** this is how the shop streams pages; those pages carry noindex, so search engines don't list them. True unknown paths answer 404. Already documented in `catalog.spec.ts`. |
| WEB-12 | Low | Adding an address in the account doesn't fill in the shopper's own mobile number. | **Fixed (6 Dec):** a new address starts with the shopper's own name and mobile, on the website and in the app. |

**Checked, not bugs:** the word "Lenses" flagged on Arabic pages is the brand name "PuraLenses". Pictures and the try-on script failing in the first sweep came from the test setup (picture addresses and the try-on address), not the shop.

## Warehouse follow-ups (owner, during testing)

| ID | Sev. | What happened | Status |
|---|---|---|---|
| QA-W18 | Medium | With one warehouse, the pack panel, bulk packing and Receive stock didn't name it, so staff couldn't see where they were working. | **Fixed:** "Pack in" and "Delivered to" always show the warehouse. Filters still hide with one warehouse, as there is nothing to choose. Test added. |
| QA-W19 | Medium | Boxes with no shelf could only be put away one batch at a time. Stock from before warehouses existed has none, for example 698 batch rows in the owner's local data. | **Fixed:** on the warehouse page's "No shelf yet" tab, tick batches (Find narrows the list, for example to one product) and put them on one shelf together, with progress shown. A batch that can't move says why and the rest still move. Test added. |

## What held up

- **Money paths:** cash on delivery signed in, the wallet used by itself at checkout, the test card gateway for orders and gift cards, promo codes right and wrong, cancelling before packing, and a return from a delivered order all worked.
- **Guest tracking:** the right phone finds the order; a wrong phone gets a plain refusal.
- **Data rights:** the data download holds profile, addresses, prescriptions, reminders, reorder plans, wallet, orders and sessions.
- **Accessibility and layout:** after the fixes, no serious or critical axe issues, no sideways scrolling and one heading per page, in both languages and both sizes.
- **Admin to shop:** the 41 connections checked earlier (PR #6) still hold.
- **Tests:** the full API suite passes (305 tests); the new and touched shop browser tests (13) and the admin warehouse tests (6) pass.

## Not covered

- **Real devices:** Chrome only for this campaign; Safari and Firefox not tested.
- **Real payments and WhatsApp codes:** the fake gateway and the development sign-in were used.
- **The try-on camera:** it needs the try-on service, which the test build left out.
- **Load:** many shoppers at once.
- **People:** a native Arabic speaker's review and a screen-reader pass.

## Kept fixed

- **Shop:**
  - `e2e/seo.spec.ts`: robots, sitemap, canonical and hreflang, and help page descriptions (WEB-01 to WEB-03).
  - `e2e/orders.spec.ts`: a delivered order with day-first dates, the courier by name, "Reviewed", and a return needing a box count; signed out, the sign-in prompt; the reorder link heading (WEB-04 to WEB-06, WEB-08 to WEB-10).
  - `e2e/checkout.spec.ts`: lines add up to the subtotal with a promo code (WEB-07).
  - `e2e/shopper.ts`: the signed-in shopper helpers, now shared by the wallet and order tests.
- **API:** `administration/tests/test_admin_reviews.py` checks the reviewed flag (WEB-08).
- **Admin:** `e2e/warehouses.spec.ts` gains bulk put-away and one-warehouse packing (QA-W18, QA-W19).
