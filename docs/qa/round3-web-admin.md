# PRIMZEE round 3: website, admin and how they connect through the API

**Date:** 2026-12-05 / 06
**Scope:** the shopper website (`primzee-web`), PRIMZEE Admin (`primzee-admin`), and the API between them (`primzee-api`). The Flutter app was tested by another tester. Where a finding's logic is shared, this report says so.
**Where it ran:** the isolated test stack only:
- API on :8001, database `primzee_qa`, Redis db 2;
- website build on :3100;
- admin on :5174.

The owner's stack (:8000, :3000, :5173, database `primzee`) was never touched.

**How:** 6 chartered sessions (SBTM). The tools were Playwright with Chrome (desktop 1440 and phone 390, English and Arabic), direct API calls as the website, the app and each staff role, and read-only SQL on `primzee_qa`. Every bug below was reproduced at least twice before it was filed.

**Already known, not re-reported:** everything in the earlier QA reports. Also the deferred items: Google/Apple sign-in, push notifications, top-ups switched off, no email service, the fake gateway, and WhatsApp not connected.

## Verdict

**Not ready for a public launch.** Settings changes reach the shop at once, and the role matrix holds. But the website quietly breaks for signed-in shoppers 15 minutes after their last full page load. Every buyer is signed in by checkout, because the WhatsApp check is on.

Three more problems need fixing:
- Orders can be charged an amount the shopper was never shown.
- Items staff switch off still sell.
- Wallet amounts can send sub-dirham amounts to the card gateway.

| Severity | Count | IDs |
|---|---|---|
| Critical | 1 | R3-W-01 |
| Major | 7 | R3-W-02 to R3-W-08 |
| Minor | 3 | R3-W-09 to R3-W-11 |
| Polish | 4 | R3-W-12 to R3-W-15 |

Severity scale:
- **Critical:** blocks orders for many shoppers, or loses money.
- **Major:** wrong money, a security gap, a broken staff task, or shoppers misled at the point of paying.
- **Minor:** a misleading promise or a missing label.
- **Polish:** wording, dates, accessibility details.

## Charters and coverage

| # | Charter | Coverage | What was done |
|---|---|---|---|
| 1 | Explore Admin settings, delivery options, pickup points and payment methods with Admin A, the website and `app-config` (as the app), to discover changes that never arrive, arrive late or arrive half-way | **Partial** | Five settings were changed and timed: delivery price and free-from, same-day cut-off, payment methods, return window, gift card amounts. Each reached the website and `app-config` in under 1 second, because the revalidate hook works. Pickup was checked with no point and with its only point switched off (R3-W-09). The COD fee and COD limit were checked (R3-W-10). Home sections, menus, site text and banners were **not** changed hands-on. They use the same revalidate tags, which work for settings. |
| 2 | Explore price, on/off, archive and stock changes while a shopper is on the product page, in the bag and at checkout, to discover stale prices, overselling and dead ends | **Partial** | Prices were changed mid-checkout (R3-W-02). An item was switched off and a product archived while in a bag (R3-W-05). The last boxes were taken mid-checkout (R3-W-04). A price of 0 was set (Question 2). Raising a price above the "was" price crashed (R3-W-08). Near-expiry and recalled batches were **not** run hands-on: code reading shows the nightly write-off removes them from stock. |
| 3 | Explore web orders into Admin and back (pay, pack, ship, deliver, cancel, return, refund), checking Accounts, to discover state or money the two sides disagree on | **Partial** | A card order used a coupon, 500 points, a QAR 150 gift card (through the wallet) and the fake gateway. It was packed, shipped and delivered, then one box was returned to the wallet. The web order page (EN/AR), wallet and points all agree. The Accounts checks pass ("books balance", "records match"). A staff cancel of a paid order raised its refund. A shopper cancelled a COD order. Gift card emails were read in the log. **Not done:** a guest COD order through the WhatsApp code screen in the browser, and issuing a refund to the original card. |
| 4 | Explore human behaviour on the website: triple clicks, two tabs, signing out elsewhere, session expiry, slow network, long text and emoji, axe, phone width | **Partial** | Triple-click on 3G (holds). Two tabs sharing one bag (R3-W-02). Signing out in another tab (R3-W-04). Expiry in one tab and in many tabs (R3-W-01, R3-W-03). Long, emoji and Arabic text into Admin at 390 and 1440 (holds). axe on bag, checkout, order and gift cards, EN/AR, 390/1440 (R3-W-12). **Not done:** back/forward and refresh on the payment page, a keyboard-only pass, switching language mid-checkout (R2-16 covers the kept draft). |
| 5 | Explore money totals with discount, points, wallet, gift card, delivery, the free-delivery threshold, the COD limit and fee, and rounding, to discover totals that don't add up | **Partial** | Wallet decimals (R3-W-06). The free-delivery threshold exactly at 145, and just under after a code (holds, but see R3-W-14). The COD limit at 160 with a fee (R3-W-10). The full mix in the round trip (holds). **Not done:** a promo expiry boundary in Doha time, and per-customer code limits. |
| 6 | Explore access across the connection: order pages, order lookup and the staff role matrix on the newer screens, to discover data shown to the wrong person | **Covered** | Another shopper and an anonymous visitor tried view, cancel, return and pay on someone else's order: all 404. Order lookup with the wrong phone: 404. Five roles were tried against 22 admin endpoints (Wallets, Warehouses, Transfers, Accounts, refunds, approvals, export, audit, settings, staff, gift cards): each matches its permissions, and wallet totals stay finance-only. Gift card codes leak (R3-W-07). |

