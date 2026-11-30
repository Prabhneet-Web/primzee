# PRIMZEE risk matrix

Assessed 2026-11-23, before deep testing. The three products are the API (Django), the Shop (Next.js) and the Admin (React).

Risk = Impact (1–5) × Probability (1–5). Probability uses three signals:

- how much the area changed in the last 3 days (nothing is committed yet, so file times are the churn signal);
- branch coverage (backend is 92% overall);
- this session's near-misses.

## Inputs

**Coverage below 85% (backend branch coverage, pytest):**

| Area | Coverage |
|---|---|
| payments/views (webhooks, payment start) | 64% |
| store_settings | 72% |
| catalog/editing | 76% |
| shopping/services (bag) | 81% |
| wallet/services | 82% |
| payments/giftcards | 84% |
| *.tasks (Celery jobs) | 0% |

**Churn in the last 3 days:** administration 18 files, accounting 11, shopping 8, identity 7, payments 6, wallet 5.

**Near-misses this session (each was caught before shipping, so each is a probability signal):**
- COD refunds dropped out of "cash with couriers".
- Signing someone out didn't take effect for up to 15 minutes.
- An email invite was never delivered.
- The page-loader class name collided with the header.
- The Break-even heading pushed phones sideways.

**Third-party dependencies, all not live yet:**
- card gateway (a fake one stands in);
- WhatsApp OTP;
- email (prints to the log only);
- the try-on (VTO) SDK on another domain.

## Heatmap

```
                 Rare(1)     Unlikely(2)            Possible(3)                       Likely(4)                         Frequent(5)
Catastrophic(5)              Wallet & gift cards    Payments · Stock · Shopper auth   Checkout · Staff auth
Major(4)                                            Returns · Fulfilment              Accounting
Moderate(3)                  Settings/content       Reports & reorder                 Catalogue/PDP · Data capture
Minor(2)         Search      Admin search           Reviews · Weekly email                                              Loading UI
```

## Scored items

