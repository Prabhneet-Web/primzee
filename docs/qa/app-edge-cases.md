# PRIMZEE shopper app — edge cases (human and machine)

**Scope:** every screen, feature and process of the Flutter app (`primzee-app`), with the website where a rule is
shared (owner rule: every shopper feature or logic change goes into the app **and** the website).
**Types:** **H** = human (what people do, type, tap, see), **M** = machine (what the API, network, data or phone does).
**Check:** the automated test that covers it (`app_test`, `edges_test`, `logic_test`, `api_test` in `primzee-app/test`;
`file::test` in `primzee-api`; web e2e spec), **Walk** = the Simulator screenshot walk (`make shots`, 45 screens,
signed out, signed in, Arabic), **Hands-on** = `make flows` (`integration_test/flows_test.dart`): 27 steps on the
Simulator that tap, type and get things wrong on purpose on every screen and check each result, **Flow** = a scripted
run against the test API (:8001, `primzee_qa`).
**Result:** Pass, **Fixed** (bug found and fixed in this pass, with its test), or Open (known, not fixed).
Run of 2026-11-30.

## 1. Start, settings and language

| ID | T | Scenario | Expected | Check | Result |
|---|---|---|---|---|---|
| A-01 | M | Build older than Admin's minimum version | Opens on the Update screen, no tabs | `app_test` update screen | Pass |
| A-02 | M | Staff edit words in Admin › Site text | App shows the edited words | `api_test` / words service | Pass |
| A-03 | H | Switch to Arabic | Whole app right to left, Latin digits | `app_test` Arabic tabs; Walk 33–36 | Pass |
| A-04 | M | App's words drift from the website's | CI fails (copies must match) | `make words` check in CI | Pass |
| A-05 | M | Admin switches "Confirm the mobile number by WhatsApp" on/off | App asks for the code before every order only while on (COD always) | `app_test` WhatsApp check on; API `test_every_order_needs…` | Pass (new) |

## 2. Network and API (machine)

| ID | T | Scenario | Expected | Check | Result |
|---|---|---|---|---|---|
| N-01 | M | A call stalls (no answer) | Gives up after 30 s; the screen offers Try again | `api_test` never answers | **Fixed** |
| N-02 | M | Server in front returns an HTML 502 page, not JSON | "Try again", no crash | `edges_test` 502 | Pass |
| N-03 | M | Sign-in expired (401) on several calls at once | One renewal shared, calls retried | `api_test` renewed once | Pass |
| N-04 | M | Renewal meets a busy/down API (503, 429) | Stays signed in, tries later | `api_test` busy or down | **Fixed** |
| N-05 | M | Renewal refused (401) | Signed out on this phone | `api_test` refused | Pass |
| N-06 | M | Connection drops while placing an order (the order may have gone through) | Next tap sends the same order key; the API returns that order, never a second | `app_test` dropped connection | **Fixed** |
| N-07 | M | API refuses the order (validation) | Message shown; next tap is a new attempt | `app_test` dropped connection (3rd tap) | Pass |
| N-08 | M | Fields the app reads that the API never sends | None (all keys exist in the API schema) | schema diff script | Pass |
| N-09 | M | Status words the app compares against | Must match the API's values | enum check script | **Fixed** (gift card, refund) |

## 3. Catalogue data (machine)

| ID | T | Scenario | Expected | Check | Result |
|---|---|---|---|---|---|
| D-01 | M | Empty catalogue | Home, Shop, Bag, Account open, say so | `edges_test` empty | Pass |
| D-02 | M | Live product whose shades were all switched off | Left out of lists; its page offers Try again; Home never crashes | `edges_test` switched off | **Fixed** (Home crashed) |
| D-03 | M | Very long names, 5-figure prices, 320 wide, text 130 %, Arabic | Nothing overflows or is cut | `edges_test` long names | **Fixed** (hero, buy bar, toolbar, choice rows, bag card, summary rows) |
| D-04 | M | Amounts like QAR 1.005 / 2.675 | Rounded as the website (1.01 / 2.68) | `logic_test` prices | **Fixed** |
| D-05 | M | Times sent in Doha time (+03:00) | Shown on the phone's clock (a 01:30 order isn't the day before) | `logic_test` dates | **Fixed** |
| D-06 | M | 1,250 points | "1,250", as the website | code review | **Fixed** |
| D-07 | M | Sale price on the night pages | Readable (9.5:1; was 2.6:1) | contrast check | **Fixed** |
| D-08 | M | A colour family with 1 style / 1 tone | "1 style · 1 tone" (was "1 styles"), app **and** website | code; Walk | **Fixed** |

