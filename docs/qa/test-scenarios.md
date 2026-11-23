# PRIMZEE test scenarios (CRITICAL and HIGH risks)

**Source:** docs/qa/risk-matrix.md, risks R1–R12.

**Types:** H = happy path, E = edge case, X = error, S = security, P = performance.

**Products:** API = Django, Shop = shopper site, Admin = PRIMZEE Admin.

**Columns:** "Test" names the automated check (backend `file::test`, or the browser spec); "Result" is from the run on 2026-11-23. "Bug fixed (Bn)" links to the findings below.

## R1 Checkout and order placement (CRITICAL)

| ID | T | Scenario | Expected | Test | Result |
|---|---|---|---|---|---|
| R1-01 | H | Guest pays by card | Order pending_payment; total = subtotal − discounts + delivery; stock reserved | `test_orders.py::test_card_order_is_paid_only_by_a_verified_webhook`; web e2e `checkout.spec` guest card payment | Pass |
| R1-02 | E | Coupon + points + gift card + wallet on one order | total = subtotal − coupon − points + delivery; to pay = total − gift card − wallet; the DB total check holds; books balance after delivery | `test_checkout_edges.py::test_r1_02_…` | Pass |
| R1-03 | E | Gift card + wallet cover everything | Paid at once, no payment page | `test_gift_cards.py::test_a_gift_card_can_pay_it_all_…`; `test_wallet.py::test_the_wallet_can_pay_it_all_…` | Pass |
| R1-04 | E | Discount spread over lines that don't divide evenly (3 × 33.333) | Line discounts add up exactly to the order discount | `test_checkout_edges.py::test_r1_04_…` | Pass |
| R1-05 | E | "Place order" sent twice with the same key | One order; the second answer is the same order | `test_orders.py::test_a_retried_submit_returns_the_same_order` | Pass |
| R1-06 | E | Bag sold out between quote and place | 409 insufficient_stock; nothing reserved, no order, no payment | `test_checkout_edges.py::test_r1_06_…` | Pass |
| R1-07 | X | Empty bag | 400 empty_cart | `test_checkout_edges.py::test_r1_07_…` (new); web e2e `checkout.spec` empty bag | Pass |
| R1-08 | X | Quantity 0, −1, 21 | 400 with the field named | `test_checkout_edges.py::test_r1_08_…` | Pass |
| R1-09 | X | Cash on delivery: over the limit / phone not verified | cod_unavailable / phone_not_verified 403 | `test_orders.py::test_cod_needs_a_whatsapp_verified_phone`; `test_cart.py::test_cod_has_a_limit_and_fee` | Pass |
| R1-10 | X | Coupon expired, not started yet, used up, switched off, first-order only reused | coupon_invalid, saying why (a code not started yet gives its start date) | `test_checkout_edges.py::test_r1_10_…` (new, 4 cases); `test_orders.py::test_first_order_coupon_…`; `test_cart.py::test_unknown_coupon_is_refused` | **Bug fixed (B7)** |
| R1-11 | E | Points: above balance, above the max %, below the minimum | Capped at the balance and the max %; points_unavailable only below the minimum (corrected: the draft said refused) | `test_checkout_edges.py::test_r1_11_…` (new); `test_rewards.py` | Pass |
| R1-12 | E | Free-delivery threshold: exactly on it / 0.001 under | Free / charged | `test_checkout_edges.py::test_r1_12_…` | Pass |
| R1-13 | E | Same-day after the cut-off | That option isn't offered | `test_cart.py::test_same_day_closes_after_the_cutoff` | Pass |
| R1-14 | X | Bad phone, missing address, pickup without a point | 400, field named, cause and fix in the message | `test_checkout_edges.py::test_r1_14_…`; `test_delivery.py::test_pickup_needs_a_point_and_snapshots_it` | Pass |
| R1-15 | P | Two buyers, last box, at once | One order, one 409; reserved ≤ on hand | `test_orders.py::test_two_shoppers_cannot_buy_the_last_box` (threads) | Pass |
| R1-16 | E | Tracking values longer than allowed (a long referring site name) | The order still goes through (tracking never blocks checkout) | `test_checkout_edges.py::test_r1_16_…` | **Bug fixed (B1)** |
| R1-17 | H | Shop: guest checkout end to end (EN and AR, phone) | Confirmation page, order number | web e2e `checkout.spec` (EN, desktop); `edges.spec` guest buys a box (AR, 390 px) | Pass |