| # | Area | Product | I | P | Score | Zone |
|---|---|---|---|---|---|---|
| R1 | Checkout & order placement: totals, coupon + points + gift card + wallet together, rounding, double submit, reservation | API+Shop | 5 | 4 | 20 | CRITICAL |
| R2 | Staff auth & permissions: role matrix, forced own password, session revocation, lockout, CSRF origin | API+Admin | 5 | 4 | 20 | CRITICAL |
| R3 | Accounting: ledger balances, closed-month locks, P&L ties, analytics ties | API+Admin | 4 | 4 | 16 | CRITICAL |
| R4 | Payments: webhook signature, replay and out-of-order events, COD capture, partial and over-refund | API | 5 | 3 | 15 | CRITICAL |
| R5 | Stock & lots: reserve, commit, release, near-expiry lots, last box raced, restock on return | API | 5 | 3 | 15 | CRITICAL |
| R6 | Shopper auth & privacy: OTP limits, order lookup and guest tokens, other people's orders, consent-gated tracking, export/erase | API+Shop | 5 | 3 | 15 | CRITICAL |
| R7 | Returns & refunds: window, unopened only, partial, reason codes, refund to wallet | API+Shop+Admin | 4 | 3 | 12 | HIGH |
| R8 | Fulfilment: pack with a lot, ship, deliver, cancel, illegal status moves | API+Admin | 4 | 3 | 12 | HIGH |
| R9 | Catalogue & product page: power picker, sold-out powers, try-on tagging, EN/AR, RTL | Shop | 3 | 4 | 12 | HIGH |
| R10 | Data capture: event endpoint abuse, bots, consent-gated attribution | API+Shop | 3 | 4 | 12 | HIGH |
| R11 | Wallet & gift cards: spend order, expiry, restore on cancel, step-up, top-ups off | API+Shop | 5 | 2 | 10 | HIGH |
| R12 | New loading UI everywhere (skeletons, top bar) | Shop+Admin | 2 | 5 | 10 | HIGH |
| R13 | Reports, CSV, reorder suggestions | API+Admin | 3 | 3 | 9 | MEDIUM |
| R14 | Settings & site content (home sections, menus, site text) | API+Admin+Shop | 3 | 2 | 6 | MEDIUM |
| R15 | Reviews & questions moderation | API+Admin+Shop | 2 | 3 | 6 | MEDIUM |
| R16 | Weekly summary email (no email service) | API | 2 | 3 | 6 | MEDIUM |
| R17 | Admin search | Admin | 2 | 2 | 4 | LOW |
| R18 | Batch recall & trace: recalled boxes never sold, packed or put back; who got each box | API+Admin | 5 | 2 | 10 | HIGH |
| R19 | Expiry markdowns: sale price, the regular price kept and restored, staff repricing meanwhile | API+Admin | 4 | 3 | 12 | HIGH |
| R20 | Customer messages: matched to the right customer and order, role access, erase | API+Admin | 3 | 2 | 6 | MEDIUM |
| R21 | Purchase orders: reorder plan, receiving against an order, shipping and customs spread into box costs | API+Admin+Books | 4 | 3 | 12 | HIGH |
| R22 | Stock counts: differences booked right while orders are packed during the count | API+Admin | 4 | 2 | 8 | MEDIUM |
| R23 | Dashboard alerts, saved views, order grouping, notes and follow-ups: right people, right numbers | API+Admin | 3 | 2 | 6 | MEDIUM |
| R24 | Staff two-step sign-in: codes, recovery codes, the shop requiring it, owner reset | API+Admin | 5 | 2 | 10 | HIGH |
| R25 | Second person for big money moves: large staff wallet credit, large refunds | API+Admin+Books | 5 | 2 | 10 | HIGH |
| R26 | COD refusals, catalogue spreadsheet, refills, deliveries board, segments | API+Admin | 3 | 2 | 6 | MEDIUM |
| R27 | Warehouses & shelves: stock per shelf adds up, batch facts the same on every shelf and warehouse | API+Admin | 5 | 3 | 15 | CRITICAL |
| R28 | Holds across warehouses: a hold moves when another warehouse packs; one parcel per order | API+Admin | 5 | 3 | 15 | CRITICAL |
| R29 | Transfers: on the way still counts in the books; missing boxes booked; recall while travelling | API+Admin+Books | 4 | 3 | 12 | HIGH |
| R30 | Warehouse screens: find, put away, labels, pack in, counts by aisle; EN/AR, phone | Admin | 3 | 3 | 9 | MEDIUM |

## Failure modes (score ≥ 10)

**R1 Checkout**
- **Trigger:** every discount at once (coupon, points, gift card, wallet), 3-decimal QAR rounding, a double-tapped "Place order", the last box bought twice.
- **Blast radius:** wrong charges and oversold stock, for every shopper.
- **Detection:** the order total CHECK constraint, ledger self-checks.
- **Mitigation:** quote() is shared by quote and place, idempotency key, conditional reserve.
- **Gap:** no single test combining all four discounts; no browser test for double submit or for the bag changing during checkout.

**R2 Staff auth**
- **Trigger:** a role reaching an endpoint it shouldn't; a stale access token after a reset; a forced-change account calling APIs; a cross-site POST.
- **Blast radius:** finance data or customer PII exposed; unauthorised refunds.
- **Detection:** 403s, the audit log.
- **Mitigation:** StaffView fail-closed, the session check, origin check.
- **Gap:** no automated role × endpoint matrix; the admin e2e still tests the removed email invite.

**R3 Accounting**
- **Trigger:** a write inside a closed month; derived entries shifting a closed month; analytics drifting from the P&L.
- **Blast radius:** wrong books and decisions.
- **Detection:** nightly drift check, ties shown on screen.
- **Mitigation:** an after-every-test invariant (books balance, nothing unsettled).
- **Gap:** edge dates (month end, Doha midnight, leap day); a period of exactly one day; empty books.

