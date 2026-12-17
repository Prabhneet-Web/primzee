# PRIMZEE round 3 — shopper app + Admin, through the API

**When:** 2026-12-05/06, 00:04–04:20 (Mac clock, IST; Doha = IST − 2:30). A pause from 00:30 to 03:05.
**Build:** branch `feat/shopper-app` at `35979d4`. No product code was changed.
**Stack:** API B `127.0.0.1:8003` (database `primzee_qa_app`, Redis db 3, DEBUG on), Admin B `localhost:5175`,
try-on `localhost:5180`. The owner's stack and the second tester's stack were not touched.
**Phones:** iPhone 16 Pro Simulator (iOS 18.0) until 01:04, then iPhone SE 3rd gen (iOS 18.0, 375 × 667).
**Not repeated here:** anything in `app-edge-cases.md` (rounds 1–2) and the owner's deferred list.

## Summary

| Severity | Count | IDs |
|---|---|---|
| Critical | 2 | R3-A-01, R3-A-02 |
| Major | 6 | R3-A-03 … R3-A-08 |
| Minor | 8 | R3-A-09 … R3-A-16 |
| Polish | 3 | R3-A-17 … R3-A-19 |

The two critical ones are both in checkout and both reach the website too, because the cause is in the API:

1. A signed-in shopper who sends lenses to another mobile number (her sister, a friend) must confirm that number by
   WhatsApp. Confirming it **moves her whole account to that number**: the other person can then sign in and spend
   her wallet; she gets a new, empty account.
2. A promo code that exists but doesn't apply (the home page's own first-order code, typed by a returning shopper)
   **stays on the bag**. There is no Remove button, and every Place order is refused with the code's message, even
   after emptying the bag.

What worked well: totals agree to the fils between the app's checkout, the app's order page and Admin B (points +
wallet + card; promo + gift card + cash on delivery). Card payment through the test gateway, the payment page with
the app in the background, the closed payment page and its Pay now, staff pack → ship → deliver, a return refunded
to the wallet, and Analytics counting app orders as "App" all behave.

## How it was run

- **The app, used like a shopper:** temporary Flutter driver tests (`integration_test/r3_*.dart`, deleted) that
  tap, type, wait, photograph each step and log what is on screen. They reuse the helpers of `flows_test.dart`.
- **A busy staff member:** a small control server on the Mac (`ctl.py`) signed in to Admin B as
  `admin@example.com` and made the same admin API calls the Admin screens make, at a set moment while the app was
  open. It also paused API B (`kill -STOP`, then `-CONT`), sent the app to the background (the Settings app for a few
  seconds, then back, no restart) and ended the shopper's sessions. Every action is timed in `ctl.log`.
- **Admin B in a browser:** Playwright (Chrome) for the Orders list, an app order's page, Accounts › Analytics and a
  price change. Admin B on `localhost` talks to the API on `127.0.0.1`, a different site, so Chrome would not keep
  the staff cookies; the script carried them itself. (Test-stack wiring, not a product bug.)
- **API probes** (`probe_*.py`) for money rules and second reproductions, with a separate test shopper
  (`+974 5551 2399`, user 66).
- **Two reproductions** for every bug filed: two app runs, or one app run and one API or Admin reproduction.
- **Change of phone:** at 01:04 the owner started `flutter run` from Android Studio on the iPhone 16 Pro Simulator.
  My next run attached to that app and failed. I left it alone, booted an iPhone SE, built from a copy of
  `primzee-app` in the scratchpad so the owner's build folder was never written to, and removed the `r3_*` files
  from the repo. API B also restarted itself at 03:06 because someone edited `primzee-api` files; nothing I tested
  touched that change.

**Evidence** is in `/private/tmp/claude-501/s/546948625788/scratchpad/r3-app/`: `shots/` (full-size screenshots),
`small/` (reduced copies and contact sheets), `prop-live.log`, `prop-cold1.log`, `confirm.log`, `upd-cold.log`,
`orders.log`, `orders2.log`, `guest.log`, `ux-ar-big.log` (driver runs), `ctl.log` (staff actions with times),
`notes.md` (the raw session log), `probe_*.py` (API reproductions), `api-qa-app.log` one level up (API B).

## Charters and coverage