### Session log (test machine clock, IST; Doha is 2 h 30 behind)

| Time | Tag | Note |
|---|---|---|
| 00:05 | BUG | 3 product tabs opened at once after the access cookie ran out: the second refresh counts as "reuse", the session is revoked and the shopper is signed out (R3-W-03). |
| 00:15 | BUG | The same with 3 admin tabs: staff land on /login (R3-W-03). |
| 00:15 | NOTE | Test setup: Admin A on `localhost:5174` calls `127.0.0.1:8001`, another site, so Chrome drops its Lax cookies and sign-in loops. Bridged in the test harness. Not a product bug, but production must keep the admin and the API on the same site. |
| 00:20 | NOTE | Five settings reach the product page, gift card page and `app-config` in under 1 second. |
| 00:22 | BUG | 3-decimal wallet amounts reach the gateway (R3-W-06). |
| 00:23 | IDEA | Each product page is about 230 KB of HTML: the whole dictionary is serialized into every page. Worth trimming for 3G. |
| 00:35 | BUG | Admin "Set price" at or above the "was" price fails with a 500 (R3-W-08). |
| 00:45 | BUG | A price raised while the shopper is on checkout is charged without a word (R3-W-02). |
| 00:50 | BUG | A switched-off item and an archived product still sell from a bag (R3-W-05). |
| 00:58 | NOTE | Triple-click "Place order" on slow 3G: 1 request, 1 order. Holds. |
| 01:00 | BUG | Two tabs: the bag changed in tab B, and tab A's order took tab B's bag (R3-W-02). |
| 01:10 | BUG | Checkout errors without a field show off-screen (R3-W-04). |
| 01:25 | NOTE | The role matrix holds. |
| 01:27 | BUG | Gift card codes reach marketing staff in full (R3-W-07). |
| 01:40 | NOTE | The full round trip and the Accounts checks hold. |
| 01:50 | BUG | The COD fee is never named (R3-W-10). |
| 01:58 | NOTE | axe: Arabic clean; English flags the logo link (R3-W-12). |
| 02:05 | BUG | Collect in store is promised with no pickup point (R3-W-09). |
| 02:12 | BUG | Same-day cut-off error: a third trigger of R3-W-04. |
| 02:25 / 02:40 | BUG | Checkout and bag turn "empty" after 15 minutes (R3-W-01). |
| 02:45 | NOTE | Cleanup done (below). |

### Debrief

The highest-risk behaviour was in the **seams**: between tabs, between the quote and the order, and between what the bag holds and what the catalogue still sells.

Single actions are solid:
- Double clicks, idempotency, cross-account access and role checks all held.
- Admin settings propagation held.
- The ledger held.

Two root causes explain most of the major and critical findings:
- **The website's sign-in renewal:** R3-W-01 and R3-W-03.
- **Placing an order never compares with what the shopper saw:** R3-W-02, and partly R3-W-05.