**R4 Payments**
- **Trigger:** a forged or replayed webhook, an event arriving after a cancel, refunds summing above the captured amount.
- **Blast radius:** money lost, or an order marked paid without payment.
- **Detection:** signature check, unique event key.
- **Mitigation:** tests for replay and signature.
- **Gap:** payments/views is at 64% coverage; no out-of-order or over-refund edge tests.

**R5 Stock**
- **Trigger:** two buyers for the last box; a lot expiring between reserve and pack; a return restocking an opened box.
- **Blast radius:** oversell; expired lenses shipped (a health risk).
- **Detection:** reserved ≤ on_hand constraint, pickable lots filter.
- **Mitigation:** threaded race test.
- **Gap:** a lot crossing the expiry boundary between reservation and packing.

**R6 Shopper auth & privacy**
- **Trigger:** guessing order numbers, a reused order token, OTP brute force, tracking without consent.
- **Blast radius:** PII leak, PDPPL breach.
- **Detection:** throttles, 404 on someone else's order.
- **Mitigation:** tests for lookup and throttles.
- **Gap:** consent-gated tracking has no browser test; erase or export with a wallet balance or open orders.

**R7 Returns**
- **Trigger:** returning more than was bought; returning after the window; a second return of the same box; a refund larger than the payment.
- **Blast radius:** money lost.
- **Detection:** quantity checks.
- **Mitigation:** return tests.
- **Gap:** boundary day of the window; partial plus partial; refund to wallet for a guest.

**R8 Fulfilment**
- **Trigger:** packing from an expired lot or the wrong SKU's lot; shipping an unpacked order; cancelling after shipping.
- **Blast radius:** wrong lens shipped.
- **Detection:** ALLOWED transitions, lot validation.
- **Mitigation:** tests.
- **Gap:** bulk actions; a cancel racing a pack.

**R9 Catalogue & PDP**
- **Trigger:** every power sold out; a shade without a try-on; an Arabic name missing; a deep link to a removed shade.
- **Blast radius:** lost sales.
- **Detection:** e2e catalog spec.
- **Mitigation:** existing e2e.
- **Gap:** run the e2e again after this week's changes (loading, tracking, try-on tagging).

**R10 Data capture**
- **Trigger:** flooding /store/events; a bot UA; a huge or invalid slug; tracking before consent.
- **Blast radius:** inflated analytics; a privacy breach.
- **Detection:** throttle, bot filter.
- **Mitigation:** tests.
- **Gap:** UTM values with markup or oversized values; withdrawing consent mid-session.

**R11 Wallet & gift cards**
- **Trigger:** spending above the balance; the same card redeemed twice; credit expiring mid-checkout.
- **Blast radius:** money lost.
- **Detection:** lot constraints.
- **Mitigation:** threaded tests.
- **Gap:** coverage 82–84%; expiry at the exact boundary.

**R12 Loading UI**
- **Trigger:** a skeleton that doesn't match its page (layout jump), a fallback that breaks prerender, the bar stuck on.
- **Blast radius:** feels broken; the build fails.
- **Detection:** build, browser checks.
- **Mitigation:** checks done today.
- **Gap:** layout shift (CLS) not measured; error states after slow loads.

**R18 Batch recall & trace** (added 2026-11-27)
- **Trigger:** a recalled batch picked at packing, received into again, or restocked from a return; a recall taking boxes
  already reserved for orders.
- **Blast radius:** a recalled lens worn by a customer.
- **Detection:** guards in `pickable_lots`, `pick`, `receive` and `restock`, plus the batch page listing who got each box.
- **Mitigation:** `test_batches.py` (trace, PII hidden from stock staff, recall, double recall, receive refused, lift) and
  the admin browser test.
- **Gap:** a recall while an order from that batch is mid-pack, from two staff at once.

**R19 Expiry markdowns** (added 2026-11-27)
- **Trigger:** a second markdown losing the regular price; the nightly end overwriting a price staff changed; rounding
  a cheap item to its own price.
