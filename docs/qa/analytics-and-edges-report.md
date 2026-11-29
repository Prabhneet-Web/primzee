# PRIMZEE: analytics wiring and edge-case campaign

**Date:** 2026-11-29
**Scope:** whether every figure in Admin › Reports › Analytics is fed by the shop and admin as it should be, so no analytics are lost; then edge cases a person or a machine would hit in the newest features (points when an order is final, points expiry, Connect Google / Apple) and in tracking.
**Where it ran:** the separate test stack (database `primzee_qa`, API on 8001, shop build on 3100, admin on 5174). The owner's own database and screens were not touched.
**Fixes:** on `feat/rewards-and-connect` (stacked on PR #6), each with a test.

**Verdict:** every analytics figure is connected. Two tracking gaps lost campaign credit or added fake visits; both are fixed. One limit on counting during big campaigns is the owner's call (AN-03).

## Analytics map: what feeds each figure, checked end to end

One of each shop and staff action was done on the test stack, then each Analytics view was read again and compared.

| Analytics figure | Fed by | Checked |
|---|---|---|
| Funnel: visits | The shop, when someone arrives from outside (not a reload, Back or a payment return) | +1 ✓ |
| Funnel: product views | The product page | +1 ✓ |
| Funnel: bag adds | The API, when boxes go in a bag (web, app, try-on, Buy again) | +3 for 3 adds ✓ |
| Funnel: checkouts | The checkout page | +1 ✓ |
| Funnel: orders | Orders taken (paid, or accepted for cash on delivery) | +2 ✓ |
| Try-on adds, orders, sales | Bag lines marked as chosen in the try-on | +1, +1, sales ✓ |
| Try-on opens | The try-on itself, once it runs on the device | Not run here (the test build has no try-on); seen working on the owner's shop with the local try-on |
| Channels (web, app) | The client that placed the order | both ✓ |
| Sources and campaigns | The link that brought the shopper (first in 30 days), with analytics consent | "qa-news / email" ✓; mixed-case campaign stored lower case ✓ |
| Campaign spend, sales per QAR, cost per new customer | Marketing expenses tagged with the campaign | spend QAR 50 matched to the orders; 2.58 per QAR; QAR 50 per new customer ✓ |
| Product interest | Views and bag adds per product, boxes ordered | ✓ |
| Operations: speed, boxes, areas | Shipments and delivery dates | ✓ |
| Operations: left bags | Bags with boxes untouched for a day | Needs a day by design |
| Performance: orders, delivered, new customers, marketing, cost per new customer | Orders, deliveries, expenses | ✓ |
| Customers, Cash and stock, Reorder | Orders, payments, stock | Answer ✓ |

Not a fault: automated browsers ("HeadlessChrome") are not counted, on purpose, so robots and link previews don't inflate visits.

## Findings

**Severity:**
- **Medium:** analytics lost or wrong, or a shopper loses something without warning.
- **Low:** accessibility, tidiness, or something rare.

| ID | Sev. | What happened | Status |
|---|---|---|---|
| AN-01 | Medium | A shopper who arrived from a campaign link and allowed analytics afterwards, from the cookie banner, kept the campaign only in the page's memory. After a reload, or coming back another day, their order counted as "direct", so campaigns that bring later buyers were under-credited. | **Fixed:** allowing analytics now keeps the arrival at once. The browser test fails on the old build and passes on the new. |
| AN-02 | Low | Coming back from the card payment page after buying a gift card counted as a new visit, and could set the payment page as where the shopper came from. Orders were already excluded. | **Fixed:** the gift card thank-you page is excluded like orders. Test added. Wallet top-ups would need the same when they're switched on (they're off until QCB approval). |
| AN-03 | Risk | Shop counts are limited to 1,200 an hour from one internet address. Many phones in Qatar share one mobile-network address, so during a big campaign some visits and views could be dropped without notice. Sales and orders are never affected. | **Owner's call:** a higher limit counts more but makes fake counts easier. Suggest watching the counts during the first campaign. |
| AN-04 | Low | Analytics opened on Performance every time: a refresh lost the chosen view, and a link to Marketing couldn't be shared. | **Fixed:** the view is in the address (`?view=marketing`). |
| AN-05 | Low | Every admin page had two "main" areas for screen readers (the layout's and the page's). | **Fixed:** one main area. The skip link still lands on the content. All 45 admin browser tests pass. |
| RW-01 | Medium | Lowering "points expire after" (say 12 to 3 months) would have taken the points of everyone idle for 3+ months the same night, with no reminder. | **Fixed:** after a change, no points expire sooner than 31 days later, so the 30-day reminder always goes first. Test added. |
| RW-02 | Low | Staff taking points away counted as the shopper being active and pushed their expiry later. | **Fixed:** only earning or using points restarts the clock. Test added. |
| QA-W20 | Low | The new bulk put-away browser test sometimes picked a shelf before the shelf list had loaded, so the Move button stayed off. The screen was right. | **Fixed (test):** it waits for the shelf. 4 runs out of 4 pass. |
| UX-01 | Low | With Google switched on, Google's button (320px wide) made the page scroll sideways on phones, in Account › Profile and on the sign-in panel. | **Fixed:** the button fits the space; rows wrap on phones. Checked in English and Arabic at 390px with axe. |