## R2 Staff sign-in and permissions (CRITICAL)

| ID | T | Scenario | Expected | Test | Result |
|---|---|---|---|---|---|
| R2-01 | S | Every admin endpoint × every role | Allowed exactly when the role has the endpoint's permission; endpoints with no permission refuse everyone | `test_role_matrix.py::test_each_role_reaches_exactly_…`; `test_admin_access_matrix.py` | Pass |
| R2-02 | S | No session, on every admin endpoint | 401 | `test_role_matrix.py::test_nobody_signed_out_and_no_shopper_gets_in` | Pass |
| R2-03 | S | A shopper's session on admin endpoints | 403 | `test_role_matrix.py::test_nobody_signed_out_and_no_shopper_gets_in` | Pass |
| R2-04 | S | Temporary password: anything except "me", "me/password" and sign-out | 403 password_change_required | `test_role_matrix.py::test_a_temporary_password_opens_nothing_…` | Pass |
| R2-05 | S | Session ended (reset, sign out everywhere, removed) | The old token is refused at once | `test_auth.py::test_logout_everywhere_revokes_all_sessions`; `test_admin_people.py::test_a_forgotten_password_is_reset_…` | Pass |
| R2-06 | S | Wrong password repeatedly | Locked for 15 minutes even with the right password; a success resets the count | `test_auth.py::test_staff_login_locks_after_repeated_failures`; `test_a_good_sign_in_clears_the_count_of_wrong_ones` (new) | Pass |
| R2-07 | S | Cross-site POST carrying the cookie | 403 | `test_auth.py::test_cookie_writes_from_foreign_origin_are_blocked` | Pass |
| R2-08 | X | Password 9 characters / common / 10 / 128 / 129 / leading and trailing spaces | refused / refused / accepted / accepted / refused / kept exactly | `test_password_edges.py` (3 tests, 7 cases) | Pass |
| R2-09 | S | Owner resetting their own password, removing themselves, dropping their own staff access | 409 each | `test_admin_people.py` (`use_change_password`, `locks_you_out`); `test_admin_deletes.py` (never yourself) | Pass |
| R2-10 | S | Audit log rows for add, reset, change | Never contain the password | `test_admin_people.py::test_owners_add_staff_with_a_password_…` | Pass |
| R2-11 | H | Admin: add staff, temporary password, choose own, reset | Works; old pages go to sign-in | admin e2e `people.spec` add staff, choose own, owner reset | Pass |

## R3 Accounting (CRITICAL)

| ID | T | Scenario | Expected | Test | Result |
|---|---|---|---|---|---|
| R3-01 | S | After every test | Every entry balances; no delivered order unsettled (conftest invariant) | conftest invariant, after every one of the 243 tests | Pass |
| R3-02 | X | Add, edit or delete an expense, bill or adjustment dated in a closed month | 409 | `test_month_end.py::test_a_closed_month_cannot_change_…` | Pass |
| R3-03 | E | Delivered 23:59:59 Doha on the last day of a month / 00:00:00 the next day | Booked in that month / the next | `test_edges.py::test_r3_03_…` | Pass |
| R3-04 | E | A one-day period; a period with no data | Zeros; margins "—"; no division errors | `test_edges.py::test_r3_04_…` | Pass |
| R3-05 | X | from > to; more than two years | 400 invalid_dates | `test_edges.py::test_r3_05_…` (4 cases) | Pass |
| R3-06 | E | Analytics profit grouped every way | Ties to the P&L | `test_analytics.py::test_profit_ties_to_the_profit_and_loss_…` | Pass |
| R3-07 | S | CSV cells starting with = + − @ | Neutralised (no spreadsheet formulas) | `test_admin_reports.py::test_csv_text_never_runs_as_a_spreadsheet_formula`; `test_edges.py::test_r10_02_…` | Pass |
| R3-08 | S | Reopening a month: not an owner / no reason | 403 / 400 | `test_month_end.py::test_a_closed_month_cannot_change_…` (403 / 400) | Pass |

## R4 Payments (CRITICAL)