| # | Charter | Coverage | Notes |
|---|---|---|---|
| 1 | Explore staff changes in Admin B (site text, home sections, announcement, price, delivery, payment methods, COD limit, return window, gift card values, same-day cut-off, minimum app version) while the app is open, to discover changes the app never shows, shows only after a restart, or shows differently on product page, bag and checkout | **Covered** | Two directions (change, then put back). Not exercised in the app: delivery slots, pickup points, points and wallet settings, stock and shade on/off |
| 2 | Explore app orders end to end with staff working them in Admin B, to discover wrong totals, stuck states and screens that don't follow | **Partial** | Card (paid, app in background, page closed then Pay now), wallet + points, COD with the WhatsApp code (signed in), staff pack → ship → deliver, return refunded to the wallet, staff packing while the order page is open. Not explored: partial delivery, staff cancelling a paid order, Pay now after the hold expired. The guest COD + gift card + promo path was checked through the API only (my driver started signed in by mistake) |
| 3 | Explore impatient, distracted shoppers on a bad network, to discover duplicate or lost orders and dead ends | **Partial** | Background mid-payment, API stalled during Place order, sessions ended mid-checkout, the same account changing the bag on another device, double tap on Place order, pasted numbers with spaces/dashes and Arabic digits, a 70-character name with emoji. Not explored: killing the app mid-payment, swipe-back mid-flow, Android |
| 4 | Explore money logic in the app against the API's quote and Admin B's records, to discover rounding and boundary errors | **Covered** | Points + wallet + card; promo + gift card + COD; free-delivery threshold with a promo; COD fee with stored value; refund to wallet. Exact COD-limit boundary not tried |
| 5 | Explore every main screen in Arabic with the biggest text on the smallest phone, to discover overflow and cut words | **Partial** | 29 screens, iPhone SE, Arabic, accessibility XXXL. English at normal size on the iPhone 16 Pro during charter 1. Not explored: VoiceOver |

## Session log (short)

| Time | Tag | Note |
|---|---|---|
| 00:04 | NOTE | Stack up. Baseline saved: 63 orders, settings (`settings-baseline.json`), 7 banners, 3 site texts |
| 00:04 | RISK | Admin B (localhost) cannot keep staff cookies from the API (127.0.0.1): sign-in returns 200, then the login page again. Test-stack wiring |
| 00:16 | NOTE | 10 staff changes made while the signed-in app sat on Home |
| 00:16 | BUG | Edited site text, home section order and the new announcement don't show after pull to refresh or background/resume → R3-A-06, R3-A-11 |
| 00:17 | BUG | Product page: price fresh, but delivery prices, payment methods, return days and same-day cut-off old → R3-A-06 |
| 00:18 | BUG | Bag: "Add QAR 82 more for free delivery" while Standard is already free → R3-A-10 |
| 00:19 | BUG | Gift card Pay with a value no longer sold: nothing on screen → R3-A-07 |
| 00:23 | BUG | Admin price at or above the "was" price → 500 → R3-A-08 |
| 00:24 | BUG | Admin Orders: no app/website channel → R3-A-12 |
| 00:29 | BUG | Cancel refused "already being packed" on a cancelled order → R3-A-17 |
| 01:04 | NOTE | Owner's `flutter run` took the iPhone 16 Pro; moved to the iPhone SE (03:10) |
| 03:09 | BUG | Second direction (settings put back): same stale screens, gift card silent again → R3-A-06, R3-A-07 |
| 03:10 | BUG | Home top bar red error once Bestsellers is the first section → R3-A-05 |
| 03:12 | NOTE | Minimum version 9.0.0: open app keeps working; reopened app shows the Update screen → R3-A-16 |
| 03:14 | BUG | Returning shopper tries PRIMZEE10: refused, stuck on the bag, every order refused → R3-A-02 |
| 03:14 | BUG | COD fee taken from the wallet when nothing is collected → R3-A-13 |
| 03:16 | BUG | Masculine Arabic in two shared strings → R3-A-18 |
| 03:20 | BUG | Bag "unlocked free delivery" ignoring the promo → R3-A-09 |
| 03:24 | NOTE | Points + wallet + card order: app and Admin agree to the fils (PRZ-26-5MZ5KE) |
| 03:25 | NOTE | Card paid, app backgrounded on the card page then paid, page closed then Pay now: all fine |
| 03:29 | BUG | Website adds a box; app's Place order (showing QAR 149) places QAR 288 → R3-A-03 |
| 03:30 | BUG | API stalled 38 s at Place order: app says it failed, COD order placed anyway → R3-A-04 |
| 03:31 | NOTE | Sessions ended mid-checkout: clear "signed out" message, checkout turns to guest. Fine |
| 03:50 | NOTE | Order page open while staff packed: still offers Cancel; tap gives the right message. Ship refused a reused waybill (good guard) |
| 03:55 | NOTE | Staff ship + deliver, shopper returns a box to the wallet, staff refund: wallet 0 → 149, points on the way removed. Fine |
| 04:00 | BUG | Order tracking rows with a date and no words → R3-A-15 |
| 04:05 | BUG | Signed-in shopper confirms another number: her account moves to it → R3-A-01 |
| 04:10 | BUG | Arabic + biggest text on the SE: tab bar and other overflows → R3-A-14 |
| 04:12 | NOTE | New shopper, PRIMZEE10 + gift card + COD (API): 290 − 29 = 261, gift card 100, collect 161; Admin agrees; cancel gives the card back |