## Edge cases checked and holding

- **Analytics date ranges** (7 views × 6 ranges):
  - A start after the end, or more than two years, gets "Pick a period of up to two years, start before end."
  - A nonsense date gets a field message.
  - No dates, a future end or a single day all work.
  - Every answer comes in under 120 ms.
- **Campaign names:** links and tagged costs are matched case-insensitively and trimmed, so one campaign never splits into two rows.
- **Points when an order is final:**
  - **Timing:** points come only after the return window; an open return holds them, and a rejected return releases them.
  - **Amount:** returned boxes reduce them, and are never handed out then taken back. Referral points also wait.
  - **No double pay:** a repeat nightly run pays nothing twice, and orders that earned under the old rule aren't paid again. Rewards switched back on never pays out months of old orders.
- **Points expiry:**
  - **The rule:** 12 months without an order takes the whole balance once, and a new order restarts the clock.
  - **Never or nothing to lose:** 0 means never. Negative balances are left alone.
  - **Reminder:** it goes once, exactly 30 days before.
- **Connect Google / Apple:**
  - **Sign-in:** a WhatsApp shopper connects Google, then Google signs in to the same account.
  - **Empty second account:** one made by tapping Google hands over its sign-in and is closed.
  - **Protected accounts:** one with orders, credit or points is never taken over; staff accounts are refused.
  - **Limits:** one Google account at a time, and the last way to sign in can't be removed.
  - **Email:** it's filled only when no one else uses it.
- **Screens:** all 24 analytics views (6 views × English and Arabic × 1440 and 390px) have no accessibility issues, errors, failed requests, sideways scrolling or English left on Arabic screens.

## Not covered

- **Try-on opens in the test build** (it has no try-on). The counting code exists, and the try-on was seen opening on the owner's shop.
- **Real Google / Apple sign-in**, until the owner's IDs are set. The Google button's Arabic text can only be confirmed then.
- **The Flutter app:** when it arrives, it must send the same counts (visits, product views, checkouts), or the funnel will mix app orders with web-only visits.
- **Real traffic at campaign scale** (AN-03).

## Kept fixed

- **Shop:** `e2e/edges.spec.ts` (analytics allowed after landing; payment returns aren't visits), `e2e/orders.spec.ts` (points on the way, worth and expiry).
- **API:**
  - `shopping/tests/test_rewards.py`, 10 tests, including RW-01 and RW-02;
  - `identity/tests/test_identities.py`, 6 tests for Connect.
- **Admin:** `e2e/warehouses.spec.ts`, put-away waits for the shelf list.
