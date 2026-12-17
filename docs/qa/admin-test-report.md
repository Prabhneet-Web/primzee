# PRIMZEE Admin: test report

**Date:** 2026-11-28
**Scope:** every screen of PRIMZEE Admin and the admin API behind it, after the visual redesign (PR #3).
**Fixes:** branch `fix/admin-qa`.

**Verdict:** ready, once the fixes on `fix/admin-qa` are merged.

The everyday flows held up under attack:
- packing, shipping and delivering;
- cancelling;
- returns and refunds;
- receiving and adjusting stock;
- role access;
- staff self-lockout.

The bugs were in the setup screens (delivery options, offers, reward levels) and in hand adjustments (points, wallet credit). A typo there could crash a request, or quietly break checkout. All the important ones are fixed, and each now has a test.

## How it was tested

Risk-based, using `risk-matrix.md` (R1–R26). Sessions were chartered as "explore X with Y to discover Z".

| # | Session | What it covered | Size |
|---|---|---|---|
| S1 | **Screen sweep** | Every screen and every tab on it. Six roles: owner, customer support, order, operations, inventory and finance managers. English and Arabic, desktop (1440px) and phone (390px). Each view was checked for crashes, console warnings, server errors, access, sideways scrolling, a page heading, axe (WCAG 2.1 AA) and untranslated Arabic. | 655 page views |
| S2 | **Dialogs** | Every Add, Edit and Upload dialog on 38 screens, opened and closed without saving. English desktop and Arabic phone. axe, console, fit on screen. | 46 buttons, 38 dialogs |
| S3 | **Business rules** | The admin API with edge values: zero, negative, too large, past dates, duplicates, wrong order of steps, repeats, acting on someone else's or your own request. | about 90 probes |
| S4 | **Order lifecycle** | Fresh paid orders: ship or deliver before packing, packing too few, too many or zero boxes, a batch of another item, every step twice, cancelling after delivery, a blank cancel reason. | 2 orders, 17 checks |
| S5 | **Database rules** | Every database rule a form can reach was compared with what the form checks first, so none surfaces as a crash. | 95 rules reviewed |

## Findings

Severity:
- **High** means money, stock or orders go wrong, or a common action crashes.
- **Medium** means a wrong value is accepted, or a rare action crashes.
- **Low** means wording, accessibility or tidiness.

| ID | Sev. | What happened | Status |
|---|---|---|---|
| QA-01 | High | Shipping with a waybill number already on another order crashed (500); staff saw "Something went wrong". | **Fixed.** Refused with "Waybill X is already on order Y. Check the number on the label." Bulk shipping uses the same code. |
| QA-02 | High | A delivery option accepted a negative price, a negative free-delivery threshold and negative delivery days. The database refuses an order with a negative delivery charge, so checkout would most likely fail. | **Fixed:** 0 or more, days 0–365. |
| QA-03 | Medium | A delivery option code with a space or "/" created an option that could never be opened, changed or deleted in the admin. | **Fixed:** small letters, numbers, `-` and `_`; duplicates are refused with a message. |
| QA-04 | Medium | A reward level with a negative "spend in 12 months" crashed (500). | **Fixed.** |
| QA-05 | Medium | A free-delivery offer with a negative value crashed (500). Offers also accepted a negative minimum order or maximum discount. | **Fixed.** |
| QA-06 | Medium | A code could be given a total-use limit of 0 or less. The list showed it as "Unlimited", but checkout refused it every time. | **Fixed:** at least 1, or empty for unlimited. |
| QA-07 | Medium | Staff could take away more points than a customer had, leaving a negative balance. | **Fixed:** "They have N points, so you can take away up to N." |
| QA-08 | Low | Wallet credit could be given with an expiry of today or earlier, so it expired at once. A second person could also approve large credit after its expiry had passed. | **Fixed** (both). |
| QA-09 | Low | Wallet credit and points could be added to an erased or switched-off customer account. | **Fixed:** "This customer's account is closed". Taking credit back still works. |
| QA-10 | Low | API messages for delivery options, time windows, reward levels and wallet amounts weren't translated, so Arabic admins saw them in English. | **Fixed**, with 15 new Arabic messages. |
| QA-11 | Low | Three admin texts were written straight into the page, out of reach of the Arabic check: the Promotions intro, "first order only", and "· product not live" (Try-on). | **Fixed.** |
| QA-12 | Low | **Regression from PR #3:** with the new 12.5px column titles, table boxes overflowed by 1px. axe then flagged them as scroll areas no keyboard could reach (Reports › Cash). | **Fixed:** tables scroll sideways only. |
| QA-13 | Low | Options › New colour logged a colour-picker warning: an empty colour was read as transparent. | **Fixed.** |
| QA-14 | Low | The packing-slip page had no page heading for screen readers. | **Fixed:** a hidden heading "Packing slips". |
| QA-15 | Low | Accounts › Journal line descriptions ("Wallet credit adjusted by staff"…) are English in Arabic too. | **Fixed (6 Dec):** the Journal, bank matching and month end show them in the admin's language; the accountant's CSV stays English. Test added. |
| QA-16 | Cosmetic | A malformed detail link (`/inventory/batches/abc`) makes one API call with "NaN" before showing "not found". | **Won't fix:** the right screen shows. |
| QA-17 | Content | Some shop content has no Arabic, so the Arabic admin and shop show English: products (Diamond Silver Mist, One Day Colour), colour-family and wear descriptions, three delivery options, reward benefits and the help pages' titles. | **For the owner:** fill the Arabic fields. |
| QA-18 | Test hygiene | The local database has about 45 staff accounts from test runs (`e2e-…@example.com`, no role) and many "E2E Shopper" orders. | **Partly (6 Dec):** every browser test now uses the test API it's pointed at (the test database locally), never port 8000. The owner's database still holds 43 test accounts and 291 test orders: removing them waits for the owner's OK (`docs/owner-inputs.md`). |

## What held up (no bugs found)

- **Access (R2):**
  - Each role sees exactly the screens its permissions allow, and no screen calls an API the role can't read.
  - You can't remove yourself, remove your own staff access, or reset your own password from Staff.
- **Orders (R8):**
  - Every illegal move is refused, each repeat step is refused, and a pick must match the ordered boxes from an allowed batch.
  - A paid order that is cancelled raises its refund.
- **Stock (R5):**
  - Receiving a batch too close to expiry is refused.
  - Adjustments can't go below zero or below boxes held for orders.
  - A purchase order can't list one item twice.
  - The SKU generator only takes powers from −20 to +20 in 0.25 or 0.50 steps.
  - Markdowns are limited to 1–90% and end within a year.
- **Accounts (R3):** amounts must be above zero; there are reasons for reopening a month and checks for one-sided journal lines.
- **Marketing:**
  - Codes are unique in any letter case.
  - Banner links must be a shop path or https.
  - An offer can't end before it starts.
- **Screens:**
  - No crashes, console warnings or server errors on any screen.
  - No sideways scrolling at 390px.
  - axe is clean everywhere except QA-12, in English and Arabic.
  - The new "Can't reach PRIMZEE" screen has its own browser test.

## Kept fixed

- **API:** `primzee-api/administration/tests/test_qa_findings.py`, 5 tests covering QA-01 to QA-09. Each failed before its fix and passes after.
- **Admin:** the browser suite (41 tests, axe included) runs on every pull request.

## Not covered

- **Real third parties:** the payment gateway, WhatsApp and email are fakes or log-only until they're connected.
- **Load and concurrency** beyond the existing race tests (last box, wallet spend).
- **Printing:** packing slips and run sheets were checked on screen only.
- **Some buttons in S2:** dialogs opened by buttons without an add, edit or upload icon (e.g. "Record payout") were reached only by the existing browser tests.

## Recommendations

1. Merge `fix/admin-qa` after PR #3.
2. Add a check to `npm run i18n:check` for text written straight into pages (QA-11). Today it only sees text wrapped in `t()`.
3. For every new admin form, compare its fields with the database rules (S5) before it ships. Each mismatch so far was either a crash or a wrong value accepted.
4. Re-run S1 after any change to the theme or the shell. It ran as a one-off script outside the repo; add it to `e2e/` if this becomes routine.
