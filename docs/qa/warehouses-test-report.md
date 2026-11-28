# PRIMZEE Admin: warehouses module and full admin re-test

**Date:** 2026-11-28
**Scope:**
- **Part 1:** the new warehouses and shelves module (branch `feat/warehouses`).
- **Part 2:** a re-test of every admin screen, role, language and size with the module in place.

**Fixes:** on `feat/warehouses`, with a test for each.

**Verdict:** ready to merge, once PRs #3 and #4 are merged.

The stock rules held under thousands of random operations once three money bugs were fixed. W01 and W17 existed before this work; W03 was introduced by it. The other findings were small: wording, headings, translations and two rare crashes.

## Risks tested

From `risk-matrix.md`. The new rows are R27–R30.

| # | Risk | Score |
|---|---|---|
| R27 | Stock per shelf adds up, and a batch's expiry, cost and recall are the same on every shelf and in every warehouse | 15, critical |
| R28 | Holds across warehouses: a hold moves when another warehouse packs, and an order is one parcel | 15, critical |
| R29 | Transfers: boxes on the way still count in the books, missing boxes are booked, and a recall can happen while boxes travel | 12, high |
| R30 | Warehouse screens: find, put away, labels, pack in, counts by aisle, in English and Arabic, on phones | 9, medium |

## How it was tested

| # | Session | What it did | Size |
|---|---|---|---|
| S1 | **Random walk (stock rules)** | Random mixes of 14 operations across 3 warehouses: receive, move, send, receive a transfer, cancel a transfer, order (cash and card), pack in a random warehouse (sometimes mixing two on purpose), cancel, recall and lift, count and apply, adjust, and expire unpaid holds. After every step it checked that each shelf row adds up to the warehouse's stock, that the stock history matches every row, that holds equal what open orders need, and that each batch has one expiry, one cost and one recall state. Every 40 steps it also checked the books against the shelves. | 30 sequences, about 4,800 steps |
| S2 | **API edge values** | Every new endpoint with empty, zero, negative, too-large, duplicate, unknown and switched-off inputs, steps in the wrong order, repeats, and Arabic messages. | 61 probes |
| S3 | **Roles** | Six roles against each new endpoint (view, add shelves, move, send). | 54 checks |
| S4 | **Races** | Two staff at the same moment: sending the same boxes, receiving one transfer twice, moving the same boxes, adding overlapping shelves, using the same warehouse code, and two deliveries of a new batch onto one shelf. | 7 races |
| S5 | **Speed** | Time, database queries and page size for the busiest new screens, on the full demo data (720 items). | 9 screens |
| S6 | **Screen sweep (whole admin)** | Every route and every tab. The owner in English and Arabic at 1440 and 390px; the five other roles in English. Each view was checked for access against the role's permissions, API errors, console errors, axe (WCAG 2.1 AA, serious and critical), sideways scrolling, one page heading, and English UI words on Arabic screens. It was run again after the fixes. | 703 views, 99 detail views, then 509 re-swept after the fixes with no issues |
| S7 | **Dialogs** | Every Add, Edit, Upload and Move dialog on every screen was opened, checked and closed without saving (English desktop, Arabic phone). | 69 dialogs |
| S8 | **Business flows** | The admin browser suite (orders from paid to delivered, returns and refunds, receiving, counts, purchase orders, marketing, content, people, security, warehouses), plus 8 warehouse flows checked by what staff see. | 43 tests + 8 flows |
| S9 | **Visual review** | Screenshots of every desktop screen, and of the new screens on phone and in Arabic, reviewed against the design rules. | 123 screens |

## Findings

**Severity:**
- **High:** money or stock goes wrong.
- **Medium:** wrong data, or a staff member is blocked or misled.
- **Low:** wording, accessibility, a rare crash or tidiness.

**"New"** means it was introduced on this branch; **"before"** means it already existed.