| ID | T | Scenario | Expected | Test | Result |
|---|---|---|---|---|---|
| R4-01 | S | Webhook with a bad or missing signature | Refused; nothing changes | `test_orders.py::test_card_order_is_paid_only_by_a_verified_webhook` (forged: 400) | Pass |
| R4-02 | E | The same event twice | Processed once | same test (replayed: harmless) | Pass |
| R4-03 | E | "Paid" arrives after the order expired or was cancelled | Not marked paid; the money is refunded or flagged | `test_orders.py::test_payment_after_expiry_is_refunded` | Pass |
| R4-04 | E | Webhook for an unknown payment | Ignored safely | `test_operations_edges.py::test_r4_04_…` | Pass |
| R4-05 | X | Refunds adding up to more than was captured | Refused | `test_operations_edges.py::test_r4_05_…` (two threads) | **Bug fixed (B2)** |
| R4-06 | X | Starting a payment for an order already paid | 409 | `test_operations_edges.py::test_r4_06_…` | Pass |
| R4-07 | H | Cash on delivery: captured at delivery; refunded after | Courier cash and books right | `test_admin_orders.py::test_pack_ship_deliver_cash_on_delivery_…`; `test_journeys.py::test_cash_on_delivery_returned_…` | Pass |

## R5 Stock and lots (CRITICAL)

| ID | T | Scenario | Expected | Test | Result |
|---|---|---|---|---|---|
| R5-01 | P | The last box raced | One wins (R1-15) | see R1-15 | Pass |
| R5-02 | E | A lot inside the minimum shelf life | Can't be picked or sold | `test_operations_edges.py::test_r5_02_r5_06_…`; `test_admin_inventory.py::test_short_dated_lots_…` | Pass |
| R5-03 | E | Reservation expires | Stock released; order cancelled | `test_orders.py::test_unpaid_orders_expire_and_give_stock_back` | Pass |
| R5-04 | X | Receive 0 or negative boxes; expiry in the past | 400 | `test_operations_edges.py::test_r5_04_…` (new, 3 cases); `test_admin_inventory.py::test_receiving_by_barcode_…` | Pass |
| R5-05 | X | Adjust down by more than is on hand | Refused | `test_operations_edges.py::test_r5_05_…` | Pass |
| R5-06 | X | Pack from another SKU's lot, or more than ordered | Refused | `test_operations_edges.py::test_r5_02_r5_06_…` | Pass |
| R5-07 | E | A return received opened | Not restocked | `test_admin_returns.py::test_cash_return_keeps_opened_boxes_out_…` | Pass |

## R6 Shopper sign-in and privacy (CRITICAL)

| ID | T | Scenario | Expected | Test | Result |
|---|---|---|---|---|---|
| R6-01 | S | A signed-in shopper opens someone else's order | 404 | `test_checkout_edges.py::test_r6_01_…` | Pass |
| R6-02 | S | Order lookup with the wrong phone | 404, same message as "no such order" | `test_orders.py::test_orders_are_private_lookup_needs_the_phone` | Pass |
| R6-03 | S | WhatsApp code: request and verify limits; wrong codes; expired code | Throttled / refused | `test_auth.py`: wrong code locks, expired code, codes capped per number | Pass |
| R6-04 | S | Checkout without analytics consent | No tracking stored (browser test) | web e2e `edges.spec` tracking without consent | Pass |
| R6-05 | S | Data export; erase with paid-in wallet money | Export complete; erase refused | `test_admin_people.py::test_customers_are_found_and_data_requests_are_answered`; `test_account.py::test_delete_account_…`; `test_wallet.py` | Pass |

## R7 Returns (HIGH)

| ID | T | Scenario | Expected | Test | Result |
|---|---|---|---|---|---|
| R7-01 | E | The last day of the return window / the day after | Allowed / refused | `test_operations_edges.py::test_r7_01_…` (to the minute) | Pass |
| R7-02 | X | More boxes than bought; a second return beyond the rest | Refused | `test_operations_edges.py::test_r7_02_…`; `test_account.py::test_returns_only_unopened_…` | **Bug fixed (B3)** |
| R7-03 | X | Order not delivered | Refused | `test_operations_edges.py::test_r7_03_…` | Pass |
| R7-04 | E | A guest asks for a refund to the wallet | Sent to the original payment instead | `test_operations_edges.py::test_r7_04_…` | Pass |
| R7-05 | X | Unknown reason code | 400 | `test_operations_edges.py::test_r7_05_…` | Pass |

## R8 Fulfilment (HIGH)