## Findings

Order: most severe first. "App too" means the same logic lives in the API or is mirrored in the Flutter app, so the fix belongs in both (owner's parity rule).

### R3-W-01 · Critical · Website sign-in: the bag and checkout turn "empty" 15 minutes after the last full page load

**Area:** website + API auth.

**Steps:**
1. Sign in (any shopper; every buyer is signed in, because the WhatsApp check is on).
2. Add 1 box and open the bag or checkout.
3. Wait until the access cookie expires, 15 minutes after the last full page load. Moving around the site with its own links doesn't reload the page. The test removed the cookie, exactly as the browser does at expiry.
4. On the bag page, press **+**. On checkout, change the payment method, or press **Place order**.

**Expected:** the session renews quietly and the action works.

**Actual:**
- Bag: `PATCH cart/items` answers 200 as a guest, and the page shows "0 pieces · Your bag is empty". A reload brings back 1 piece; the + is lost.
- Checkout: the whole form is replaced by "Your bag is empty" while the header still shows 1.
- Place order: 400 "Your bag is empty. Add a shade to continue.", shown off-screen (see R3-W-04).
- Reproduced 4 times with shoppers +97455572024 to +97455572027.

**Evidence:**
- `shots/expired-bag-plus.png`, `shots/expired-checkout-2.png`
- scripts `t_expire_bag.mjs`, `t_expire_bag2.mjs`, `t_expire_mid.mjs`

All evidence files in this report are under `/private/tmp/claude-501/s/546948625788/scratchpad/r3-web/`.

**Suspected cause:**
- `primzee-api/identity/views.py:90`: the access cookie's `max_age` equals the token life (15 minutes), so the browser deletes it at expiry.
- Cart, quote and orders allow guests. Without the cookie they answer as a guest instead of 401.
- `primzee-web/src/lib/client.ts:103` refreshes only on a 401.
- `/me`, which would get a 401, is asked only once per full page load (`src/components/commerce.tsx:123-131`).

**Suggested fix:** give the access cookie the refresh token's lifetime. The JWT inside still expires, so any request, including guest-allowed ones, gets a 401 and renews through the existing path. Add a browser test that removes or ages the access cookie and then presses + in the bag.

**App too?** No. The app sends a Bearer token, gets a 401 and renews (N-03).

### R3-W-02 · Major · Checkout places the order at a different total than the button shows (price change, or the bag changed in another tab)

**Area:** API orders + website checkout.

**Steps:**
1. Signed in, 1 box (QAR 145). Open checkout and choose Cash on delivery. The button reads "PLACE ORDER · QAR 160".
2. In Admin, set that power's price to 165 (any price below the "was" price, see R3-W-08). Or, in a second tab, press + twice in the bag.
3. Back on checkout, tick the boxes and press Place order.

**Expected:** the order is refused with "Prices or your bag changed. Check the new total." and the fresh total is shown. Or it is placed only if the total still matches.

**Actual:** the order is placed at the new total, with no word:
- QAR 180 (PRZ-26-7M9GHK);
- QAR 175 (PRZ-26-L8BKR5);
- 3 boxes and QAR 435 (PRZ-26-QFHTJQ) after the two-tab change.

The confirmation says "Pay QAR 175 on delivery" right after a button that said 160. With a card, the gateway page shows the new amount.

**Evidence:**
- `shots/price-mid-before-click-2.png`, `shots/price-mid-order-page-2.png`, `shots/two-tabs-order-1.png`
- `t_price_mid.mjs`, `t_twotabs.mjs`

**Suspected cause:**
- `primzee-api/orders/services.py:84-140` (`place_order`) re-prices with `quote()` and never compares with what the shopper accepted.
- `primzee-web/src/components/checkout/Checkout.tsx:257-285` sends no expected amount.
- The quote only refreshes when the page's own choices change.

**Suggested fix:**
- The client sends `expected_amount_due`, the amount on the button.
- The API answers 409 `total_changed` with the new quote when it differs.
- The website and the app show the new total and ask again.

**App too?** Yes. The fix is in the API, and both clients must send the amount.

### R3-W-03 · Major · Opening two or more tabs at once after 15 minutes signs the shopper, or the staff member, out

**Area:** website + admin auth.

**Steps:**
1. Sign in. Let the access cookie expire.
2. Open 3 product pages at once (ctrl-click from the shop, or a browser restoring its tabs). Even 1 product page and the bag is enough. In Admin: ctrl-click Orders, Customers and Stock.

**Expected:** all tabs stay signed in.

**Actual:**
- Each tab renews on its own, with the same single-use refresh token.
- The second renewal is treated as a stolen token (`refresh token reuse; session revoked` in the log).
- Every tab is signed out: the shop shows "Sign in"; Admin goes to `/login?next=/orders`.
- Reproduced twice on the shop (+97455571001, +97455571002) and twice in Admin. The refresh results were [200, 401] and [200, 401, 401].

**Evidence:**
- `shots/tabs-refresh-account-1002.png`, `shots/admin-tabs-after-2.png`
- `t_tabs_refresh.mjs`, `t_admin_tabs.mjs`

**Suspected cause:**
- `primzee-web/src/lib/client.ts:71-85` and `primzee-admin/src/api.ts:18-30` share one renewal per tab only.
- `primzee-api/identity/services.py:432-450` revokes the session on any reuse.

**Suggested fix:** accept the just-replaced refresh token for a short grace period (for example 30 seconds), returning the same new pair. Or share one renewal across tabs (`navigator.locks` or `BroadcastChannel`). The API grace period also covers flaky mobile networks that retry.

**App too?** No. The app is one process and already shares one renewal.

### R3-W-04 · Major · Checkout errors that aren't tied to a field are shown far above the screen; the shopper sees nothing happen

**Area:** website checkout.

**Steps:** at checkout, press Place order after any of these:
- another shopper took the last boxes (409 "This power is sold out.");
- staff moved the same-day cut-off past now (400 "That delivery option isn't available. Choose another.");
- the shopper signed out in another tab (400 "Your bag is empty").

**Expected:** the message shows next to the button, or the page scrolls to it and focus moves there.

**Actual:**
- The message goes into the notice at the top of the form: 848 px above the screen on desktop, 1,737 px on a 390 px phone.
- Focus stays on the page body, and the button just returns to normal.
- After the cut-off error, same-day stays ticked and selectable, because the quote isn't refreshed. Pressing again repeats the same unseen error.
- After signing out elsewhere the message says "Your bag is empty", while the summary lists the item.
- Reproduced with 3 different triggers, on desktop and phone.

**Evidence:**
- `shots/soldout-mid-desk.png`, `shots/cutoff-after-click.png`, `shots/signout-tab-1.png`, `shots/signout-tab-phone.png`
- `t_soldout_mid.mjs`, `t_cutoff.mjs`, `t_signout_tab.mjs`

**Suspected cause:** `primzee-web/src/components/checkout/Checkout.tsx:235-240`: `fail()` only focuses a named field. The notice is at `:424`. No new quote is asked for after an error.

**Suggested fix:**
- Show the message under the Place order button (the summary column), or scroll the notice into view and focus it.
- After any refused order, ask for a fresh quote.
- For a 401 or a lost session, say "You've been signed out. Sign in again to place your order."

**App too?** Check that the app's message for these three cases appears on screen. It uses a toast, which should be fine.

### R3-W-05 · Major · Items staff switch off, and products they archive, still sell from bags

**Area:** API cart and orders.

**Steps:**
1. A shopper has 1 box of a power in the bag.
2. In Admin › Product › Powers and prices, the power is set to **Turn off**. Or the product is set to **Archived**; its page then answers 404.
3. The shopper places the order.

**Expected:** the bag marks the line "no longer available" and checkout refuses it. Adding the same item now is refused with 404 "This item is no longer available.", so this is the shop's own rule.

**Actual:** the order is placed:
- PRZ-26-QWBSZM and PRZ-26-KWTEUX (power switched off);
- PRZ-26-66TKVR (archived product).

Staff have no way to stop sales of an item that is already in bags, for example a quality hold.

**Evidence:** API transcript in the session (cart before and after, order numbers). Repro steps are in this section.

**Suspected cause:**
- `primzee-api/shopping/serializers.py:13-27` (`cart_items`) doesn't filter on the SKU, shade or product status.
- `place_order` (`orders/services.py:108-121`) prices and reserves whatever the bag holds.

**Suggested fix:**
- In the quote and the order, refuse lines whose SKU, shade or product isn't live. Use the same rule as adding to the bag.
- Return them as bag "problems" so the website and the app can show them.

**App too?** Yes. The fix is in the API, and both clients show the problem.

### R3-W-06 · Major · Wallet amounts with three decimals send sub-dirham amounts to the card gateway, and the checkout summary doesn't add up

**Area:** API pricing, wallet and payments; admin wallet credit.

**Steps (browser):**
1. In Admin, give a customer QAR 12.345 goodwill credit. The API takes 3 decimals.
2. The shopper adds 1 box and opens checkout. The wallet is used by itself.
3. Pay by card.

**Expected:** amounts in whole dirhams (2 decimals); the lines add up.

**Actual:**
- Checkout shows Total QAR 160, Wallet −QAR 12.35, To pay QAR 147.66. That adds up to 160.01.
- The gateway is asked for **QAR 147.655** (PRZ-26-X7YUD9). The staff cancel then raised a card refund of 147.655.
- Typing 10.005 in "Amount from wallet" (the field has `noValidate`) gives a card charge of 149.995 (PRZ-26-K57728).
- Finance's wallet total read QAR 769.995.

A real gateway will refuse these amounts or round them. The order and the payment then disagree.

**Evidence:**
- `shots/wallet-3dp-checkout.png`, `shots/wallet-3dp-gateway.png`
- `t_wallet3dp.mjs`, `t_money.py`

**Suspected cause:**
- `primzee-api/shopping/pricing.py:265`: `wallet_amount` is not rounded with `money()`.
- `use_wallet` takes 3 decimals: `shopping/views.py:63-65` and `orders/views.py:47-48`.
- Admin credit takes 3 decimals: `administration/wallet.py:62` and `:118-119`.
- `payments/services.py:44` charges `total − paid` as it stands.

**Suggested fix:**
- Round the wallet and gift card parts to QAR minor units in `quote()`.
- Make the shopper and staff money inputs 2 decimals for QAR.
- Add a check that every card Payment amount has 2 decimals.

**App too?** Yes: the app applies the wallet automatically the same way. The fix is in the API.

### R3-W-07 · Major (security) · Gift card codes are hidden in Admin's screen but sent in full by the API to marketing staff, and they can be spent

**Area:** admin API, gift cards.

**Steps:**
1. A shopper buys a QAR 150 gift card for a friend (fake gateway, paid).
2. Sign in to Admin as an **Operations manager**. That role has `marketing.view`, but not finance or customer data.
3. Open Marketing › Gift cards. The screen shows "…4DA5", but the API response (`GET /api/v1/admin/gift-cards`) holds the full `PRZG-…-4DA5`.
4. Redeem that code into any shopper account's wallet.

**Expected:** staff who don't need the code never receive it (last 4 only); Resend covers the "lost email" case.

**Actual:**
- The code was redeemed into another shopper's wallet (200, QAR 150). That was before the card was even emailed to the friend.
- A second card's full code (`PRZG-J9GC-…-H7R7`) is in the same response.
- The redeemed card then shows "Active" with QAR 0.00 left.

**Evidence:** `shots/ops-gift-cards.png` (masked on screen); the API transcript holds the full codes.

**Suspected cause:** `primzee-api/administration/giftcards.py:20` serializes `code`. `GiftCardsView` is readable with `marketing.view` (`:59`). The masking happens only in the browser.

**Suggested fix:**
- Send `code_last4` only. Search by full code can stay server-side.
- If anyone needs the full code, limit it to super admin and audit each view.

**App too?** No.

### R3-W-08 · Major · Admin: raising a price to or above the "was" price fails with "Something went wrong. Try again."

**Area:** Admin › Product › Powers and prices.

**Steps:**
1. Open Skyline Blue (price 145, "was" 169).
2. Tick a power, type a new price of 169 or 175, and press **Set price**.

**Expected:** either the "was" price is cleared, or a message says "Clear the 'was' price first, or set one above the new price".

**Actual:** `PATCH /admin/skus` returns 500 (a database rule: `skus_compare_at_above_price`), and staff see "Something went wrong. Try again." Every demo item has a "was" price, so any price rise above it is blocked with no way forward. Reproduced twice in the UI (169, 175) and once through the API (245).

**Evidence:** `shots/admin-price-a1.png`, `shots/admin-price-a2.png`, `t_admin_price.mjs`; the API log shows `CheckViolation`.

**Suspected cause:** `primzee-api/administration/catalog.py:667-675`. The "was" check runs only when a "was" price is sent, not when only the price is raised past the stored one.

**Suggested fix:** before the update, refuse with a field message when any selected SKU's stored "was" price is at or below the new price. Or clear those "was" prices in the same save, and say so.

**App too?** No.

### R3-W-09 · Minor · "Collect in store" is promised on the product page (website and app) when no pickup point is open

**Area:** API `app-config`, website and app product pages.

**Steps:**
1. In Admin, add a delivery option with carrier "Customer pickup" and switch it on.
2. Either add no pickup point, or switch the only point off (a closed counter, for example during Eid).

**Expected:** no pickup promise anywhere, as checkout behaves.

**Actual:**
- Checkout doesn't offer it.
- `app-config` lists it, so the website product page says "Collect in store: Complimentary, Next working day". The app's product page lists the same options.
- Reproduced with no point, and with the point switched off.

**Suspected cause:** `primzee-api/administration/views.py:116` lists every active option. `shopping/pricing.py:210-211` drops pickup when no pickup point is active.

**Suggested fix:** apply the same "no active pickup point, no pickup" rule in `app-config`, and refresh the site when pickup points change.

**App too?** Yes. The fix is in the API.

### R3-W-10 · Minor (consumer law risk) · The cash-on-delivery fee is never named; it appears as a higher delivery price

**Area:** API quote, website checkout, order page, admin order.

**Steps:**
1. Admin › Settings: set the COD fee to 10.
2. Put QAR 290 in the bag. The bag says "Complimentary delivery".
3. At checkout, choose Cash on delivery.

**Expected:** a line "Cash on delivery fee QAR 10", or a note on the COD choice.

**Actual:**
- The "Delivery" row goes from "Complimentary" to QAR 10, and the button to QAR 300.
- The COD choice and its note ("Pay in cash or by card to the courier…") say nothing about a fee.
- The order page and Admin show "Delivery QAR 25" for standard delivery (15 + 10).

**Also:** the COD limit is checked **before** the fee. With the limit at 160, a QAR 160 order is offered COD and costs 170.

**Evidence:** `shots/codfee-summary.png`, `t_codfee.mjs`; quote API transcript.

**Suspected cause:** `primzee-api/shopping/pricing.py:242-243` folds the fee into `shipping`, and the quote has no field for it.

**Suggested fix:** a separate `cod_fee` in the quote and the order, shown as its own line on the website, in the app and in Admin. Decide whether the limit includes the fee (Question 3).

**App too?** Yes: both clients show the API's shipping figure.

### R3-W-11 · Minor · The order page tells shoppers to "Message us on WhatsApp", with no link or number

**Area:** website order page.

**Steps:** open any order page. `support_whatsapp` is empty in Settings, which is the default.

**Expected:** a WhatsApp link when a number is set. Otherwise the support email, or a link to Contact.

**Actual:** "Need help? Message us on WhatsApp." is plain text with no link, in English and Arabic.

**Suspected cause:** `primzee-web/src/components/orders/OrderView.tsx:502-504`. The Contact page already builds the `wa.me` link only when a number is set (`app/[lang]/contact/page.tsx:17`).

**App too?** Likely; check the app's order screen.

### R3-W-12 · Polish (a11y) · The logo link's name doesn't match its visible words (WCAG 2.5.3)

The English pages have `aria-label="PRIMZEE home"` on a link that reads "PRIMZEE Colour contact lenses". Voice-control users can't say what they see. axe was otherwise clean on bag, checkout, order and gift cards, in English and Arabic, at 390 and 1440, with no sideways scrolling.

**Fix:** start the label with the visible words, for example "PRIMZEE Colour contact lenses, home".

### R3-W-13 · Polish · Date styles are mixed

- The confirmation box says "05/12/2026" next to a timeline that says "5 Dec 2026, 21:44".
- The Arabic order page shows "05/12/2026، 9:51 م", a 12-hour clock, where English shows 24-hour.
- The gift card email says "Valid until 2027-12-05".

**Fix:** use WEB-06's day-first style everywhere, including emails.

### R3-W-14 · Polish · Wording

- Accounts check: "1 refunds are waiting to be paid".
- The product page says "Free delivery on orders **over** QAR 200", but QAR 200 exactly is free, as the API's rule intends. Use "of QAR 200 or more".
- The same-day refusal says "That delivery option isn't available" without the reason. The quote already has "Same-day delivery is closed for today. Order before 11:00."

### R3-W-15 · Polish · Admin records that are hard to read

- A shopper's own cancellation shows in the order history with no "by" and the reason "cancelled". Staff can't tell it from a colleague's cancellation. Show "by the customer".
- A gift card fully spent shows "Active" with QAR 0.00 left.

## Questions for the owner (not filed as bugs)

1. **Order lookup gives control.** Anyone with the order number and mobile gets the order token from Track. That token lets them cancel or return the order, even a signed-in customer's. Is that intended, or should lookup be read-only for account orders?
2. **A price of 0 is accepted** in Admin with no confirmation. Should 0 need a confirmation?
3. **COD limit and fee:** should the limit include the COD fee (R3-W-10)?
4. **Channel:** Admin's orders list and order page never show web or app, though each order stores it. Do you want it shown?
5. **Banner text:** the strip banners "Complimentary standard delivery" and "Code PRIMZEE10 · 10% off your first order" are free text. They won't change when delivery prices or the offer change. Is that acceptable, or should the strip use the settings?
6. **A switched-off item already in a bag** (R3-W-05): remove it from the bag with a message, or keep it and block checkout?
7. **Refund to wallet:** a refund to the wallet took the card part first (QAR 101 card to wallet, then QAR 24.50 back to the gift-card credit). Is that the order you want?

## What held up

- **Settings reach every client at once:** the product page, gift cards and `app-config` (as the app) update in under 1 second (revalidate hook).
- **Double clicks:** a triple click on "Place order" over slow 3G makes 1 request and 1 order.
- **Access:**
  - Another shopper or an anonymous visitor can't view, cancel, return or pay someone else's order (404).
  - Order lookup with the wrong phone gets 404.
  - Five staff roles match their permissions on Wallets, Warehouses, Transfers, Accounts, refunds, approvals, customer export, audit, settings and staff.
  - Wallet totals are finance-only.
- **The full money round trip:**
  - Coupon, 500 points, a QAR 150 gift card in the wallet and a card payment through the fake gateway.
  - Packed, shipped and delivered, then one box returned to the wallet: QAR 125.50 back.
  - The order page agrees in English and Arabic, including "125 points on 13 Dec".
  - Accounts: debits equal credits, and the books match the shop's records.
- **Long text:** a 120-character mixed Arabic, English and emoji name, a 250-character address and a 480-character note show cleanly in Admin at 390 and 1440, with no sideways scrolling.
- **Free delivery:** the threshold applies to goods after the code (exactly at the threshold: free; under it after a code: paid).

## Not covered

- Guest COD through the WhatsApp code screen in the browser; issuing card refunds; back/forward and refresh on the payment page; a keyboard-only pass; switching language mid-checkout.
- Changing home sections, menus, site text and banners hands-on. The same revalidation was proven for settings.
- Near-expiry and recalled batches mid-checkout; promo expiry at the Doha-time boundary; per-customer code limits.
- Safari and Firefox; real devices; load.
- The Flutter app (the other tester). App parity is flagged per finding.
- `.agents/qa-project-context.md` doesn't exist in the repo. It was not created, because the brief asked for this report only.

## Regression tests to add (when fixing)

These are Playwright on the website unless named otherwise. The scratchpad scripts named in each finding are ready to turn into tests:
- **R3-W-01:** remove the access cookie, then press + in the bag.
- **R3-W-02:** an API test where `expected_amount_due` differs and gets a 409.
- **R3-W-03:** an API test where two refreshes with one token arrive within the grace period.
- **R3-W-04:** an error notice shows in view.
- **R3-W-05:** an API test where an off or archived line is refused.
- **R3-W-06:** an API test where `use_wallet` 10.005 is rounded or refused, and every card amount has 2 decimals.
- **R3-W-07:** an admin API test where `marketing.view` gets no full code.
- **R3-W-08:** an admin API test where a price above the "was" price gets a 400 with a field message.
- **R3-W-09:** an `app-config` test with no active pickup point.

## Settings restored and data left behind

**Restored:**
- Every setting I touched is back to the built-in default with "not edited", as at the start: payment methods, COD limit, COD fee, same-day cut-off, return window, gift card amounts.
- Standard delivery is back to free with no threshold.
- The `qa-pickup` delivery option and the "QA Counter" pickup point were deleted.
- All prices, "was" prices and on/off states are back. Olive Story is live again.

**Cleaned up:**
- 12 open test orders were cancelled by staff ("QA round 3 cleanup"), releasing their stock.
- Wallet credit I gave was taken back (+97455572001, +97455572002).
- Temporary staff `qa-finance@`, `qa-operations@`, `qa-order@` and `qa-inventory@example.com` were removed: switched off and hidden, as Admin does.
- About 37 sessions were revoked: every round 3 shopper session plus my admin@ and support@ sessions.

**Left behind in `primzee_qa` (test data):**
- 26 test shoppers (+97455571001-2, +97455572001-2099) with their cancelled orders and 11 active bags.
- Order **PRZ-26-HEWSUQ**: delivered, 1 box returned to the wallet. That shopper's wallet holds QAR 125.50.
- One card refund of **QAR 147.655** (PRZ-26-X7YUD9) is still "requested". It shows as "1 refunds waiting" in Accounts and is kept as evidence for R3-W-06.
- 3 gift cards bought in testing. One (`…4DA5`) was redeemed into the "QA Insider" shopper's wallet (QAR 150), so its recipient email will carry a spent code. Another (QA Roundtrip) is spent.

**Scratchpad:** all scripts, notes and screenshots are in `/private/tmp/claude-501/s/546948625788/scratchpad/r3-web/`. Cached sign-ins and the temporary staff password file were deleted.

## Status after fixes (2026-12-06)

| Finding | Status | What changed |
|---|---|---|
| R3-W-01 | Fixed | The access cookie now lasts as long as the session. An expired token is still sent, gets a 401 and is renewed. API test. |
| R3-W-02 | Fixed | Website and app send the total on the button. The API refuses a different total (409 `total_changed`) with "Your bag or its prices changed…". API, browser and app tests. |
| R3-W-03 | Fixed | Website and admin renew one tab at a time across tabs (Web Locks). The waiting tab renews with the new cookie. |
| R3-W-04 | Fixed | A refusal shows beside Place order. The totals and bag refresh after any refusal. Signed out in another tab: "You've been signed out. Sign in again…". Browser test. |
| R3-W-05 | Fixed | Items switched off or archived show as sold out in the bag, and the order is refused, naming the shade. API test. |
| R3-W-06 | Fixed | Wallet and gift card parts are rounded down to whole dirhams in the quote. Staff credit takes 2 decimals. API test. |
| R3-W-07 | Fixed | The admin API sends only the last 4 characters of a code. API test. |
| R3-W-08 | Fixed | Raising a price to or above the "was" price gets a field message. API test. |
| R3-W-09 | Fixed | No pickup promise in `app-config` without an open pickup point. API test. |
| R3-W-10 | Fixed | The fee has its own line at checkout, on the order page (website and app) and in Admin, and is stored on the order. It's charged only when the courier collects something. Question 3, default chosen: the limit counts the fee, since the courier carries it. API and app tests. |
| R3-W-11 | Fixed | The order page links to WhatsApp when Settings has a number, otherwise to Contact (website and app). |
| R3-W-12 | Fixed | The logo link is named by its visible words. |
| R3-W-13 | Fixed (6 Dec) | Day first everywhere: the confirmation box ("5 Dec 2026"), a 24-hour clock in Arabic too, and messages ("5 December 2027", in each language) instead of 2027-12-05. API test. |
| R3-W-14 | Fixed | "of QAR 200 or more", "1 refund is waiting", and a same-day refusal now gives its reason. |
| R3-W-15 | Fixed | History says "by the customer"; a spent gift card shows "Used up". |
