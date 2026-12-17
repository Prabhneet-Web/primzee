# PRIMZEE round 4: website, admin and the API between them

**Date:** 2026-12-09 / 10 (two parts: 9 Dec 23:47 to 10 Dec 00:25 IST, then 10 Dec 09:28 to 10:05 IST after the Mac restarted)
**Build:** branch `feat/shopper-app` at `d00a4aa`.
**Scope:** the shopper website (`primzee-web`), PRIMZEE Admin (`primzee-admin`) and the API (`primzee-api`). The Flutter app was tested by another tester. Where a finding's logic lives in the API, or is mirrored in the app, the finding says so.
**Where it ran:** the isolated test stack only:
- API on 127.0.0.1:8001 (runserver, DEBUG on), database `primzee_qa`, Redis db 2;
- website built from a scratch copy of `primzee-web`, served on :3100 (first `next start`, then from 09:53 the production `standalone` server bound to 127.0.0.1);
- admin (Vite dev) on :5174, pointed at :8001.

The owner's stack (:8000, :3000, :5173, database `primzee`) and the other tester's stack (:8003, :5175, `primzee_qa_app`) were never touched. The try-on on :5180 was not used.

**How:** 10 chartered sessions (SBTM), with tagged notes as I went. The tools were:
- Playwright with Chrome at 320, 360, 390, 768 and 1440 px, in English and Arabic;
- axe-core (WCAG 2.0/2.1/2.2 A and AA tags), a keyboard-only pass and a touch-target check;
- direct API calls as the website, as a guest, and as each staff role;
- read-only SQL on `primzee_qa`.

Every bug below was reproduced at least twice before it was filed. The checkout WhatsApp-code bug was reproduced 9 times (5 as a guest, 4 in the wallet step-up panel). Each finding lists the orders and shoppers it was seen on.

**Use my location:** I made 4 real OpenStreetMap lookups (Doha EN, Lusail AR, Salwa EN, Lusail EN), each with made-up coordinates and spaced more than a second apart. After the restart, every location test used a mocked lookup, so no further calls went out.

**Already known, not re-reported:** everything in the earlier `docs/qa` reports, and the deferred items:
- Google/Apple sign-in, push notifications, card top-ups off by default;
- no email service, the fake gateway, WhatsApp not connected;
- the real try-on domain, the app icon.

Where this round overlaps the PM's round-4 review (`docs/qa/round4-pm-review.md`), the finding names the PM item.

**Evidence:** screenshots and scripts lived in the session scratchpad. The restart wiped the first part's files, so I re-captured the important findings after it. As the hard rules require, the scratchpad was deleted at the end, so the screenshots are gone too. Each finding therefore quotes what was observed: URLs, requests, totals, order numbers and log lines. The order numbers are still on `primzee_qa`.

## Verdict

**NO-GO for a public launch of the website.**

Two Critical problems block it:
1. **A new shopper can't order on the website.** At checkout, "Send code by WhatsApp" reloads the page instead of sending a code (R4-W-01). Every order needs that code, because the WhatsApp check is on by default. The wallet's "confirm it's you" panel has the same fault.
2. **Wallet payments are charged more than the total shown.** R3-W-02's guard ("charge only what the button showed") stops working whenever the wallet covers the order. A price rise, or a promo code switched off, is quietly taken from the wallet (R4-W-02).

Both have small, well-understood fixes.

The admin, the role matrix, idempotency, the wallet minimum, the bonus maths, IBAN refunds and 13 of the 15 round-3 findings now hold. Two of those are only partly closed:
- R3-W-02: the wallet path is still open (R4-W-02).
- R3-W-05: the bag still shows a switched-off item as normal (R4-W-13).

The admin side is close to launch quality. The website needs R4-W-01 to R4-W-07 fixed, then a re-test.

| Severity | Count | IDs |
|---|---|---|
| Critical | 2 | R4-W-01, R4-W-02 |
| Major | 5 | R4-W-03 to R4-W-07 |
| Minor | 11 | R4-W-08 to R4-W-18 |
| Polish | 4 | R4-W-19 to R4-W-22 |

The severity scale is the same as round 3:
- **Critical:** blocks orders for many shoppers, or loses money.
- **Major:** wrong money, a security or privacy gap, a broken staff task, or shoppers misled at the point of paying.
- **Minor:** a misleading promise, a missing label, or a narrow edge case.
- **Polish:** wording, dates and accessibility details.

## Charters and coverage