## 4. What people type (human)

| ID | T | Scenario | Expected | Check | Result |
|---|---|---|---|---|---|
| T-01 | H | Phone or WhatsApp code typed on an Arabic number pad (٥٥٥٥) | Turned into 5555 as typed; code accepted | `logic_test` Arabic digits | **Fixed** (number lost, code field stayed empty) |
| T-02 | H | Phone as "5555 1234", "+974 5555-1234", "0044…" | Normalised to +974… / +44… | `logic_test` phones | Pass |
| T-03 | H | Short or junk phone | "Enter a valid mobile number, for example +974 5555 1234." | API probe; app check | Pass |
| T-04 | H | Wrong WhatsApp code / too many code requests | API message shown (429: "try again in an hour") | API probe | Pass |
| T-05 | H | Junk or lowercase promo / gift card code | Clear message ("That gift card code isn't valid…") | API probe | Pass |
| T-06 | H | Contact form left empty / bad email | Each field says what's missing in plain words before sending | code; Walk 18 | **Fixed** (was "This field may not be blank.") |
| T-07 | H | Contact topic | First topic chosen, as the website | code; Walk 15 | **Fixed** (empty required box) |
| T-08 | H | Saved address without name, mobile or city | Marked required; says what's missing before saving | code; Walk 25b | **Fixed** |
| T-09 | H | Question shorter than 10 characters | "Write at least 10 characters…", nothing sent | `app_test` asks about a product | Pass (new) |
| T-10 | H | Message over 5,000 characters | API's limit message | API probe | Pass |

## 5. Shop, product, wishlist, compare

| ID | T | Scenario | Expected | Check | Result |
|---|---|---|---|---|---|
| S-01 | H | Shop toolbar: Filters and Sort | Sort flush with the right edge; long names shorten | `app_test` Sort at the edge | **Fixed** (gap on the phone) |
| S-02 | H | Filters, sort sheets | Frosted, readable, one handle | `app_test` sheet frosted; Walk 05b/05d | Pass |
| S-03 | H | Two shades to compare | Tray with a readable Compare button | Walk 05e | **Fixed** (white on white) |
| S-04 | H | Saved prescription on a product | Fills the power picker; a power the shade lacks says so | code | Pass (new) |
| S-05 | H | Quantity on the product page | 1–10, as the website | code | Pass |
| S-06 | M | 3 boxes of a power with 2 left | Can't add; "Only 2 left" | `app_test` power picker | Pass |
| S-07 | H | Home offer "Copy code" | Readable button | code sweep | **Fixed** (white on white) |

## 6. Bag

| ID | T | Scenario | Expected | Check | Result |
|---|---|---|---|---|---|
| B-01 | H | Bag layout | Frosted card per line; shade+power chip opens Change power; compact stepper; price at the edge, "each" when several; total + Checkout bar | look render; owner review | **Redesigned** |
| B-02 | M | Quantity 0 / −1 / 21 sent | API refuses with the field named | API probe | Pass |
| B-03 | M | Sold out while in the bag | API 409 "This power is sold out." shown | API probe | Pass |
| B-04 | H | Signed in with wallet credit | "QAR 50 in your wallet is used at checkout" | Walk 09b | Pass (new) |
| B-05 | H | Remove a line by mistake | Removed at once, with Undo on the toast putting the same boxes back (app and website) | `app_test` offers Undo | **Fixed** |

## 7. Checkout and payment