| ID | Sev. | | What happened | Status |
|---|---|---|---|---|
| QA-W01 | High | before | A delivery with a cost joined a batch whose earlier boxes had no cost. The earlier boxes took that cost on the shelf, but the books never valued them, so stock value and the books disagreed (QAR 50–62 in the walk). | **Fixed:** they are costed through "set a batch's cost" (booked as cost added later, closed months respected). Test added. |
| QA-W02 | Medium | new | A transfer of a recalled batch received with every box missing left a new shelf row not marked recalled. | **Fixed:** every row a transfer lands on takes the batch's recall. Test added. |
| QA-W03 | High | new | A new delivery's cost was averaged without the batch's boxes on the way between warehouses, so the books drifted (QAR 1.67 in one walk; QAR 6.25 in the test case). | **Fixed:** boxes on the way are part of the average. Test added. |
| QA-W04 | Low | new | A warehouse code clash showed only "Some details need fixing" with no field highlighted. A lowercase code was refused with a technical message. | **Fixed:** the message shows on the code field; codes are saved in capitals; the message is plain. Test added. |
| QA-W05 | Low | new | Two staff adding overlapping shelf blocks at the same moment crashed (500). | **Fixed:** shelves already there are skipped. The race probe passes. |
| QA-W06 | Low | new | Two staff saving the same new warehouse code at the same moment crashed (500). | **Fixed:** "Another warehouse already has this code." The race probe passes. |
| QA-W07 | Medium | new | The Orders list and packing slips asked for the warehouse list for every role, so support and finance got hidden 403s. That breaks the rule that no screen calls an API the role can't read. | **Fixed:** only staff who can see stock load warehouses. Re-swept. |
| QA-W08 | Medium | before | After a database restore, publishing the try-on saved under a renamed file and served an old catalogue. | **Fixed:** an old file of that version is replaced. Test added; the try-on browser test passes. |
| QA-W09 | Low | before | 9 detail pages (order, return, customer, product, promotion, purchase order, batch, count, page) showed "not found" or "failed" with no page heading for screen readers. | **Fixed:** they use the full-page state with a heading. Re-swept. |
| QA-W10 | Low | before | English typed straight into pages, unseen by the Arabic check: the return header ("Order … · asked …"), "1 of 1 boxes" when packing, the prescription labels "right"/"left", and the Website text help line. | **Fixed:** all go through `t()`, with Arabic. |
| QA-W11 | Low | before | In read-only fields, the prefix (QAR, /p/) was below 4.5:1 contrast (product editor, as inventory staff). | **Fixed.** |
| QA-W12 | Low | new | New messages said "1 boxes" ("Move 1 boxes", "Send 1 boxes", "1 boxes didn't arrive"). | **Fixed:** singular forms like the rest of the admin. The API count messages were reworded to read well for any number, in both languages. |
| QA-W13 | Low | new | When a warehouse was short, order managers saw "Move the rest here with a transfer", which leads to a page they can't open. | **Fixed:** they see "Ask the stock team to move the rest here with a transfer." |
| QA-W14 | Low | new | The Activity log said "switched shelf A-04-3 on or off", without saying which. | **Fixed:** "switched off shelf …" and "switched shelf … back on". |
| QA-W15 | Low | new | On the warehouse page, a shelf holding many batches showed its code in the middle of a tall row, out of view. | **Fixed:** the code sits at the top. |
| QA-W17 | High | before | Correcting a batch's box cost after a purchase-order delivery with shipping and customs counted the shipping share twice. The books ended up above stock value (QAR 3.50–9.33 in the walk). Re-entering the same cost also changed the books, and in a closed month it would have been refused. Found by the follow-up walk (below). | **Fixed:** the cost entered is the whole box cost; the receipt keeps its shipping share and takes the rest. A cost below the shipping share alone is refused with a message. Test added. |
| QA-W16 | Cosmetic | before | The colour picker logs a development-only notice when a new colour has no value yet. | **Won't fix:** production builds drop it; QA-13's fix for editing still holds. |

## What held up

