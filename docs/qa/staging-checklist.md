# PRIMZEE staging day: checklist for staff

**What this is:** one working day on the staging site, doing your real jobs, before PRIMZEE opens to customers. Staging is a full copy of the shop and admin with test money, so nothing you do there reaches real customers or real money.

**Before you start**

- [ ] Open the shop on staging (address from the owner) on a phone and on a computer.
- [ ] Sign in to PRIMZEE Admin on staging with your own staff account.
- [ ] Use test cards only (the owner gives you the numbers). Never use a real card.
- [ ] Keep this page open and tick each line as you go.
- [ ] Owner: the Dashboard's **Ready to open?** card is gone (every launch setting filled, every page published). If it's still there, fill what it lists first.
- [ ] Owner: the switches in Admin › Settings match the launch list in `docs/owner-inputs.md` § 8.

**When something looks wrong:** take a screenshot. Write down what you did just before, what you expected, and what happened instead. Send it to the owner the same day. If you're unsure, report it anyway.

## 1. As a shopper (phone first, then computer)

Do these in English, then again in Arabic (switch with العربية at the top).

- [ ] **Browse:** open the home page, a colour (e.g. Brown), and a product. Pictures load, prices look right, nothing is cut off or slides sideways.
- [ ] **Try on:** tap Try on, allow the camera, switch shades, add one to the bag. The try-on opens and the shade lands in the bag.
- [ ] **Sign in:** sign in with a WhatsApp code, then with Google, then with Apple. Each works, and you land back where you were.
- [ ] **Guest order, card:** add a box in your power, check out as a guest, pay by test card. You see "Order confirmed" and receive the message.
- [ ] **Signed-in order, cash on delivery:** check out signed in, pay on delivery. The order page shows "Pay QAR … on delivery".
- [ ] **Promo code:** use PRIMZEE10. The discount shows once, and the lines add up to the subtotal.
- [ ] **Wallet and points:** an account with wallet credit uses it automatically at checkout. Points show their QAR value at the top of Account.
- [ ] **Track an order** as a guest with the order number and phone. A wrong phone is refused politely.
- [ ] **Cancel** an order before it's packed. It cancels, and any money or points come back.
- [ ] **Gift card:** buy one with a test card. The thank-you page confirms it.
- [ ] **Connect Google** in Account › Profile on an account made with a WhatsApp code. It connects, and Google then signs in to the same account.

## 2. In PRIMZEE Admin

- [ ] **Receive stock:** receive a delivery with batch number, expiry and cost, onto a shelf (e.g. A-03-2).
- [ ] **Put away:** on Warehouses › No shelf yet, tick several batches and put them on one shelf.
- [ ] **Pack:** open a paid order and pack it. "Pack in" names the warehouse; the shelf and batch are shown; the packing slip prints.
- [ ] **Ship and deliver:** ship with a waybill number, then mark delivered. The shopper's order page follows each step, with dates like "28 Nov 2026, 14:05".
- [ ] **Return and refund:** from a delivered order, ask for a return as the shopper. Approve, receive and refund it in Admin. The money goes back the way the shopper chose.
- [ ] **Points:** after the return window, the order's points appear on the customer's page and in their Account.
- [ ] **Settings reach the shop:** change a delivery price or switch a payment method off. Within a minute, the product page and bag say the same.
- [ ] **Reports › Analytics:** open each view (Performance, Profit, Customers, Marketing, Operations, Cash and stock). Today's test orders, visits and costs appear. Arabic reads correctly.
- [ ] **Roles:** sign in as each role (support, orders, stock, finance). Each sees only its own screens.

## 3. The real services (the owner checks these)

- [ ] **Payment gateway:** a small real card payment and its refund both go through and match the gateway's own report.
- [ ] **WhatsApp:** codes arrive on Qatar numbers within a minute, in English and Arabic.
- [ ] **Google and Apple:** sign-in works on the staging address. Apple needs HTTPS and the address in the Services ID.
- [ ] **Try-on:** it opens on the staging address from the live try-on. Its allowed sites list staging.
- [ ] **Courier:** an Aramex waybill opens its tracking.
- [ ] **Messages:** order, delivery and points-reminder messages arrive, and their links open the right page.

## 4. At the end of the day

- [ ] Every line above is ticked, or reported with a screenshot.
- [ ] Nothing reported is still open, or the owner has agreed it can wait until after opening.
- [ ] The owner removes the test orders, customers and staff accounts made today, or resets staging.