| ID | T | Scenario | Expected | Check | Result |
|---|---|---|---|---|---|
| C-01 | H | Place order with fields missing | Each field named, nothing sent | `app_test` names each missing field | Pass |
| C-02 | H | Guest, card, check on | Code screen first; no order sent | `app_test` WhatsApp check on | Pass (new) |
| C-03 | H+M | Guest confirms the code | Signed in, bag carried over, order placed | Flow | Pass |
| C-04 | H | After the code, the account's old bag merges in | Back to checkout with fresh totals; shopper taps Place order again (as the website) | code | **Fixed** (placed at once) |
| C-05 | M | Verified shopper orders for another number | Refused until that number is confirmed | API test | Pass |
| C-06 | M | Admin turns the check on while checkout is open | API refuses; app opens the code step | code | Pass |
| C-07 | H | Saved addresses (2+) | Default filled; picker to switch | code | Pass (new) |
| C-08 | M | Coupon + points | Coupon and points rows don't double-count | `app_test` order adds up | **Fixed** |
| C-09 | H | Double tap Place order | One order (same key, button busy) | API test retried submit | Pass |
| C-10 | M | Same-day after the cut-off | Shown, switched off, with the reason | Walk 31 | Pass |

## 8. Orders, refunds, returns, reviews

| ID | T | Scenario | Expected | Check | Result |
|---|---|---|---|---|---|
| O-01 | M | Refund succeeded | "refunded to …" (was always "being refunded") | `app_test` order adds up | **Fixed** |
| O-02 | M | COD order part-paid by gift card and wallet | "Pay QAR 135 on delivery" (what the courier collects), app and website | `app_test` order adds up | **Fixed** (app and website) |
| O-03 | M | Just-placed card order still confirming / failed | "Waiting for payment confirmation…" / ✕ "The payment didn't go through", as the website | code | **Fixed** (tick and "received") |
| O-04 | H | Order history | Each step with its time | code; Walk 22 | **Fixed** (dates only) |
| O-05 | H | Pickup order | "Open in Maps" | code | **Fixed** (missing) |
| O-06 | H | Order line | Shade and power on one line, "× n" under the price | Walk 22 | **Fixed** (wrapped) |

## 9. Wallet, rewards, gift cards

| ID | T | Scenario | Expected | Check | Result |
|---|---|---|---|---|---|
| W-01 | H | Wallet | Balance by source, filters, statement download | Walk 23 | **Fixed** (missing) |
| W-02 | H | Redeem a code | Account and bag show the new balance | code | **Fixed** (stale) |
| W-03 | H | Rewards level | Benefits listed; points expiring within 30 days warned on Account | Walk 24 | **Fixed** (missing) |
| G-01 | M | Gift card paid / still pending / void / never heard back | Sent only once paid; otherwise "didn't go through" / "will be emailed as planned" | `app_test` gift card | **Fixed** (said sent while unpaid) |
| G-02 | H | Gift card payment methods | Same as the website (card, Apple Pay, Google Pay) | code | **Fixed** (card only) |

## 10. Layout, glass and accessibility

| ID | T | Scenario | Expected | Check | Result |
|---|---|---|---|---|---|
| L-01 | H | Try on disc | Whole disc shown and tappable | `edges_test` (text 130 %) | **Fixed** (cut) |
| L-02 | H | Try on tab "Open the camera" | Above the tab bar, dark words on white | `app_test` Open the camera | **Fixed** (hidden, white on white) |
| L-03 | H | White buttons everywhere | Dark words | code sweep | **Fixed** (hero, Try on, compare, offer) |
| L-04 | M | Page rebuilt already scrolled (language switch) | Frosted bar, not a clear bar over content | code; Walk 34 | **Fixed** |
| L-05 | H | Phone's high-contrast setting | Glass turns solid | code | Pass |
| L-06 | H | Help and legal pages | Grouped as the website, licence number shown | Walk 17 | **Fixed** (missing) |

## 11. Hands-on run on the Simulator (`make flows`, 27 steps)