## Findings

### R3-A-01 — Confirming another mobile at checkout moves the shopper's account to that number
- **Severity:** critical (personal data and wallet money reach another person; the shopper is locked out of her
  account). **Area:** API identity + checkout (app and website).
- **Steps:** 1. Sign in (account with wallet credit and past orders). 2. Add a box, open checkout. 3. Type the
  recipient's mobile (e.g. a sister's, +974 5557 7002) and tap Place order. 4. The app opens "Verify your mobile
  number"; the code goes to the sister's WhatsApp; enter it. 5. The sister signs in to PRIMZEE with her number.
  6. The shopper signs out and signs in with her own number.
- **Expected:** the order's delivery number is confirmed for this order; the account keeps the shopper's number.
- **Actual:** step 4 replaces the account's phone number. In step 5 the sister lands in the shopper's account: her
  name, wallet QAR 300, 4 orders, addresses and prescriptions. In step 6 the shopper gets a new, empty account. The
  code screen never says it changes the sign-in number, and for a card order it says "…to pay on delivery".
- **Evidence:** `probe_phone.py` output (user 66: "sister signed in -> name R3 Probe | wallet 300.000 | orders 4";
  "shopper signs in with her own number -> name '' | wallet 0.000 | orders 0"). In the app: `guest.log` 03:58,
  Sweepy (user 4) typed "+974 5557-7001" and confirmed it; her account's number became +97455577001 (put back
  afterwards).
- **Cause:** `primzee-api/identity/services.py:171-185` (`verify_phone_for` sets `user.phone_number`), reached from
  checkout because `orders/services.py:150-160` accepts an order only when `user.phone_number == phone`.
  App: `checkout_controller.dart` `needsCode` / `_confirmPhone` and `sign_in_controller.dart` `verifyOnly`.
- **Fix:** confirm the order's number without touching the account (a verified-number record per user, or a short-lived
  "this number is confirmed" token the order checks). Change the account's own number only from Profile, with a clear
  warning. Fix the copy (`checkout.codVerify` is shown for card orders).
- **Website:** yes, same API.

### R3-A-02 — A code that doesn't apply stays stuck on the bag; every order is then refused
- **Severity:** critical (a returning shopper can't place any order in the app or on the website, with no way out
  on screen). **Area:** API cart coupon + checkout (app and website).
- **Steps:** 1. As a shopper with an earlier order, open checkout. 2. "Have a promo or gift card code?" → type
  PRIMZEE10 (the home page offers it with Copy code) → Apply. 3. Tap Place order. 4. Go back, empty the bag, add a
  shade, check out again, tap Place order.
- **Expected:** the code is refused and not kept, or kept with a Remove button; the order goes through without it.
- **Actual:** "This code is for your first order only." under the field, no Remove. Place order → the same message,
  every time, including after emptying and refilling the bag (step 4). Clearing the field and tapping Apply does
  nothing. Seen three times in the app (orders runs 1–3; the card, background and close steps were all refused
  until I removed the code through the API) and once through the API.
- **Evidence:** `shots/o-00a-code-refused.png`, `orders.log` ("place refused … summary=This code is for your first
  order only.", "after clearing the field: … same"), `probe_coupon_sweepy.py` output (apply → place 400
  `coupon_invalid` → refill → place 400 → `DELETE /cart/coupon` frees it).
- **Cause:** `primzee-api/shopping/services.py:149-162` attaches any existing code; the quote then returns
  `coupon_code: null` with `coupon_error`; `orders/services.py:128-129` refuses the order while the bag holds it.
  App: `lib/widgets/checkout_codes.dart:43,52-60` shows Remove only when the quote's `coupon_code` is set. Website:
  `Checkout.tsx:803` has the same rule.
- **Fix:** don't attach a code that fails `coupon_problem` (keep only "spend QAR X more" codes, if wanted), or let
  place_order ignore a code that doesn't apply; and show Remove whenever the bag holds a code (also when the code
  section opens collapsed on return).