| # | Charter | Coverage | What was done |
|---|---|---|---|
| C1 | Explore the **wallet minimum** at checkout, in the bag and on the wallet tab, with balances at, below and above it, combined with a promo code, a gift card, points and COD, to discover wrong totals, rounding and unclear notes | **Covered** | With a minimum of 20: balances of 19.99, 20.00 and 20.01. Each note was checked in the bag, checkout and wallet tab at 390 and 1440. The full mix (PRIMZEE10 + 500 points + gift card 100 + wallet 30 + COD) adds up to the fils, and was delivered and part-returned (PRZ-26-EUM3DU). Wallet total changes were checked: price rise and coupon switched off (R4-W-02). |
| C2 | Explore the **wallet bonus** with top-ups, the bonus period, the maximum balance, pay-back and the books, to discover wrong maths and broken limits | **Partial** | 5% over 30 days gives 10 on 200. The run is idempotent and repeats each period, the bonus earns no further bonus, and the books balance. Over the maximum balance: R4-W-10. Pay-back keeping the bonus: owner question. **Not done:** card top-ups through the website (off by default), and the nightly task run by Celery beat (called directly instead). |
| C3 | Explore **returns with bank details** (COD refunds) with valid, invalid and foreign IBANs and each staff role, to discover leaks and dead ends | **Covered** | Mod-97 IBAN check, spaces and lower case. A return refunded 111.10 to cash; once confirmed, the IBAN is erased. Problems found: support sees the full IBAN (R4-W-12), a collection day in the past is accepted (R4-W-11), and dashes and Arabic digits are refused (R4-W-18). |
| C4 | Explore **checkout as a guest and as a signed-in shopper**, including the WhatsApp step, the wallet step-up, card payment and the back button, to discover dead ends | **Covered** | Problems found: R4-W-01 (9 repros, EN/AR, 390/1440, button and Enter key), R4-W-06, R4-W-14 and R4-W-16. A double click on Continue to payment made 1 order (PRZ-26-BNH9AB). The fake gateway paid, and the order page shows "Arrives by Mon 14 Dec". |
| C5 | Explore **Admin › Messages to customers** with broken placeholders, unknown names and Arabic, to discover messages that never go out | **Covered** | In both the API and the admin UI (R4-W-05). Unknown names are refused with a clear message, and "Back to ours" works. |
| C6 | Explore **Use my location** with a refused permission, outside Qatar, the API down, and switching to another address, to discover a wrong pin or a stuck form | **Partial** | 4 real lookups, then mocked. Refused permission, Dubai and Salwa all give clear messages; NaN, inf and out-of-range input get 400. Problems found: R4-W-04, R4-W-08 and R4-W-09. **Not done:** more real-world places (kept to the OSM budget). |
| C7 | Re-check **every round-3 finding** (R3-W-01 to 15) and the PM's round-3 P0/P1 items that touch web, admin or API | **Covered** | See the regression tables. |
| C8 | Explore **UI and accessibility** at 320, 360, 390, 768 and 1440 px in EN and AR with axe, the keyboard, touch targets and reduced motion, to discover layouts that break and controls that can't be reached | **Partial** | axe on 12 pages × 4 widths × 2 languages (96 page views): 0 violations. Overflow at 320/360 (R4-W-07). The keyboard pass on checkout was good. Small targets: R4-W-22. **Not done:** a real screen reader, 200% browser zoom as a separate pass (reflow was covered by the 320 px pass), and Lighthouse or Core Web Vitals. |
| C9 | Explore **Admin hands-on**: pack, ship and deliver; two staff on one order; Search; Banners including "App: welcome slides"; gift cards; settings reaching the shop | **Partial** | Two sessions packed the same order at once: 1 pack, stock moved once. Ship (Arabic tracking number) and Deliver both worked in the UI. Search: R4-W-17. Banners: windows and links validated. R3-W-15 is fixed. **Not done:** the admin at phone width, the Arabic admin end to end, and Accounts screens beyond the self-checks. |
| C10 | Explore **human behaviour**: switching language mid-checkout, double clicks, parallel orders, account deletion and export, to discover lost input and false confirmations | **Partial** | Problems found: R4-W-15 (language switch loses the address) and R4-W-03 (a false "deleted"). 3 parallel wallet orders on one bag made 1 order and 1 debit. **Not done:** a slow 3G pass this round, and session expiry beyond the R3-W-01 re-test. |

### Debrief

As in round 3, the risk sits in the **seams**: between a form and the form it sits inside, between the shown total and the stored-value total, and between what the API refuses and what the website says.

Single actions are solid:
- double clicks;
- idempotency keys;
- parallel orders;
- the role matrix on new endpoints;
- 409s on a changed total (card and COD);
- settings propagation;
- the IBAN life cycle.

Three root causes explain the Critical and most of the Major findings:
- **Nested forms in Checkout:** `PhoneCode` renders its own `<form>` inside the checkout `<form>` (R4-W-01, both panels).
- **The total check compares only what's left to pay, not what's taken from stored value:** R4-W-02.
- **Website handlers that don't check the API's answer:** R4-W-03, R4-W-08.

## Session log

All times are IST. For the first part, times come from the evidence files' timestamps; for the second part, they come from a note helper that stamped the wall clock. Tags: BUG, NOTE, QUESTION.