- **Stock rules (R27, R28):**
  - After the two money fixes, 30 random sequences (about 4,800 steps) never broke a rule: rows add up, history matches, holds equal open orders, one cost, expiry and recall per batch, and the books agree.
  - Packing in another warehouse moved other orders' holds correctly every time, and a mixed-warehouse pack was always refused.
- **Edge values and order of steps:** every probe was refused with a plain message, or worked. That covers unknown records, switched-off shelves and warehouses, more than sent, over-receiving, receiving twice, cancelling after receiving, and shelf ranges (1,000 at most).
- **Roles:**
  - Finance and support can't see warehouses.
  - Operations and order staff can look but not change anything.
  - Inventory staff and owners can do everything.
  - The admin shows each screen only to the roles allowed it, for all 6 roles.
- **Races:** the same boxes sent, moved or received twice at the same moment give one success and one clear refusal. Two deliveries onto one shelf add up.
- **Speed:** the busiest page (Doha, 720 batches) loads in 130 ms with 7 queries; the stock list in 41–65 ms with 6 queries.
- **Whole admin:**
  - Clean screen sweep after the fixes: axe, console, network, sideways scrolling and headings.
  - No untranslated UI words in Arabic. What's left is shop content with no Arabic yet (QA-17).
  - All 43 browser tests pass.
  - The full API suite passes (303 tests), and the warehouse tests went from 9 to 16.

## Follow-up checks (asked for after the first report)

| Check | Result |
|---|---|
| **The shop** (production build, all 29 browser tests: catalogue, checkout, wallet, content, edge cases) | All pass. A live check with one item split across two warehouses (1 + 1): the shop shows 2, sells both in one order and refuses a third. |
| **Random walk, extended:** returns (request, approve, receive opened or unopened, refund), ship and deliver, purchase orders received into any warehouse and shelf with shipping costs, the nightly expiry write-off, markdowns and cost corrections, with the books checked every 20 steps | Found QA-W17. After the fix, 20 sequences (about 4,000 steps) pass. |
| **Admin in WebKit** (Safari's engine) against the production build | All 43 browser tests pass. One test throttles the CPU with a Chrome-only tool, so its steps were run by hand in WebKit: 5 of 5 pass. The new screens on an iPhone (WebKit, English and Arabic) show no errors and no sideways scrolling. |

## Not covered

- **Printing on paper:** shelf labels, transfer notes and slips were checked on screen and in print preview styles only.
- **Very large warehouses:** the warehouse page sends every batch at once (213 KB for 720). Fine for now; split it by aisle if a warehouse holds many thousands.
- **Real scanners:** scanning was simulated by typing a code and pressing Enter, as the scanner does.
- **Real devices:** Safari and iPhone were simulated with WebKit, not tested on hardware. Firefox wasn't tested.
- **Month-end with backdated stock movements:** the walk worked within one open month. The closed-month rule for cost corrections is covered by the test for QA-W17 and the earlier accounting tests.
- **Load:** many staff and shoppers at once.
- **People:** a native Arabic speaker's review, a screen-reader pass, and a real working day by staff on staging.

## Suggestions

1. **Phone layout of the shelf list:** on phones, list each shelf as a heading with its items underneath, instead of a two-column table (it works now, but reads narrow).
2. **Check for typed-in text:** add a check to `npm run i18n:check` for text written straight into pages. It found 4 more this time (QA-W10), after QA-11 last time.
3. **Keep the random walk handy:** re-run it (kept outside the repo) after any change to stock, holds, transfers or costing. It found both money bugs.

## Kept fixed

- **API:**
  - `administration/tests/test_warehouses.py`, 16 tests, including W01–W04, W17 and the switched-off shelf case.
  - `tryon/tests/test_tryon.py`, which covers W08.
- **Admin:**
  - `e2e/warehouses.spec.ts`, 2 browser tests (find, move, transfer, pack in).
  - `scripts/batches-check.ts`, which covers one warehouse per parcel.