- **Website:** yes.

### R3-A-03 — The order is placed for the bag the server holds, not the total on screen
- **Severity:** major (the shopper pays, or owes the courier, more than she agreed to). **Area:** API + checkout.
- **Steps:** 1. App: one box in the bag, open checkout (Place order · QAR 149). 2. The same account adds another
  shade on the website (or staff raise a price in Admin). 3. In the app, tap Place order without leaving the page.
- **Expected:** the app is told the bag or price changed and shows the new total before anything is placed.
- **Actual:** the order is placed for both boxes: PRZ-26-XA5KKG, QAR 288, cash on delivery, while the button said
  QAR 149. The thank-you page shows 288 afterwards.
- **Evidence:** `shots/o-17-placed-after-web.png`, `orders.log` ("ADMIN ORDER PRZ-26-XA5KKG total=288.000 … (app
  showed 149.000)"). Second time via API: `probe_stale.py` (quote 119 → website adds 2 boxes → order 409).
- **Cause:** `PlaceOrderInput` has no expected total; `orders/services.py` `place_order` re-prices the live bag.
  App: `checkout_controller.dart` `place()` sends no total.
- **Fix:** send the total (or a quote id/hash) the shopper saw; the API refuses with "Your bag changed" and the new
  quote when it differs. Both clients refresh the page on that answer.
- **Website:** yes (same API, same request).

### R3-A-04 — Slow API at Place order: the app says it failed, the cash-on-delivery order goes through
- **Severity:** major (an order the shopper believes failed is packed and delivered). **Area:** app checkout.
- **Steps:** 1. Signed in, cash on delivery, tap Place order. 2. The API doesn't answer for 38 s (paused), then
  carries on. 3. The shopper goes back to the bag.
- **Expected:** the app keeps waiting or says "We're checking whether your order went through", then looks the
  order up with the same key and opens it.