| ID | T | Scenario | Expected | Check | Result |
|---|---|---|---|---|---|
| F-01 | H | Home → Shop all shades; search with no match, then cleared; colour chip; Filters; Sort low→high; compare two | Each does what it says (counts, order, tray, compare page) | Hands-on 1–7 | Pass |
| F-02 | H | Product: power first, per-eye, Add to bag | Bag count +1 | Hands-on 8–10 | Pass |
| F-03 | H | Bag: + and −, power chip, Secure checkout | Quantity follows; Change power opens; checkout opens | Hands-on 11–13 | Pass |
| F-04 | H | "Added to your bag" toast, then straight to the Bag | Toast cleared on the tab change (it sat over Secure checkout; its link was 1.4:1) | Hands-on 13 | **Fixed** |
| F-05 | H | Guest checkout: empty, short mobile, Arabic digits, code screen, wrong code | Fields named; refused; 5555 1234; code screen; wrong code refused | Hands-on 14–18 | Pass |
| F-06 | H | Track wrong pair; Contact empty then real; gift card balance empty then junk | Said plainly each time; message sent and thanked | Hands-on 19–22 | Pass |
| F-07 | H | Signed in: address empty then saved then removed; wallet filter and empty code | Says what's missing; saved; removed; filter applied; asks for the code | Hands-on 24–25 | Pass |
| F-08 | H+M | Verified shopper pays on delivery, then cancels | Order placed ("on delivery"), then Cancelled | Hands-on 26 | Pass |
| F-09 | H | Switch to Arabic and back | Right to left, then left to right | Hands-on 27 | Pass |
| F-10 | M | Rows on frosted sheets (power list, switches) | Press ripple shows (glass hid it: framework warning) | Walk | **Fixed** |
| F-11 | H | Saved address card | The name once (it showed as the title and again under it) | Hands-on 24 screenshot | **Fixed** |
| F-12 | H | Whole run | 27 of 27 steps pass | `make flows` | Pass |

## 12. Round 2 (2026-11-30): human slips, account lists, payment, sheets, gift cards

Charters (Simulator against the test stack, plus code reading and widget tests):

- **C20** Explore the wishlist, Offers, Bestsellers, Help and About, signed out, to discover dead ends.
- **C21** Explore reminders, prescriptions and the profile, with empty and wrong input, to discover unclear or
  unseen messages.
- **C22** Explore card payment (open, close, failed) and returns and reviews on delivered orders, to discover stuck
  states.
- **C23** Explore double taps, going back mid-flow and signing out, to discover repeated actions and lost input.
- **C24** Explore the try-on with its server off, to discover a broken state.