| ID | T | Scenario | Expected | Test | Result |
|---|---|---|---|---|---|
| R8-01 | X | Deliver an unpacked order; ship one awaiting payment | 409 | `test_operations_edges.py::test_r8_01_steps_cannot_be_skipped`; `test_r8_01_an_order_still_waiting_…` (new) | Pass |
| R8-02 | X | Shopper cancels after packing | Refused | `test_orders.py::test_shopper_cancels_before_packing_but_not_after` | Pass |
| R8-03 | H | Admin: pack, ship, deliver | Status and lot recorded | admin e2e `admin.spec` order manager flow; `test_admin_orders.py::test_pack_ship_deliver_…` | Pass |

## R9 Catalogue and product page (HIGH, Shop)

| ID | T | Scenario | Expected | Test | Result |
|---|---|---|---|---|---|
| R9-01 | H | Browse, filter by colour, open a product, add to bag | Works EN and AR | web e2e `catalog.spec` (shop, filters, product, menu); `edges.spec` (AR, phone) | Pass |
| R9-02 | E | Unknown product address | 404 page, not indexed | web e2e `catalog.spec` unknown slug is a 404 (robots noindex) | Pass |
| R9-03 | E | ?shade= set to a shade that doesn't exist | The first shade shows | web e2e `edges.spec` bad shade link | Pass |
| R9-04 | E | A sold-out power | Can't be chosen | `test_store_catalog.py::test_power_filter_only_counts_in_stock_powers`; `test_cart.py::test_cannot_add_more_than_in_stock`; web e2e `catalog.spec` | Pass |

## R10 Data capture (HIGH)

| ID | T | Scenario | Expected | Test | Result |
|---|---|---|---|---|---|
| R10-01 | S | Events from bots; unknown event; unknown product | Nothing counted | `test_capture.py::test_shop_counts_ignore_bots_and_unknown_products` | Pass |
| R10-02 | S | A campaign name with markup or a formula | Shown as text; CSV neutralised | `test_edges.py::test_r10_02_…` | Pass |
| R10-03 | S | Analytics withdrawn mid-session | The saved arrival is deleted; the order carries none | web e2e `edges.spec` consent withdrawn | Pass |

## R11 Wallet and gift cards (HIGH)

| ID | T | Scenario | Expected | Test | Result |
|---|---|---|---|---|---|
| R11-01 | E | Spend more than the balance | Takes the whole balance; the rest is paid another way (corrected: the draft said refused) | `test_checkout_edges.py::test_r11_01_…` (new) | Pass |
| R11-02 | X | The same gift card redeemed twice | The second is refused | `test_wallet.py::test_gift_cards_and_promo_codes_become_credit` | Pass |
| R11-03 | E | Credit expiring today / yesterday | Spendable / not | `test_edges.py::test_r11_03_…` | Pass |
| R11-04 | E | Order cancelled | Credit back on the same lots | `test_wallet.py::test_part_by_wallet_rest_by_card_and_cancel_gives_it_back` | Pass |

## R12 Loading UI (HIGH)

| ID | T | Scenario | Expected | Test | Result |
|---|---|---|---|---|---|
| R12-01 | P | Shop and product page on a slow network | Layout shift (CLS) < 0.1 | web e2e `edges.spec` slow network (CDP throttled) | Pass |
| R12-02 | E | The API fails after a slow load | An error with retry, not a stuck skeleton | web e2e `edges.spec` order page fails, then offline, then real | **Bug fixed (B5)** |
| R12-03 | H | Builds and prerender | Pass | admin `npm run build`; shop `next build` | Pass |

## Beyond the matrix: every endpoint and every page

| ID | T | Scenario | Expected | Test | Result |
|---|---|---|---|---|---|
| X-01 | S | Every write endpoint with type-confused bodies (wrong types, huge numbers, injection text, bad dates) | 4xx, never 5xx | `test_bad_input.py` (2 tests) | Pass |
| X-02 | S | Every endpoint, read from the URL config, with a NUL or half a surrogate pair in the body, the query or the address | 400 `unreadable_text`, never 5xx | `test_unreadable_text.py` (2 tests) | **Bug fixed (B6)** |
| X-03 | S | axe (WCAG A/AA) on every page the browser specs visit, admin and shop | No serious or critical issues | `expectAccessible` in each spec | **Bug fixed (B4)** |
| X-04 | P | Accounts and analytics with two years of history | Quick, with a fixed number of queries | `test_speed.py` | Pass. The one-off 49 s run returned on CI (15–65 s): statistics refreshed mid-test from another connection, which can't see uncommitted rows. Reproduced and fixed; the test now commits and analyses its history |