- **Actual:** after 30 s: "We couldn't update your bag. Try again." (the bag's wording) and the checkout stays. The
  API then places the order (PRZ-26-YKDBGF; again PRZ-26-QPSU4Y). The bag still shows the box until reloaded, then
  "Your bag is empty", with no word about an order. Only a second tap on the same page would have found it.
- **Evidence:** `orders.log` / `orders2.log` ("down: … summary=We couldn't update your bag. Try again."; "newest
  orders: PRZ-26-YKDBGF processing"), `shots/o-18-down-failed.png`, `shots/o-20-bag-reloaded.png`, `ctl.log`
  03:30:13–03:30:51.
- **Cause:** `checkout_controller.dart:280-284` (`catch (_)` sets `bag.failed`) with the 30 s timeout in
  `api_service.dart`; the cart isn't reloaded and the order isn't looked up.
- **Fix:** on a timeout at Place order, retry the same Idempotency-Key automatically (or poll `GET /store/orders`
  for a just-placed order) before saying anything; use an order-specific message; reload the bag.
- **Website:** probably not (no 30 s client timeout), not tested.

### R3-A-05 — Home top bar breaks when staff put another section first
- **Severity:** major (a normal Admin setting breaks the first screen for every app user). **Area:** app Home.
- **Steps:** 1. Admin › Shop settings › Home page sections: move Bestsellers above the hero. 2. Open the app.
- **Expected:** Home starts with Bestsellers under a frosted top bar with search, logo and wishlist.
- **Actual:** GetX "improper use" error in the top bar. Debug: a red error box over the bar. Release: the error
  widget ("Something went wrong here…") fills the bar; search and wishlist are gone.
- **Evidence:** `shots/c-05-min-version-resumed.png` (iPhone SE); `confirm.log` and `orders.log` ("improper use of
  a GetX … home_screen.dart:44").
- **Cause:** `lib/presentation/home/screen/home_screen.dart:44-45`: the `Obx` reads `controller.solid` only after
  `sections.firstOrNull == 'hero'`, so with another section first it reads no observable.
- **Fix:** read the observables first (`final solid = controller.solid.value, has = shop.products.isNotEmpty;`) or
  drop the `Obx` when the hero isn't first.
- **Website:** no (app only).

### R3-A-06 — The open app never picks up Admin changes; product page and checkout disagree
- **Severity:** major (shoppers see delivery prices, payment methods, return days and gift values that are no longer
  true, for as long as the app stays open). **Area:** app config and words.
- **Steps:** 1. Open the app. 2. In Admin: Express QAR 25 → 31 (free over 400), Apple Pay off, return window 14 → 7,
  same-day cut-off 11:00 → 00:01, gift values → 150/250, home sections reordered, a site-text edit. 3. In the app:
  pull to refresh Home, send the app to the background and back, open a product, the bag, checkout, gift cards.
- **Expected:** what Admin says ("Turn a method off to hide it everywhere") within a short time, at least after a
  pull to refresh or a return to the app; product page and checkout the same.
- **Actual:** product page: "Express delivery: QAR 25", "returned within 14 days", "Secure checkout: card, Apple
  Pay, Google Pay or cash on delivery", "Order before 11:00 for same-day". Checkout (live): Express QAR 31, no Apple
  Pay, same-day closed. Gift cards: 100/200/300/500. Home order and the edited words unchanged. Only a full restart
  picks them up. Reproduced in the other direction too (settings put back while open: product page still without
  Apple Pay while checkout offers it).
- **Evidence:** `shots/live-08-product-details.png`, `shots/live-11-checkout-payment.png`,
  `shots/live-12-gift.png`, `shots/c-03-product-details.png`, `shots/c-04-checkout-payment.png`, `prop-live.log`,
  `confirm.log`, `prop-cold1.log` (restart: all new).
- **Cause:** `lib/services/config_service.dart:21-35` and `lib/services/words_service.dart:31-50` fetch only at start
  and on a language switch; no app-lifecycle listener anywhere; Home's pull to refresh
  (`home_controller.dart:33`) skips them. Product page reads the cached config (`product_screen.dart:57-66`,
  `widgets/product_details.dart:70-72`), as do gift cards (`gift_cards_controller.dart:43-45,54`).
- **Fix:** refresh config and site text on resume (and on Home pull to refresh), throttled to e.g. once a minute;
  make the screens read them reactively. Words fetched at start should trigger a redraw.
- **Website:** probably not (pages are rendered per request); covered by the other tester.

### R3-A-07 — A refused gift card purchase says nothing
- **Severity:** major (Pay stops spinning and nothing happens; the shopper can't tell why). **Area:** app gift cards.
- **Steps:** 1. Open Gift cards. 2. Staff change the values, or switch off the chosen payment method, while it's open
  (or the app still holds old values, R3-A-06). 3. Fill the form, tap Pay.
- **Expected:** the API's reason ("Choose one of the gift card values: QAR 100, QAR 200, QAR 300, QAR 500.") shown.
- **Actual:** no message anywhere on the page (not in the widget tree), top or bottom.
- **Evidence:** `shots/live-13-gift-after-pay.png`, `shots/c-01-gift-after-pay.png`,
  `shots/c-02-gift-after-pay-bottom.png`; `confirm.log` ("errors={amount: …} message anywhere in the tree=false").
  The API answers `payment_method_unavailable` the same way for a switched-off method (probe at 04:13).
- **Cause:** `gift_cards_controller.dart:92-93` sets `errors['form']` only when the API names no field; the screen
  (`gift_cards_screen.dart:48,64,235`) shows only the text-field names and `form`, so `amount`, `send_on` and
  `payment_method` errors vanish.
- **Fix:** always show `e.message` as the form message (as the website does), and refresh the values and methods.
- **Website:** no (`GiftCards.tsx:98-100` always sets the summary).

### R3-A-08 — Admin: setting a price at or above the "was" price gives "Something went wrong"
- **Severity:** major (staff can't end a sale the obvious way; the error doesn't say why). **Area:** API / Admin
  › Products › Powers and prices.
- **Steps:** 1. Ash Brown, a power at QAR 119 with "was" QAR 139. 2. Tick it, New price 139, Set price.
- **Expected:** a clear message ("Clear the 'was' price first, or set a lower price"), or the was price cleared.
- **Actual:** API 500 (`skus_compare_at_above_price` check constraint); toast "Something went wrong. Try again."
- **Evidence:** `shots/a-set-price-139.png`; `api-qa-app.log` (`CheckViolation … skus_compare_at_above_price`, three
  times: API 189 and UI 139).
- **Cause:** `primzee-api/administration/catalog.py:667-675` checks the was price only when one is sent.
- **Fix:** when only a price is sent, refuse with a field message if any chosen SKU's was price is ≤ the new price
  (or clear those was prices, if the owner prefers).
- **Website:** n/a (Admin).

### R3-A-09 — Bag says "You've unlocked free delivery" when the promo takes the bag under the threshold
- **Severity:** minor. **Area:** app bag.
- **Steps:** Express free over QAR 400; bag 3 × Iris Haze = QAR 405 with PRIMZEE10 (−40.50).
- **Expected:** "Add QAR 35.50 more for free delivery" (the threshold counts goods after the code).
- **Actual:** the bar compares QAR 405 and says unlocked; checkout charges Express QAR 31.
- **Evidence:** `probe_free.py` output (bag subtotal 405, discount 40.5, threshold 400; checkout Express 31).
- **Cause:** `lib/widgets/free_delivery_bar.dart:15` uses `subtotal`; the website (`BagView.tsx:31`) adds back the
  discount.
- **Fix:** `need - (subtotal - discount)`, as the website.
- **Website:** no.

### R3-A-10 — "Add QAR 82 more for free delivery" while a delivery option is already free
- **Severity:** minor. **Area:** API quote (both clients).
- **Steps:** Standard delivery QAR 0, Express QAR 31 free over 400; bag QAR 318.
- **Expected:** no "add more" nudge (delivery is already free), or one that names Express.
- **Actual:** "Add QAR 82 more for free delivery". Seen in two runs (`live-09-bag.png`, `prop-cold1.log`).
- **Cause:** `primzee-api/shopping/pricing.py:246-251,289`: `free_shipping_from` is the lowest threshold of any
  method, ignoring that another method costs nothing.
- **Fix:** send no threshold when the cheapest available method is already free (or send it with the method name).
- **Website:** yes.

### R3-A-11 — The announcement strip never shows in the app
- **Severity:** minor (parity). **Area:** app Home.
- **Steps:** Admin › Banners: an active "Announcement strip" (`home_strip`) banner. Open the app, pull to refresh,
  restart.
- **Expected:** the strip, as the website's header shows it.
- **Actual:** not shown anywhere, even after a restart.
- **Evidence:** `prop-live.log` / `prop-cold1.log` ("sees strip=false"); the app only fetches `home_hero` and
  `category_top` (`home_controller.dart:35`, `shop_controller.dart:65`); website `layout.tsx:69`.
- **Fix:** fetch `home_strip` and show it above Home (and refresh it with R3-A-06).
- **Website:** shows it.

### R3-A-12 — Admin orders: no app/website channel, and payments without amounts
- **Severity:** minor. **Area:** Admin Orders + order page (API staff order).
- **Steps:** open Orders, then an app order (PRZ-26-5MZ5KE: points 278 + wallet 50 + card 242.44).
- **Expected:** staff can see the order came from the app, and how much each payment was.
- **Actual:** the list has no channel column or filter and says "Every order from the website."; the order page has
  no channel (the staff order API has no `channel` field); Payment shows "Method: Card", "Discount −QAR 5.56",
  "Paid from the customer's wallet · Paid", "Card · Paid" with no amounts and no mention of points. Only Accounts ›
  Analytics › Marketing counts channels (App QAR 1,176.44, 7 orders — correct).
- **Evidence:** `shots/a-order-PRZ-26-5MZ5KE.png`, `shots/a-orders.png`, `orders.log` ("keys-have-channel=false").
- **Cause:** `administration/orders.py:182` (`StaffOrderSerializer`) lacks `channel`; `pages/Orders.tsx:167`;
  `pages/OrderDetail.tsx:396-410` doesn't print `p.amount`.
- **Fix:** add `channel` to the staff order and a column/filter; show each payment's amount and "Points (278)".
- **Website:** n/a.

### R3-A-13 — Cash-on-delivery fee charged when the wallet or a gift card pays everything
- **Severity:** minor (fee is QAR 0 today). **Area:** API quote.
- **Steps:** COD fee QAR 10; wallet QAR 300; one box QAR 119; payment Cash on delivery.
- **Expected:** no COD fee when nothing is collected on delivery.
- **Actual:** total 129, wallet pays 129 (card: 119). Both clients keep COD selected under "covered".
- **Evidence:** `probe_codfee.py` output.
- **Cause:** `shopping/pricing.py:242-243` adds the fee whenever COD is chosen.
- **Fix:** add the fee only when an amount is left for the courier (or switch the method when covered).
- **Website:** yes.

### R3-A-14 — Arabic with the biggest text on the iPhone SE: tab bar and other overflows
- **Severity:** minor (accessibility). **Area:** app layout.
- **Steps:** iPhone SE, Settings › Larger text at the maximum, app in Arabic; walk Home, Shop, product, bag, account.
- **Expected:** words wrap or shrink; nothing overlaps or is cut.
- **Actual:** tab bar labels overflow and run together on every tab screen ("الرئيس تسوّق", overflow stripes);
  Home colour families overflow by 15 px; the hero's "New season · 30 shades" pill sits on the logo; bag:
  "الدفع ..." (Secure checkout cut) and the shade chip cut before the power; account wallet "249 ر." / "ق." split
  over two lines; "Same for both eyes" clipped on the product page.
- **Evidence:** `small/sheet-ar1.png`, `small/sheet-ar2.png`, `shots/ar-big-*.png`, `ux-ar-big.log` (two runs:
  "OVERFLOW … app_tab_bar.dart:83" 24 px, "colour_families.dart:56" 15 px).
- **Fix:** tab labels `maxLines: 1` + `FittedBox`/ellipsis (or hide labels above a text size), cap the bar's text
  scale; let the colour-family cards grow; keep "ر.ق." together (a no-break join) and keep the power visible in the
  bag chip.
- **Website:** not checked here.

### R3-A-15 — Order tracking shows steps with a date and no words
- **Severity:** minor. **Area:** app order page.
- **Steps:** staff ship and deliver an order in Admin; open it in the app (English or Arabic).
- **Expected:** "On its way", "Delivered" under "Track with Aramex".
- **Actual:** two rows with only a date.
- **Evidence:** `shots/ar-big-20-order-down2.png` (PRZ-26-ZNX9N8); API events have `description: ""`.
- **Cause:** `order_screen.dart:276` uses `e['description'] ?? e['status']`; `""` isn't null, and the status
  (`in_transit`) has no words.
- **Fix:** fall back when empty and translate the status (`order.tracking.<status>`).
- **Website:** shows no event list.

### R3-A-16 — Update screen: no way out after staff correct the minimum version
- **Severity:** minor. **Area:** app start.
- **Steps:** Admin minimum iOS version 9.0.0 → reopen the app → Update screen. Staff set it back to 1.0.0.
- **Expected:** "Try again" (or a re-check on resume) lets the shopper in; an App Store link when it exists.
- **Actual:** the Update screen stays until the app is force-closed; no button. An app already open is never sent
  there (raise + background/resume: still shopping).
- **Evidence:** `upd-cold.log` ("route=/update … A new version of PRIMZEE is ready"), `confirm.log` ("after raise +
  resume: route=/home updateRequired=false").
- **Cause:** `config_service.dart:25-27` decides once at start; `update_screen.dart` has no action.
- **Fix:** re-check on resume and offer Try again. (The store button is already deferred.)
- **Website:** n/a.

### R3-A-17 — "Already being packed" for orders that are cancelled, shipped or delivered
- **Severity:** polish. **Area:** API cancel (both clients).
- **Steps:** cancel an order that staff already cancelled (or shipped).
- **Actual:** "This order is already being packed. Contact us to change it." (Arabic too).
- **Evidence:** probe on PRZ-26-A69DZA (EN/AR).
- **Cause:** `orders/views.py:229-230`, `orders/services.py:307-308`: one message for every status.
- **Fix:** a message per status ("already cancelled", "already on its way").
- **Website:** yes.

### R3-A-18 — Two shared Arabic strings speak to the shopper in the masculine
- **Severity:** polish. **Area:** shared dictionary (`primzee-web/.../ar.json`, copied to the app).
- **Actual:** `order.returnChoose` "اختر السبب" (should be "اختاري السبب"); `gift.check` "تحقق من الرصيد"
  ("تحققي من الرصيد" or "التحقق من الرصيد").
- **Website:** yes.

### R3-A-19 — The app never shows the quote's points or wallet problem
- **Severity:** polish (rare). **Area:** app checkout.
- **Actual:** `points_error` and `wallet_error` from the quote are never shown (`Cart.pointsError`/`walletError`
  unused); the website shows both (`Checkout.tsx:725,906`). The shopper sees them only after Place order.
- **Fix:** show them under their checkboxes.
- **Website:** shows them.

## Questions for the owner (not bugs)

1. **Settings in an open app:** may the app refresh Admin settings and site text when it comes back to the front
   (at most once a minute)? That is the suggested fix for R3-A-06.
2. **Minimum version:** should an app that is already open be sent to the Update screen when it comes back to the
   front, or only on the next start?
3. **Bag or price changed after the shopper saw the total (R3-A-03):** refuse and show the new total (suggested),
   or accept?
4. **COD limit:** the QAR 1,000 limit counts the whole order even when a gift card or the wallet pays part (a QAR
   1,050 order with QAR 100 on a gift card can't be paid in cash). Intended?
5. **Free-delivery nudge (R3-A-10):** when one option is already free, hide the nudge or name the option?
6. **A different delivery number (R3-A-01):** confirm per order without changing the account (suggested), or not ask
   for a code at all when the shopper is signed in and verified?

## Settings restored, data left, files removed

- **Admin B put back** (checked against `settings-baseline.json`: no differences): payment methods, COD limit, return
  window, gift card values, same-day cut-off, home sections, minimum app versions, COD fee, point value, wallet
  step-up (each changed and reset). Site text `home.shopAll` edit and the R3 announcement banner deleted. Forest
  Muse back to QAR 149. Express back to QAR 25, no threshold, Arabic name "توصيل سريع" restored (my first edit
  had blanked it).
- **Sessions:** every session I created in `primzee_qa_app` deleted (ids 162–208, including all `dev_shopper` ones).
  No temporary staff were created.
- **Data left behind in `primzee_qa_app`** (test data, kept as evidence):
  - Orders PRZ-26-5MZ5KE, R7KTB7 (paid, to pack), 9NQNTC (shipped), ZNX9N8 (returned, refunded to wallet,
    RET-26-XTYQQV); cancelled: A69DZA, 766X4P, SP8E4M, Y8UCC3, EUGCBY, and XA5KKG, YKDBGF, QPSU4Y (cancelled by
    staff as cleanup).
  - Shopper "Sweepy" (user 4): points 278 spent, wallet now QAR 249 (149 refund + gift card PRZG-J9GC-Q936-H7R7
    redeemed, now 0); number restored to +974 5551 2345.
  - Users 66 "R3 Probe" (+974 5551 2399, QAR 300 test credit), 68 (+974 5557 7003, from the API guest probe), 67
    (empty account from R3-A-01, closed like an erase).
  - A gift card purchase left pending payment (PRZG-ALKM-J34J-N289).
- **Files:** the temporary `integration_test/r3_*.dart` files and the scratchpad copy of the app are deleted; the
  repo has no changes from this round apart from this report. The iPhone SE I booted is shut down with its text size
  reset; the iPhone 16 Pro (in use by the owner) was left running.

## Status after fixes (2026-12-06)

| Finding | Status | What changed |
|---|---|---|
| R3-A-01 | Fixed | Checkout confirms another mobile for orders only (`for_order`). The account keeps its own number. Card orders get the right wording. API and app tests. |
| R3-A-02 | Fixed | A code that can't apply is refused and never kept on the bag. A code that stopped applying no longer blocks an order whose shown total had no discount for it. API test. |
| R3-A-03 | Fixed | Same as R3-W-02. |
| R3-A-04 | Fixed | A slow or dropped answer at Place order is asked again with the same key, and "being placed" is waited out. Still no answer gives "We couldn't confirm your order…", and the bag reloads. App test. |
| R3-A-05 | Fixed | The Home top bar reads its values first. App test with Bestsellers above the hero. |
| R3-A-06 | Fixed | Coming back to the app (at most once a minute) and Home's pull to refresh fetch Admin's settings and Site text, then redraw every screen. Home sections react at once. |
| R3-A-07 | Fixed | The API's reason is always shown under the gift card form. App test. |
| R3-A-08 | Fixed | Same as R3-W-08. |
| R3-A-09 | Fixed | The bar counts the goods after the code, as checkout does. |
| R3-A-10 | Fixed | No "add more" nudge while a delivery option is already free. API test. |
| R3-A-11 | Fixed | The announcement strip shows on Home: at the top, or just under the hero. |
| R3-A-12 | Fixed | The admin orders list and order page show Website/App. Each payment shows its amount, and points have their own line. |
| R3-A-13 | Fixed | No cash-on-delivery fee when the wallet or a gift card pays everything. API test. |
| R3-A-14 | Fixed (6 Dec) | Also: the hero's text grows less than body text, so it stays off the logo; Secure checkout and "Same for both eyes" shrink to fit; the shade chip wraps so the power always shows; a chosen value beside its label wraps. App test: Arabic, iPhone SE, the biggest text, every main screen. |
| R3-A-15 | Fixed | A courier step with no words uses ours ("On its way", "Delivered"…), EN and AR. |
| R3-A-16 | Fixed | The Update screen has Try again, and coming back to the app checks again. App test. |
| R3-A-17 | Fixed | Cancelling says "already cancelled", "already on its way" or "has been delivered". API test. |
| R3-A-18 | Fixed | "اختاري السبب" and "تحققي من الرصيد". |
| R3-A-19 | Fixed | Points and wallet problems show under their checkboxes. |