| Time | Tag | Observation |
|---|---|---|
| 9 Dec 23:48 | NOTE | Stack A up: API :8001 on a freshly seeded `primzee_qa`, website built from a copy on :3100, admin on :5174. |
| 23:51 | BUG | A price rise mid-checkout: wallet −129 / to pay 0 was shown, 139 was taken from the wallet (PRZ-26-S56WC6, PRZ-26-MJJDF4) → R4-W-02. |
| 23:52 | BUG | PRIMZEE10 switched off mid-checkout while the wallet covers the order: the discount is dropped silently and 129 is taken (API: PRZ-26-5QNBXD, PRZ-26-ACPKZ2; browser 23:57: PRZ-26-WXW723, PRZ-26-MFJ7MY) → R4-W-02. |
| 23:53 | NOTE | The full mix (promo + 500 points + gift card 100 + wallet 30 + COD) adds up (PRZ-26-EUM3DU). |
| 23:54 | NOTE | Bonus 5%/30 days: 10 on 200, idempotent, repeats per period; the books balance. |
| 23:54 | BUG | The bonus takes the balance past `wallet_max_balance` (300 → 315) → R4-W-10. |
| 23:54 | QUESTION | Paying back a top-up leaves its bonus credit in the wallet. |
| 23:56 | NOTE | Minimum 20: 19.99 is refused with a clear note; 20.00 and 20.01 pay. Bag, checkout and wallet tab agree. |
| 23:56 | BUG | "Your gift card covers this order" appears when the wallet covers it → R4-W-19. |
| 23:57 | QUESTION | A wallet-only order's cancel offers "How I paid (3 to 10 days)". |
| 00:01 | NOTE | R3-W-01, 02 (card/COD), 03, 04, 06, 07, 08, 09, 10 and 14 re-tested: fixed. |
| 00:02 | BUG | A switched-off item still looks normal in the bag; only Place order refuses it → R4-W-13. |
| 00:03 | NOTE | IBAN check: checksum, spaces and lower case are fine; dashes and Arabic digits are refused (R4-W-18); a foreign IBAN is accepted (question); the IBAN is erased after confirmation. |
| 00:04 | BUG | Collection day 2026-12-01 (in the past) accepted → R4-W-11. |
| 00:04 | BUG | The full IBAN is visible to the customer support role → R4-W-12. |
| 00:05 | BUG | Wording with a stray or missing brace saves, then the message never sends (PRZ-26-HDU4M4, PRZ-26-DG9QAK) → R4-W-05. |
| 00:06 | BUG | A West Bay pin is kept on an Al Wakrah address (PRZ-26-J889Q4) → R4-W-04. |
| 00:06 | BUG | Lookup network failure: the note is stuck and an uncaught `Failed to fetch` appears → R4-W-08. |
| 00:06 | BUG | Lusail fills the city "Al-Daayen" / "الضعاين" with an empty street → R4-W-09. |
| 00:09 | BUG | Guest checkout: "Send code by WhatsApp" reloads to `/checkout?phone=…` and no code is requested (AR 390, EN 1440, Enter key) → R4-W-01. |
| 00:09 | BUG | The WhatsApp phone box isn't prefilled from the Contact mobile → R4-W-16. |
| 00:10 | BUG | Arabic-Indic digits in the code field are stripped; Verify stays off → R4-W-06. |
| 00:10 | NOTE | OTP request limit (10/h per IP) shared with the PM reviewer; cleared in my Redis db 2 only. |
| 00:12 | NOTE | A double click on Continue to payment made 1 order (PRZ-26-BNH9AB). |
| 00:12 | BUG | Back from the gateway lands on "Your bag is empty" → R4-W-14. |
| 00:17 | NOTE | Coordinator note 1 confirmed: the wallet step-up panel reloads the same way (2 repros). |
| 00:18 | NOTE | Card paid at the fake gateway; the order page shows "Arrives by Mon 14 Dec". |
| 00:22 | NOTE | The admin order page has no map pin. By design, the pin shows only on Deliveries for own-delivery orders. |
| about 00:25 | NOTE | Cut off by a usage limit; the Mac then restarted, and the scratchpad and my servers were gone. |
| 10 Dec 09:30 | NOTE | Stack A rebuilt (no migrations pending on `primzee_qa`); the try-on on :5180 was left alone. |
| 09:32 | BUG | R4-W-01 re-captured: GET `/en/checkout?phone=55400601` and `/ar/checkout?phone=55400601`, no `otp/request`, the form emptied. |
| 09:33 | BUG | R4-W-01 step-up re-captured: GET `/en/checkout?phone=%2B97455400613` and `…614`, no `phone/request`. |
| 09:35 | BUG | R4-W-02 re-captured: showed 116.10, took 129 (PRZ-26-BSZDHU, PRZ-26-NWZ627). |
| 09:36 | BUG | R4-W-04 re-captured with a mocked lookup (PRZ-26-2R93HP, PRZ-26-96WXU4); R4-W-08 re-captured. |
| 09:38 | BUG | R4-W-05 re-captured in the admin UI; PRZ-26-3RVQVS `order.placed` stays queued with a `ValueError`. Wording reset. |
| 09:41 | NOTE | Admin search and banners checked (R4-W-17); test banners deleted. |
| 09:42 | NOTE | Two staff packed the same order at once: one pack, stock −1 once; ship and deliver in the UI. |
| 09:53 | NOTE | R3-W-11 fixed. Shop switched to the standalone server on 127.0.0.1. |
| 09:53 | BUG | The header overflows at 320 and 360 px → R4-W-07. axe: 0 violations on 96 page views. |
| 09:55 | NOTE | R3-W-12 and R3-W-15 fixed; R3-W-13 mostly fixed. |
| 09:55 | BUG | R4-W-06 re-confirmed on `/ar/account`. |
| 09:56 | BUG | Switching language mid-checkout loses a signed-in shopper's typed address → R4-W-15. |
| 09:56 | NOTE | Keyboard pass on checkout is good; 3 parallel wallet orders made 1 order (PRZ-26-JC7RWG). |
| 09:57 | BUG | "Delete my account" says deleted when the API refused → R4-W-03. |
| 09:58 | NOTE | Touch targets under 44 px → R4-W-22. Accounts self-check mismatch traced to my own test credit (see "Data left behind"). |

## Findings