- **Blast radius:** wrong shelf prices; lost margin.
- **Detection:** one live markdown per item (database constraint); sale below regular (constraint).
- **Mitigation:** `test_batches.py` (radar maths, 20% then 30%, end restores, nightly keeps staff's price) and the
  admin browser test.
- **Gap:** a markdown on an item that's also in a percentage promotion (both apply, by design; not yet tested).

**R21 Purchase orders and landed costs** (added 2026-11-27)
- **Trigger:** a delivery received against a draft or closed order; shipping spread twice or never billed; the plan
  ordering again what's already on order; a second price for the same supplier and product.
- **Blast radius:** wrong box costs (profit), money owed to the wrong supplier, over-ordering.
- **Detection:** 1250 "Stock costs to spread" self-check (warns both ways); stock at cost = batches x cost; one price
  per supplier and product (constraint); open orders (drafts too) count as on order.
- **Mitigation:** `test_purchasing.py` (plan with delivery time and minimum boxes, draft from plan, send, two
  deliveries with shipping spread 64 into 44/66 box costs, books tie, self-check, roles) and the admin browser test.
- **Gap:** shipping entered after the boxes have partly sold (not supported: enter it when receiving); two staff
  receiving the same order at once (the order row is locked, untested under threads).
- **Added 2026-11-27:** suppliers billing in another currency (each delivery valued in QAR at the day's rate) and
  the supplier's invoice checked against what arrived (`test_purchasing.py`: EUR order, rate needed to send,
  41.000 a box at 4.10, owed QAR 205, invoice 10 over flagged, alert). Gap: exchange differences when paying
  later at another rate land in the supplier's balance; the accountant clears them with an adjustment.

**R22 and R23** (added 2026-11-27, MEDIUM, tested anyway)
- Stock counts: a line counted at 10:00 is compared with what the system held at 10:00 (today's boxes less what moved
  in or out since), so packing mid-count isn't booked as a loss (`test_operations.py`). Gap: two people counting
  the same product in two counts at once (both apply; the second corrects again).
- Alerts only for whoever can act on them; saved views keep filters, never a page or open drawer; order groups sum
  every matching order, not one page; notes follow the record's permission (`test_operations.py`,
  `test_notes.py`, role matrix, admin browser tests).

**R24 Staff two-step sign-in** (added 2026-11-28)
- **Trigger:** a stolen password; a code used twice; a lost phone; the requirement locking everyone out.
- **Mitigation:** RFC 6238 test vector; a code is spent once (last step kept); 10 hashed single-use recovery codes;
  a wrong code counts towards the sign-in lockout; owners reset it (signing the person out everywhere); the
  requirement sends people to set it up, never locks them out (`identity/tests/test_two_step.py`, browser test).
- **Found by the browser test:** the sign-in form sent an empty code that the API refused: every staff sign-in
  would have failed. Fixed (blank allowed) before it left the branch.

**R25 Second person for big money moves** (added 2026-11-28)
- **Trigger:** one person adding large credit to an account they control, or sending a large refund they asked for.
- **Mitigation:** credit at or above the limit becomes a request another wallet-adjust user approves (the credit is
  added only then); a refund at or above it can't be issued or confirmed by its requester
  (`administration/tests/test_second_person.py`). Gap: two colluding staff; the Activity log shows both names.

## Coverage plan

| Zone | Backend | Shop / Admin (browser) | Exploratory |
|---|---|---|---|
| CRITICAL | edge-case unit and integration tests for every gap above; concurrency | full journeys plus error paths | a chartered session each |
| HIGH | edge tests for each gap | happy path plus top error paths | spot checks |
| MEDIUM | happy path plus key errors | happy path | on change |
| LOW | existing | none | none |

**Tested 2026-11-23:** every scenario and result is in [test-scenarios.md](test-scenarios.md); 7 bugs found and fixed, and an 8th by
the first CI runs.

**Reassess:** after any production incident (within 48 hours), when the real payment gateway, WhatsApp or email is connected, and quarterly.