## Results (2026-11-23)

| Suite | Result |
|---|---|
| Backend pytest (the books balance after every test) | 243 passed, 0 failed |
| Backend ruff, format, mypy, migrations check, OpenAPI schema check | Clean |
| Arabic: API messages / admin strings | 0 untranslated / 0 of 1,859 missing |
| Shop browser (Playwright + axe), run earlier today | 27 of 27 passed |
| Admin browser (Playwright + axe), run earlier today | 26 of 26 passed |
| Admin typecheck, lint, format, unit tests, build; shop typecheck, lint, format | Pass |

77 scenarios from the matrix plus 4 cross-cutting ones: all pass after fixes. 12 backend test cases were added to close
gaps found while mapping scenarios to tests (R1-07, R1-10, R1-11, R2-06, R5-04, R8-01, R11-01).

### Bugs found and fixed

| # | Where | What happened | Fix |
|---|---|---|---|
| B1 | API, checkout (R1-16) | A long tracking value (such as a long campaign name in a link) refused the whole order with a 400 | Trimmed to 80 characters; tracking never blocks checkout |
| B2 | API, refunds (R4-05) | Two refunds at the same moment could give back more than a payment captured | One transaction that locks the return, then its payments in a fixed order. The first fix deadlocked, so only the return's own row is locked |
| B3 | API, returns (R7-02) | After a first return, the rest of the order could no longer be returned | Partially returned orders can return what's left, inside the window |
| B4 | Admin, accessibility (X-03) | Tables that scroll sideways couldn't be reached by keyboard; tab bars had invalid ARIA roles | Scrolling tables are focusable regions; the tab roles sit on the right element |
| B5 | Shop, loading (R12-02) | The order page said "not found" when the server failed, and showed a skeleton for ever when offline; account tabs too | "We couldn't load this" with Try again |
| B6 | API, every endpoint (X-02) | A NUL or broken character in a body, query or address crashed list and search endpoints with a 500 | Refused once, where requests come in, with a clear message in English and Arabic |
| B7 | API, coupons (R1-10) | A code that hadn't started yet told the shopper "This code has expired." | It now says the date it starts |
| B8 | Admin, list filters (found by CI, 2026-11-24) | A search followed quickly by a tick ("Edited only", a status, a page) brought the previous search back, on Orders, Products, Inventory, People, Activity, Loyalty and Website text | Each change starts from the address as it is now; `content.spec` repeats it at CI speed |

Two expectations in the first draft were wrong, not the product: asking for more points (R1-11) or wallet money (R11-01)
than you have uses what you have rather than refusing. Both are now tested as designed.

### Not covered here (residual risk)

- **Live services:** card gateway and WhatsApp codes run on fakes. Retest R4 and R6 end to end when they are connected.
  Email is deliberately not used.
- **Scale:** races are tested with two buyers at once, not production volume. No load test.
- **Scheduled jobs:** tests call the job functions directly; the scheduler itself isn't run.
- **Hosting:** the admin's security headers and the upload size limit must be set where it is hosted. After any bulk
  import into the live database (old orders, a catalogue load), run `ANALYZE`: until the statistics catch up, reports
  can take tens of seconds.
- **People:** browser checks are scripted. No hands-on exploratory session on a real phone yet.
- **Slow phones:** a power chosen in the first moment, before the page has finished loading, resets to "Choose your
  power". It's visible, so the shopper picks again; a fix means reworking how the picker holds its value.

### Release readiness

- **Go for staging and demos**, using the fake gateway.
- **No-go for public launch until:**
  - the real gateway and WhatsApp are connected and R4 and R6 pass against them;
  - hosting headers are set;
  - the legal items are settled (licence number, returns policy text, card top-ups).

## Test data

- Seed: `seed_demo` (products, shades, powers, lots, roles).
- Tests create their own staff, shoppers and orders; the conftest invariant checks the books after each.
- No real gateway, WhatsApp or email: the fake gateway (signed webhooks), the WhatsApp outbox and the locmem mail backend stand in.