Order: most severe first. "App too" means the same logic lives in the API or is mirrored in the Flutter app, so the fix belongs in both (owner's parity rule).

### R4-W-01 · Critical · Website checkout: "Send code by WhatsApp" reloads the page, so a new shopper can't order (and the wallet step-up panel can't send a code)

Same as R4-PM-01; confirmed with my own evidence, including the step-up panel the PM suspected.

**Area:** website checkout, signed out. The shopper's mobile must be confirmed for every order (Admin › Settings, on by default). Also the wallet "confirm it's you" panel, for signed-in shoppers who pay more than `wallet_step_up_amount` (500) from the wallet.

**Steps (guest):**
1. Signed out, add any power of Diamond Silver Mist, then open `/en/checkout` (also `/ar/checkout`).
2. In the panel "Confirm your mobile number with the WhatsApp code we send…", type `55400601` in "Mobile number".
3. Press "Send code by WhatsApp", or press Enter in that box.

**Expected:** a POST to `/api/v1/auth/otp/request`, then the 6-digit code field.

**Actual:** the browser submits a GET to `/en/checkout?phone=55400601`. The page reloads at the top with the checkout fields empty. There is no `otp/request` and no code field, and the place-order button stays disabled. The mobile number lands in the address bar, and so in browser history and any analytics URL.

Reproduced at EN 390, AR 1440 and EN 1440, with the button and with Enter: 5 guest repros, 2 of them after the restart.

**Steps (wallet step-up):**
1. A signed-in shopper has wallet 700, and their phone was last verified more than 10 minutes ago.
2. The bag holds 5 boxes (645).
3. At checkout, open "Change the amount" and type 645 in the wallet amount.
4. In the panel "For larger wallet payments, confirm it's you…", press "Send code by WhatsApp".

**Actual:** GET `/en/checkout?phone=%2B97455400613`, with no `me/phone/request` (shoppers 613 and 614). The shopper can still pay up to 500 from the wallet. Paying more than 500 from the wallet is impossible on the website.

**Suspected cause:** nested forms. `primzee-web/src/components/checkout/Checkout.tsx:444` opens the checkout `<form>`. Inside it, the panels at `Checkout.tsx:828-838` (`needsVerification`) and `:789-800` (`stepUp`) render `PhoneCode`. `PhoneCode` (`primzee-web/src/components/SignIn.tsx:73` and `:111`) renders its own `<form className="signin">`. The browser submits the outer form natively, as a GET named by the inner input. The fix: render `PhoneCode` without a `<form>` when it is embedded, or move the panels outside the checkout form.

**Why e2e missed it:** the web e2e signs in first, so the panel never shows.

**Workaround today:** sign in from Account first.

**App too?** No: the app has no HTML forms. But the server-side requirement means the website is the only broken client.

### R4-W-02 · Critical (money) · When the wallet covers the order, a price rise or a switched-off code is taken from the wallet without a word

**Area:** checkout with wallet credit, signed in. This is R3-W-02's case, through the wallet.

**Steps (coupon):**
1. A new shopper with wallet 200 adds 1 box (129) and applies PRIMZEE10.
2. Checkout shows: Subtotal QAR 129 · Discount −QAR 12.90 · Total QAR 116.10 · Wallet −QAR 116.10 · To pay QAR 0.
3. In Admin, switch PRIMZEE10 off (any staff edit to the code).
4. Tick the two boxes and press Place order.

**Expected:** 409 "Your bag or its prices changed. Check the new total…", the same as for a card or COD payment.

**Actual:** the order is placed with no message. The order total is 129.000, the discount 0.000, and the wallet is charged **129.000**: QAR 12.90 more than the 116.10 the shopper saw.
- Browser: PRZ-26-BSZDHU and PRZ-26-NWZ627 (after the restart), PRZ-26-WXW723 and PRZ-26-MFJ7MY (before).
- API: PRZ-26-5QNBXD and PRZ-26-ACPKZ2.

**Steps (price):** the same, but staff raise the price from 129 to 139 while the shopper is on checkout. The screen showed wallet −129 / to pay 0; the order took **139** from the wallet (PRZ-26-S56WC6, PRZ-26-MJJDF4).

**Suspected cause:** `primzee-api/orders/services.py:172-183`.

```python
stored = priced.gift_card_amount + priced.wallet_amount
due = priced.total - stored
as_shown = expected_amount_due is not None and money(due, ...) == money(expected_amount_due, ...)
if cart.coupon_id and priced.coupon_error and not as_shown: raise coupon_invalid
if expected_amount_due is not None and not as_shown: raise total_changed (409)
```

The website sends only `expected_amount_due: quote.amount_due` (`Checkout.tsx:302`). The wallet auto-amount grows to absorb any change, so `due` stays 0 and passes. That also silences the `coupon_invalid` branch.

**Fix:** also send and compare the shown total (or the wallet and gift-card amounts the shopper saw).

**App too?** Yes: the check is in the API. The app sends the same field, so check what it shows.

From reading the code, a gift card that covers the order has the same exposure (it is part of `stored`). I did not run it separately.

### R4-W-03 · Major (privacy) · "Delete my account" says "Your account has been deleted." when the API refused to delete it

**Area:** website, Account › Privacy.

**Steps:**
1. A signed-in shopper has refund money in the wallet (QAR 30 of refund credit, the shopper's own money).
2. Open Account › Privacy, press "Delete my account" and accept "Delete your account? Orders are kept for accounting, without your details. This can't be undone."

**Expected:** the API's message: "This account still has refunds or top-ups in its wallet. Spend them, or ask us to pay them back, first." The shopper stays signed in.

**Actual:** `DELETE /api/v1/store/me` returns **409**. The website still signs the shopper out and shows the toast "Your account has been deleted." The account stays active, with name, mobile, addresses and orders. The shopper believes the data is erased (shoppers +97455400691 and …692).

**Suspected cause:** `primzee-web/src/components/account/AccountView.tsx:654-657` awaits `client.DELETE("/api/v1/store/me")` without checking its `error`, then always calls `signOut()` and `toast(a.deleted)`. The data download button just above it doesn't check its error either.

**App too?** No: `profile_controller.dart:60-64` uses `_try` and shows the API's message.

### R4-W-04 · Major · "Use my location" keeps the old pin when the shopper picks another saved address, so the driver gets the wrong place

Same as R4-PM-06.

**Steps:**
1. A signed-in shopper has two saved addresses: Doha (zone 66) and Al Wakrah (zone 90, "Al Wakrah souq").
2. At checkout, press "Use my location" (the phone reports 25.3213, 51.527, West Bay).
3. Choose the Al Wakrah address from "Saved address", pay cash on delivery and place the order.

**Expected:** the pin is cleared, or the shopper is asked whether it still applies.

**Actual:** the order has city Al Wakrah, zone 90, "Al Wakrah souq", **latitude 25.321300, longitude 51.527000**: a West Bay pin about 15 km away. Deliveries gives the driver a Google Maps link to that pin. The note "Filled from your location. Check it…" also stays on screen. Typing a new address by hand doesn't clear the pin either.

Orders: PRZ-26-J889Q4 (real lookup), and PRZ-26-2R93HP and PRZ-26-96WXU4 (mocked lookup, after the restart).

**Suspected cause:** `Checkout.tsx:705` sets `pin`. The saved-address `onChange` (`Checkout.tsx:675-678`) only calls `setValues(fromAddress(a))` and never clears the pin or the note.

**App too?** Yes, according to the PM (R4-PM-06).

### R4-W-05 · Major · Admin › Messages to customers accepts broken braces and format codes; the message then never sends

**Steps (Admin UI):**
1. Open Website › Messages to customers › Order received.
2. Set the English subject to `Order {order_number received` and press Save English.

**Actual:** "Saved. The next message uses it." `Order {order_number:>99999999} received` is also accepted. `{ordr_number}` is correctly refused ("This message can't fill in {ordr_number}…").

The next order with an email (PRZ-26-3RVQVS, placed after the save) has `order.placed` **queued forever**. The worker log shows:

```
ValueError: expected '}' before end of string
  File "engagement/tasks.py", line 36, in send_notification
```

Before the restart: `Thanks :} {order_number}` and `{order_number` (PRZ-26-HDU4M4, PRZ-26-DG9QAK). Nothing in Admin shows that messages are stuck.

**Risk (from reading the code, not run):** a width code such as `{order_number:>99999999}` makes `str.format` build a string of about 100 MB for each message, on the worker. `{order_number.__class__}` also passes the check.

**Suspected cause:** `primzee-api/administration/wording.py:40`. `_PLACEHOLDER = re.compile(r"\{(\w*)\}")` only finds well-formed `{name}`; stray braces and format specs are never checked. Then `engagement/tasks.py:36` runs `subject.format(**values)`.

**Fix:** validate with `string.Formatter().parse()`, and allow only bare names: no conversion, no spec, no attribute or index. Then render a test message at save time.

**App too?** Not applicable (server).

### R4-W-06 · Major · Website: Arabic-Indic digits typed into the WhatsApp code are thrown away, so the shopper can't sign in

**Steps:**
1. At `/ar/account` (or checkout), type the mobile as `٥٥٤٠٠٦٥٠`. It is accepted: the phone field converts Arabic digits.
2. In "رمز من 6 أرقام", type `١٢٣٤٥٦` (an Arabic keypad's digits).

**Expected:** the code is read as 123456.

**Actual:** the field stays **empty** and "Verify and sign in" stays disabled. Seen twice: before the restart, and again at 09:55 with the code request mocked.

**Suspected cause:** `primzee-web/src/components/SignIn.tsx:93`, where `setCode(e.target.value.replace(/\D/g, ""))` deletes every non-ASCII digit. The phone helper already maps them: `Checkout.tsx:33` uses `replace(/[٠-٩۰-۹]/g, …)`.

**App too?** No: the app's sign-in uses `utils/latin_digits.dart`.

### R4-W-07 · Major (layout) · The header is wider than a 320 or 360 px phone: the bag button is cut off and the page scrolls sideways

**Steps:** open any page except checkout (home, shop, product, bag, account, gift cards, track, contact, help) at 360×640 or 320×640.

**Actual:**
- **English** at 320 and at 360: `scrollWidth` is 374. The header's right group spans x = 234 to 374, so the "Shopping bag" button sits at x = 330 to 374, partly off-screen. Every page scrolls sideways by 54 px at 320 and by 14 px at 360.
- **Arabic** at 320: the bag button sits at x = −20 to 24 (20 px off the left edge).

360 px is the most common Android width. WCAG 1.4.10 (Reflow) requires no sideways scrolling at 320 px. At 390, 768 and 1440 there is no overflow in either language.

**Suspected cause:** the header grid `.header__in` (`primzee-web/src/app/globals.css:916` and the later override at `:1120`). It holds the menu, the centred PRIMZEE wordmark with its tagline, and Try on + Search + Bag (44 px each), which together don't fit under about 374 px.

**Fix:** hide the tagline or "Try on" under about 380 px, or let the middle column shrink.

**App too?** No (web CSS).

### R4-W-08 · Minor · Use my location: when the lookup can't be reached, the note stays on "Finding your address…"

**Steps:** press "Use my location" with the lookup call failing (the network drops, or the API is unreachable).

**Actual:** the note stays "Finding your address…" (checked again after 10 s). The console shows `TypeError: Failed to fetch` (uncaught). The pin is still set and goes with the order. Seen at 00:06 and at 09:36 (shopper 633).

**Expected:** "We couldn't look up your address. Type it instead; your pin is saved for the driver."

**Suspected cause:** `Checkout.tsx:706-715`. `client.GET` throws on a network error, and the `if (!data)` branch only handles HTTP errors.

### R4-W-09 · Minor · Use my location in Lusail fills the city "Al-Daayen" / "الضعاين" and no street, so Lusail's same-day option refuses it

**Steps:** "Use my location" at a made-up Lusail point (2 real lookups: EN and AR).

**Actual:** city "Al-Daayen" (EN) and "الضعاين" (AR, the municipality), with an empty `address_line`. With `same_day_areas` set to Doha and Lusail, same-day is refused for this address.

**Suspected cause:** `primzee-api/shipping/geo.py:55` takes `city|town|village|state`. For Lusail, OSM returns the municipality, and there was no road at that point.

**Fix:** prefer `suburb` or `quarter` when it matches a delivery area name, or map the municipalities.

**App too?** Yes (same API).

### R4-W-10 · Minor · The wallet bonus can take a balance past the wallet's maximum

**Steps:** set `wallet_max_balance` to 300 and the bonus to 5% / 30 days. A shopper tops up 300 and waits one period (`pay_bonuses()`).

**Actual:** the balance is 315. Top-ups are blocked at the maximum (`wallet/services.py:280`), but `pay_bonuses()` (`:436`) never checks it.

**App too?** Not applicable (server). Related owner question: the bonus has no guardrails (R4-PM-15).

### R4-W-11 · Minor · Staff can set a return's collection day in the past

**Steps:** in Returns, approve a return with collect-on 2026-12-01 (today was 2026-12-09).

**Actual:** saved. The order API then gives the shopper that past day as `collect_on` (`orders/serializers.py:193-194`), so her order page would show a collection day that has already passed.

**Suspected cause:** `primzee-api/administration/returns.py:148` declares `collect_on = serializers.DateField(...)` with no lower bound. Check it against Doha's today.

### R4-W-12 · Minor (privacy) · The customer's full IBAN is shown to customer support

**Steps:** as the customer support role, open a return for a COD order with bank refund details.

**Actual:** the full name and the full IBAN are shown. They are also shown to the order and finance roles. Only finance pays the transfer.

**Suspected cause:** `administration/returns.py:80-82` (return detail) and `:65-70` (refund `bank`) serialize `refund_iban` for anyone with `returns.view`. Show the last 4 to everyone except `orders.refund`, as R3-W-07 did for card digits. The IBAN is erased after the transfer is confirmed (`:268-269`), which limits the exposure.

### R4-W-13 · Minor · R3-W-05 is only partly fixed: the bag shows a switched-off item as normal

**Steps:** an item is in the bag; staff switch that shade or power off.

**Actual:**
- The bag line looks normal: same price, no "no longer available". Only "+" is disabled (`primzee-web/src/components/commerce.tsx:514`).
- Checkout lets the shopper fill everything in. Place order then refuses with "Silver Gray is no longer available.", which names the shade but not the power.
- Selling is blocked, which was the Major part of R3-W-05.

**Fix:** mark the line "No longer available · Remove" in the bag, and name shade + power in the refusal.

**App too?** Check the app bag.

### R4-W-14 · Minor · Back from the card page lands on "Your bag is empty", with no way back to the unpaid order

**Steps:** Continue to payment → on the gateway page, press the browser's Back.

**Actual:** "Your bag is empty." The order (PRZ-26-BNH9AB, awaiting payment) is only reachable from Account › Orders. The PM's R4-PM-11 covers the order page after a failed payment; this is the step before it.

**Fix:** show "You have an unpaid order PRZ-…: Pay now" on the empty bag for a few minutes.

### R4-W-15 · Minor · A signed-in shopper who switches to Arabic mid-checkout loses the address they typed

**Steps:** signed in, at `/en/checkout`, type recipient "Layla QA", zone 66, street 830, building 12, then press "العربية".

**Actual:** on `/ar/checkout`, the recipient is back to the profile name ("Test Shopper") and the zone is empty (shoppers 671, 672). A guest keeps everything (phone, name, zone, city).

**Suspected cause:** `Checkout.tsx:171`. `draft.set(me === null ? values : null)` keeps the draft for guests only.

### R4-W-16 · Minor · The checkout code panel doesn't take the Contact mobile, so the shopper types it twice

Same as the PM's plain bug 2. `PhoneCode` takes `defaultPhone` only at mount (`useState(defaultPhone)` in `SignIn.tsx`). The panel mounts before the Contact mobile is typed, so its "Mobile number" stays empty. Fix it together with R4-W-01.

### R4-W-17 · Minor · Admin Search can't find a customer or order by a mobile typed with spaces, or in Arabic digits

**Steps:** in the admin search box (⌘K), type a shopper's number as written on a slip or said on a call.

**Actual:**

| Typed | Found |
|---|---|
| `55400642`, `+97455400642` | The order and the customer |
| `5540 0642`, `+974 5540 0642` | Nothing |
| `٥٥٤٠٠٦٤٢` | Nothing |

**Suspected cause:** `primzee-api/administration/search.py:46`, `:56` and `:84` use `customer_phone__contains=q` and `phone_number__contains=q` on the raw text. Strip spaces and dashes and map Arabic digits before matching phones.

Settings search works well: "wallet" and "bonus" find the right settings, and Enter on an order number opens it. "minimum" doesn't find "Smallest balance that can pay (QAR)"; that is polish.

### R4-W-18 · Minor · The refund IBAN field refuses an IBAN typed with dashes or in Arabic digits

`valid_iban` (`primzee-api/orders/views.py:310-316`) removes only spaces before its `[A-Z]{2}\d{2}…` check. `QA58-DOHB-…` and Arabic-digit IBANs get "invalid". Strip dashes and map Arabic digits first. (Foreign IBANs are accepted: see the owner questions.)

### R4-W-19 · Polish · Checkout says "Your gift card covers this order" when it is the wallet that covers it

**Area:** checkout. Also, the Card / Google Pay / Cash on delivery rows stay selectable when nothing is left to pay.

`Checkout.tsx:826` uses `covered ? c.coveredNote : …`, and `coveredNote` names the gift card. Use a neutral note, for example "Your wallet and gift card cover this order: nothing more to pay." Hide or dim the payment rows when `covered`.

### R4-W-20 · Polish · Wording

- A second staff member pressing Confirm packed on an order a colleague just packed sees "This order can't be moved from packed to packed." Say "Someone already packed this order. Refresh to see it."
- A wallet-only order's cancel offers "How I paid (3 to 10 days)". A wallet refund is instant.
- Arabic sign-in button: "تحقّق وتسجيل الدخول" (masculine). See R4-PM-17 for the wider voice issue.
- The website's search for `%`, `'` or only spaces returns every product, as if nothing were typed. Treat these as empty and say so, or show "nothing found".
- The coupon PUT response shows `times_used` 0 for a used code (API response only).
- Ledger memos are now translated per request, so Accounts › Journal mixes English and Arabic lines for the same kind of entry.

### R4-W-21 · Polish · Arabic dates: the order timeline is numeric while the points line uses month names

The Arabic order page shows "10‏/12‏/2026، 09:38" in the timeline and "…في 25 ديسمبر…" a few lines below. English is consistent ("10 Dec 2026, 09:38"), and emails use "5 December 2027". This is the last piece of R3-W-13.

### R4-W-22 · Polish (a11y) · Several tap targets are below 44 px

At 390 px, all of these are at or above the WCAG 2.2 AA minimum of 24 px:
- product-page shade swatches: 34×34;
- "Try on {shade}": 36 px tall;
- related-shade links: 22 px tall;
- footer filter links ("All shades", "Daily"…): 21 px tall;
- bag "Remove": 40 px;
- "Use my location": 40 px.

axe's `target-size` rule passed. The owner's rule is 44 px, so the swatches matter most: they are the main control on the product page.

## Regression: round-3 web/admin findings

| ID | Round-3 finding | Now | Evidence this round |
|---|---|---|---|
| R3-W-01 | Bag and checkout "empty" 15 minutes after the last full load | **Fixed** | Access token expired by hand: "+" and the quote got 401, refreshed and retried, then 200. |
| R3-W-02 | Order charged at a different total than the button | **Partly** | Card/COD: the 409 shows beside the button, and the button updates to the new total (149). **Wallet-covered orders still bypass it → R4-W-02.** |
| R3-W-03 | Several tabs after 15 minutes sign the shopper out | **Fixed** | 3 website tabs at once after expiry: refresh calls [200, 200, 200], still signed in. Admin: by code reading (Web Locks in `primzee-admin/src/api.ts`), not re-run hands-on. |
| R3-W-04 | Checkout errors shown off-screen | **Fixed** | At 390, the refusal is visible beside the button (y = 632). After an empty submit, focus moves to the first invalid field with `aria-invalid`. |
| R3-W-05 | Switched-off and archived items still sell from bags | **Partly** | Selling is blocked at Place order. The bag still shows the line as normal → R4-W-13. |
| R3-W-06 | Wallet amounts with 3 decimals | **Fixed** | Wallet 12.345 is used as 12.34 and the gateway got 116.66; Admin refuses 3 decimals. |
| R3-W-07 | Gift card codes sent in full to marketing staff | **Fixed** | The operations role sees the last 4 only. The marketing role was not re-run. |
| R3-W-08 | Raising a price to or above the "was" price fails with a 500 | **Fixed** | A field message is shown instead. |
| R3-W-09 | "Collect in store" promised with no pickup point | **Fixed** | `app-config` offers no pickup when no point is open (the product page reads it). |
| R3-W-10 | COD fee and limit | **Fixed** | "Cash on delivery fee QAR 10" line in the totals. The limit question remains (owner questions). |
| R3-W-11 | "Message us on WhatsApp" with no link | **Fixed** | With `support_whatsapp` set: wa.me links on the order page (EN/AR, carrying the order number), Contact, product page and Track. With it empty: "Need help? Contact us." Reset afterwards. |
| R3-W-12 | Logo link name doesn't match its words | **Fixed** | No `aria-label`; the name is the visible "PRIMZEE COLOUR CONTACT LENSES". axe is clean. |
| R3-W-13 | Mixed date styles | **Mostly fixed** | English is consistent, Arabic uses a 24-hour clock, and emails use "j F Y". One Arabic mix remains → R4-W-21. |
| R3-W-14 | Wording | **Fixed (2 of 3 re-checked)** | "1 refund is waiting to be paid"; same-day refusal gives the reason ("closed for today. Order before 11:00"). The "over QAR 200" product-page line was not re-checked. |
| R3-W-15 | Admin records hard to read | **Fixed** | "Cancelled · by the customer" (PRZ-26-UY4BF7); a spent gift card shows "Used up". |

**Summary:** of 15, **12 fixed**, **1 mostly fixed** (R3-W-13) and **2 partly fixed** (R3-W-02 and R3-W-05, continuing as R4-W-02 and R4-W-13). None are unchanged.

## Regression: round-3 PM P0/P1 items that touch web, admin or API

The PM re-checked all 23 in `round4-pm-review.md`. Below is only what I confirmed with my own evidence.

| Item | My check | Result |
|---|---|---|
| R3-PM-01 Messages promised, never sent | Gift codes shown in Admin as "…BGK4" with status; messages still email-only and console | Partly (agrees with PM → R4-PM-02). New: a broken wording stops messages for good (R4-W-05). |
| R3-PM-03 WhatsApp help | Links appear on order, contact, product and track pages once the number is set | Built; waits for the owner's number. |
| R3-PM-05 Delivery calendar and areas | Standard on 9 Dec promised Tue 15 Dec with Friday closed; express Thu 10 Dec; same-day areas in EN/AR | Works when set; blank settings switch it off (agrees with R4-PM-05). |
| R3-PM-06 COD refunds | Return with IBAN → refund 111.10 to cash → confirmed → IBAN erased | Closed. New: R4-W-11, R4-W-12, R4-W-18. |
| R3-PM-07 Funnel by channel | Not independently re-counted | Not verified by me (PM: closed). |
| R3-PM-09 Consent | "WhatsApp me new shades and offers" saves on and off through `/me` | Closed. |
| R3-PM-10 Arabic search | Plain-Arabic spellings ("اخضر" / "أخضر", "فضي") find products, in the shop and in admin search | Closed for search; voice is in R4-PM-17. |

R3-PM-02 (legal), -04 (staff orders) and -08 (app review) were not in my scope. They are owner-dependent or app-only.

## What held up

- **The wallet minimum:** exact at 19.99, 20.00 and 20.01, with matching notes in the bag, checkout and wallet tab, EN/AR, 390/1440.
- **Money mixes:** promo + points + gift card + wallet + COD fee add up to the fils, through delivery and a partial return (PRZ-26-EUM3DU).
- **Bonus maths:** 5% on what stays 30 days, paid once per period, no bonus on bonus, the books balance.
- **Idempotency and races:**
  - a double click on Continue to payment made 1 order;
  - 3 parallel wallet orders on one bag made 1 order and 1 debit;
  - two staff packing one order at once made 1 pack and moved stock once, and the second got a clear 409.
- **Erasure blocks when the shopper's own money is left** (refund or top-up). Only the website's message is wrong (R4-W-03).
- **The IBAN life cycle:** checksum validated, then erased after the transfer is confirmed.
- **Banner validation:**
  - an end date before the start date is refused;
  - `javascript:`, `//host` and `http://` links are refused;
  - an image-less welcome slide is skipped by design.
- **Role checks:** the role matrix on the new endpoints held, and admin search hides what a role can't open.
- **Admin search for settings and screens** (EN): fast, and Enter opens an order.
- **Accessibility:** axe found 0 violations on 96 page views (12 pages, 4 widths, EN/AR). On checkout, every one of 59 tab stops had a visible focus ring, in a sensible order, and the first invalid field is focused after an error.
- **Use my location** handles a refused permission, outside Qatar (Dubai), Salwa, and bad input (NaN, inf, out of range: 400) cleanly.

## Questions for the owner (not filed as bugs)

1. **A top-up paid back keeps its bonus.** 200 topped up earned 10 bonus; the 200 was paid back to the card, and the 10 stays. Should paying back a top-up take back the bonus it earned?
2. **Foreign IBANs** (any country with a valid checksum) are accepted for COD refunds. Should refunds be limited to QA IBANs?
3. **The COD limit checks the order total including the COD fee**, not what the courier collects after wallet and gift card. Intended?
4. **Deleting an account forfeits goodwill and promo credit** without saying so; the confirmation only talks about orders. Should it say "Your QAR … of credit will be lost"?
5. **A wallet-only order's cancel** offers "How I paid (3 to 10 days)". Should a wallet refund say "Back to your wallet now"?

## What was not covered, and why

- **Real WhatsApp, email, payment gateway and OpenStreetMap at volume:** not connected, or kept to the agreed budget (4 OSM lookups). Message sending was checked only up to the queue and the console email backend.
- **The Flutter app:** another tester's scope. "App too?" lines come from reading the app code, not from running it.
- **The admin at phone width, and the Arabic admin end to end:** not done this round. Round 3 covered long and Arabic text in Admin at 390.
- **Screen readers (VoiceOver/TalkBack), 200% zoom as its own pass, Lighthouse and Core Web Vitals:** not run. The 320 px reflow check covers most of what 200% zoom would show.
- **Slow 3G and offline mid-checkout:** not repeated this round (round 3 covered triple clicks on 3G).
- **The try-on:** out of scope; :5180 was not touched.
- **Card top-ups through the website:** off by default. The bonus was tested by calling the wallet services and the nightly task directly.
- **The analytics numbers (channel and steps):** not re-counted. The PM checked the screens.
- **Purchase orders, stock counts, transfers, month-end locks and bank reconciliation:** not in this round's change set.
- **Screenshots from the first part:** lost in the restart. The key findings (R4-W-01, -02, -04, -05, -06, -08) were re-captured after it. The rest are cited by order number and observed values.

## Data left behind on `primzee_qa`

- Test shoppers with phones `+9745540xxxx`, with their orders. The orders named above are kept on purpose as evidence.
- The PM's COD order PRZ-26-PKKT5M (open).
- Staff accounts `qa4-*` (order, finance, inventory, operations): switched off at the end.
- Two QAR 30 refund wallet lots (shoppers +97455400691 and +97455400692), created directly through `wallet.credit()` for the R4-W-03 test, with no journal entry. Because of them, Accounts › self-check shows "The books don't match the shop's records: Wallet balances books 10458.885, records 10518.885". The QAR 60 gap is mine, not a product bug. Reseeding `primzee_qa` clears it.
- Settings were restored to defaults after every change (`support_whatsapp`, PRIMZEE10 active, message wording "Ours"). The test banners were deleted.
- Dev sessions (`device_name='dev_shopper'`) were deleted at the end.