| ID | T | Tag | Scenario | Expected | Check | Result |
|---|---|---|---|---|---|---|
| R2-01 | H | BUG | Double tap Add to bag | Added once; the button waits (the website already did) | `app_test` Add to bag (slow network; fails without the fix) | **Fixed** |
| R2-02 | H | BUG | Double tap Reorder now (or any account-list button) | Once: the bag was filled twice | `app_test` Reorder now (fails without the fix) | **Fixed** (one guard for every account list) |
| R2-03 | H | BUG | Double tap Buy again | Added once | code (same guard as Add to bag) | **Fixed** |
| R2-04 | M | BUG | Failed card payment, "Try paying again" | Did nothing: the API takes a payment only while the order waits, and a failed order is over. Now the same boxes go back in the bag | `app_test` failed card payment | **Fixed** |
| R2-05 | H | BUG | A message from a form sheet (reminder name missing, prescription, return, review, change power) | Showed on the page under the sheet, unseen. Now drops in from the top, above it | `app_test` message over a sheet; hands-on 33, 36 | **Fixed** |
| R2-06 | M | BUG | That fix first used GetX's own snackbar: while one shows, `Get.back()` closes it instead of the sheet | A form saved within four seconds of a message stayed open (hands-on 36). Now an overlay of our own | `app_test` (closing the sheet still closes it) | **Fixed** |
| R2-07 | H | BUG | Second return on the same order | The form came back filled with the last one's boxes and reason; now fresh | code | **Fixed** |
| R2-08 | H | BUG | Remove a prescription; stop a reorder plan | Asks first, as the website (it didn't) | hands-on 34 | **Fixed** |
| R2-09 | H | UX | Review stars | Pale plum on the dark sheet (were dark plum, about 1.6:1) | screenshot | **Fixed** |
| R2-10 | H | UX | Review sent with no stars | "Choose a rating from 1 to 5 stars." (was "Your rating"), app and website | hands-on 36 | **Fixed** (both) |
| R2-11 | H | UX | Prescription with no name | "Please fill in name." before sending (the API's own is "This field may not be blank.") | hands-on 34 | **Fixed** |
| R2-12 | M | UX | Card payment page slow to load; the gateway sends the shopper back twice | A thin loading bar; closes once (a second close would have shut the order page too) | code | **Fixed** |
| R2-13 | H | UX | Gift cards (redesign, below) | Fields missed at the top are scrolled to; the message is capped at 300 with a counter; the thank-you shows the card and a way on | renders at 393 and at 320 with text 130 % | **Fixed** |
| R2-20 | H | BUG | Order with every box already on a return | Still offered "Request a return"; the form was then refused with "You can't return more boxes than you ordered" (website and app). The API now offers it only while a box is left; a rejected return gives its box back | `test_operations_edges.py::test_r7_02b…` (fails without the fix); hands-on 37 | **Fixed** (API, so both) |
| R2-21 | H | UX | Offers page, welcome offer | "10% off" (showed "10.0% off"; the website showed 10%) | screenshot | **Fixed** |
| R2-22 | H | UX | Card order just placed, waiting for the payment | "Waiting for payment confirmation…" once (it showed in the intro and again under it) | screenshot | **Fixed** |
| R2-14 | H | QUESTION → BUG | Reminders: the note promises "Add to calendar" | Owner: build it. The app opens the phone's own new-event screen, filled in: 9:00 on the day due, repeating every N days, as the website's file. No calendar permission on Android; on iOS 15–16 Apple asks once (iOS 17+ doesn't) | `app_test` Add to calendar (the event) | **Fixed** (app; the website had it) |
| R2-15 | H | QUESTION → BUG | Card order, payment page closed without paying | Owner: fix it. After the wait for the gateway (about 30 s on the website, a minute in the app) the order says "We haven't received your payment yet…" with **Pay now**, which opens a new payment page; once the order has run out of time the API refuses and the page shows it as it is | `app_test` Pay now; `checkout.spec.ts` Pay now (Playwright clock) | **Fixed** (app and website) |
| R2-16 | H | IDEA → BUG | Guest fills checkout, goes back to the bag, returns | What they typed is still there: kept in memory in the app, in this tab's session storage on the website; gone once an order is placed; signed-in shoppers are filled in from the account | `app_test` steps back from checkout; `checkout.spec.ts` guest steps back | **Fixed** (app and website) |
| R2-17 | H | NOTE → BUG | Quick taps on + in the bag | The number shows at once and quick taps add up (+ + + from 1 is 4); each line sends one change at a time, always the newest; Secure checkout waits for it in the app | `app_test` quick taps (sends 2, then 4); `checkout.spec.ts` quick clicks (4 after a reload) | **Fixed** (app and website) |
| R2-18 | M | NOTE | Try on with its server off | Error state with Try again; Close comes back | hands-on 27 | Pass |
| R2-19 | H | NOTE | Wishlist save/remove, Offers, Bestsellers, Help page, About, profile save, card page then close and cancel, sign out | Each does what it says | hands-on 23–26, 35, 38, 39 | Pass |

**Gift card screen redesign** (ui-ux-pro-max): the card preview shows the value (fading as it changes, at once with
reduced motion), who it's for, the first lines of the message in italics and the day it's emailed; values are even
tiles three to a row; "Payment" heads the payment choices; Pay carries a lock; Check a balance opens on its own
sheet instead of sitting under the form as a second button; the date field shows its help; the thank-you shows the
card, a spinner while confirming and "Explore the collection".

**Debrief.** Coverage: C20 covered, C21 covered, C22 covered (card through the fake gateway only), C23 partial
(back mid-flow covered by R2-16 only; no Android back-button pass), C24 partial (server off only, no camera on the
Simulator). The biggest finds were R2-05 (every message from a form sheet was invisible) and R2-20 (a return offered,
then refused). Hands-on run: `make flows`, 39 of 39 steps pass (27 from round 1 plus 12 new: wishlist, Offers,
Bestsellers, Help, About, try-on, reminders, prescriptions, profile, review, return, card page, sign out). Test data
and sessions were removed from `primzee_qa` afterwards.

## Open items

- Fixed since the first draft: Undo after removing a bag line, "Remove this address?" before removing one, the
  website's "pay on delivery" figure, and the API now reads Arabic-Indic digits in phones and WhatsApp codes
  (`identity/tests/test_auth.py::test_arabic_indic_digits_…`), so the website is covered too.
- **Connect Google/Apple, checkout location pin, wallet above the WhatsApp step-up amount:** deferred features.
