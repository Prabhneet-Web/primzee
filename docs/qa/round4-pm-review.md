# PRIMZEE round 4: product review before launch (website, shopper app, admin)

**Date:** 2026-12-10
**Reviewer:** senior PM view (Claude). This is not a bug hunt: two testers cover bugs hands-on.
**Scope:** seven journeys on the website and the app, from first visit to after the sale, and what staff must do in
Admin for each promise to come true. Branch `feat/shopper-app` at `d00a4aa`.
**How:**
- I walked tester A's test shop (http://localhost:3100, API :8001, database `primzee_qa`) with Playwright and Chrome,
  at 390 px and 1440 px, in English and Arabic. I went signed out and signed in.
- I placed **one cash-on-delivery order** on the test shop (`PRZ-26-PKKT5M`, 2 boxes of Velvet Cocoa −1.25). It is
  still open. I opened the Cancel question and dismissed it.
- I read the app's screens and words (`primzee-app/lib/presentation/**`, `assets/words/*`) and compared them with the
  website. The app's shared words match the website's exactly.
- I read the admin screens behind each promise, the API rules, the plans, the owner's decisions and the earlier QA
  reports.
- I changed no Admin setting. Tester A changed settings during my run: top-ups and a 5% wallet bonus were on at 23:59
  and off at 00:01. What I say about them comes from the code, not from their state at any moment.
- **Note for tester A:** my sign-ins used up the shop's limit of 10 WhatsApp code requests an hour from this machine at
  about 00:10 IST. Code requests from this machine may say "Too many attempts" until about 01:10 IST. See R4-PM-04.

**Screenshots and notes:** `/private/tmp/claude-501/s/546948625788/scratchpad/r4/pm/` (`shots/`, `text/`, and the
scripts that made them).

## Verdict

**Still not ready to launch from a product view.** Since round 3, a lot was built, and built well: the bank details
for cash refunds, the promised delivery date, sold-out powers that lead somewhere, "Pay on delivery instead",
WhatsApp help links, holidays and same-day areas, channel analytics, Arabic search, editable messages, the welcome
slides and light mode. The app and the website agree closely.

Three things stand in the way:
1. **A new shopper can't finish checkout on the website.** The WhatsApp step inside checkout reloads the page instead of
   sending the code (R4-PM-01). Every first order needs that step.
2. **Shoppers still get no messages** (R4-PM-02). The bigger surprise is that WhatsApp order messages aren't built at
   all. `docs/owner-inputs.md` says they come with WhatsApp Business. They don't: only the sign-in code is sent by
   WhatsApp. Several Admin screens tell staff the customer "has been emailed" or "is told".
3. **The legal basics are open** (R4-PM-03). The pages are still drafts, the company details are empty, and the privacy
   policy doesn't mention the new location pin or OpenStreetMap.

These sit on top of the four blockers in `release-readiness-2026-11-30.md`: the real gateway, WhatsApp codes, store
setup and a staging run. All four are still open.

**A soft launch is realistic once the 3 P0s and the 6 P1s are closed.** Most P1s are small engineering jobs. Several
need nothing more than the owner filling in Settings.

**Counts (new findings only):**

| Priority | Count |
|---|---|
| P0, launch blocker | 3 |
| P1, before launch | 6 |
| P2, soon after | 9 |
| P3, later | 3 |
| **Total** | **21** |

"Owner" in a finding means it needs the owner's decision, not just engineering work. R4-PM-02 and R4-PM-03 carry
round 3's two P0s forward with new evidence.

### Pre-mortem: launch week goes wrong. Why?

- An Instagram ad sends 300 people to a product page. Most are new, so checkout asks for a WhatsApp code. On the
  website, the button reloads the page (R4-PM-01). In the app, many shoppers share one mobile internet address, so after
  10 codes an hour they see "Too many attempts" (R4-PM-04).
- Those who do order get no confirmation (R4-PM-02). Cash-on-delivery buyers think it's a scam and refuse the courier.
- Same-day orders are taken on a Friday and for Al Khor, because the settings that stop this are still blank
  (R4-PM-05).
- A driver follows the pin to the shopper's office, not her home (R4-PM-06).
- A shopper's QAR 15 refund sits in a wallet that "can pay once it holds QAR 20" (R4-PM-07). She complains.

---

## Findings

### R4-PM-01 · P0 · Website: a new shopper can't confirm her mobile at checkout, so she can't order
- **Journey:** 3 (buying), first-time and guest shoppers.
- **What happens:**
  - "Confirm the mobile number by WhatsApp before every order" is on, so every shopper who isn't signed in sees the
    code panel at checkout.
  - She types her number and taps **Send code by WhatsApp**. The page reloads as
    `/en/checkout?phone=3399+0404`. No code is requested. Her payment choice goes back to Card.
  - She can try forever. The only way through is the small "Sign in" link at the top of checkout, and nothing points
    her there.
  - The code panel also asks for her mobile again. It doesn't take the number she typed in Contact a moment earlier.
- **Reproduced:** 4 times, on a phone (390) and a desktop (1440).
  - The same component on the Gift cards page works: it requests the code and shows the code box.
  - At checkout the code form sits inside the checkout form: `document.querySelectorAll("form form").length` is 1. Its
    own submit handler never runs, and the browser submits the inner form the old way.
- **Why it matters:**
  - This is the first order of every new website shopper, the most valuable moment in the funnel.
  - The browser tests miss it: `e2e/checkout.spec.ts` signs the shopper in first. Round 3's web charter also lists "a
    guest COD order through the WhatsApp code screen" as not done.
  - The app is not affected. It confirms the number on a separate screen.
  - The wallet's "confirm it's you" code for larger wallet payments uses the same nested form (`Checkout.tsx:792`), so it
    very likely fails the same way for signed-in shoppers. I didn't run it, to stay within the code limit (R4-PM-04).
- **Evidence:**
  - `primzee-web/src/components/checkout/Checkout.tsx:444` (the checkout `<form>`) and `:831` (`<PhoneCode>` inside it).
  - `primzee-web/src/components/SignIn.tsx:117-133` (PhoneCode's own `<form>`) and `:36` (`useState(defaultPhone)`
    keeps the first, empty value).
  - `shots/co-en-390-7-cod.png` (empty code field); `dbg2.cjs` output.
- **Recommendation (small):**
  - Inside checkout, render the code step without a nested `<form>`: button `type="button"` with the same handlers, or
    move the panel outside the checkout form.
  - Fill it from the Contact number as she types.
  - Add a guest browser test: bag → checkout → code → place a cash-on-delivery order.
  - Testers: please confirm on the next build.

### R4-PM-02 · P0 · Shoppers still get no messages; WhatsApp order messages aren't built; Admin tells staff the customer was told
- **Journeys:** 3, 4, 5; staff (7). Carries R3-PM-01 forward.
- **What changed since round 3:**
  - The order page and Track no longer promise messages.
  - Gift-card buyers always see and can share the code.
  - Staff can edit the words of every message.
- **What still happens (shopper):**
  - Every shopper message is an email, sent only when there is an email address. The email service is off (owner
    decision, provider coming "a little later"). Most shoppers sign in by WhatsApp, and email is optional at checkout,
    so even with an email service most shoppers get nothing.
  - Promises still on screen:
    - checkout: "Mobile number · For delivery updates", and "…so your order and its updates reach the right number";
    - the Delivery page: "You'll get updates as your order is packed, shipped and delivered";
    - the product page: "Reorder reminder · We'll remind you with your bag ready";
    - gift cards: "we can email it on the day you choose", "We've also emailed it to {email}", "Emailed to {email}";
    - questions: "email you if your account has an email";
    - reminders: "We email you on the day".
  - The newsletter in every footer still collects emails that can't be sent.
- **What still happens (staff):** Admin says the customer was told when nobody was:
  - "Return approved. The customer has been emailed." and "Return rejected. The customer has been emailed."
    (`Returns.tsx:247`, `:398`);
  - "The customer is emailed to send the unopened boxes back." (`Returns.tsx:244`);
  - "Pickup: leave empty. The customer is told the order is ready to collect." (`OrderDetail.tsx:708`);
  - "…the customer has been emailed the answer." (`Questions.tsx:85`).

  The Messages to customers screen doesn't say that messages go by email only, so staff edit words nobody receives.
  There's still no one-tap WhatsApp button on the order page: the stop-gap round 3 suggested.
- **New: WhatsApp won't fix it by itself.**
  - `owner-inputs.md` #3 says WhatsApp Business unlocks "order messages, the WhatsApp inbox in Admin, refill reminders
    and review requests".
  - In the code, WhatsApp sends only the sign-in code (`identity/services.py:87-116`).
  - `engagement/services.message()` is email-only (`:73-89`, "ponytail: WhatsApp messages need approved templates").
  - There is no WhatsApp inbox and no review request.
  - So the owner may connect WhatsApp and still see no order messages.
- **Why it matters:** cash-on-delivery trust, refusals at the door, calls to staff, and gift and reminder features that
  silently do nothing. It's also a planning risk: the owner's own list says something will work that isn't built.
- **Recommendation:**
  1. **Owner:** choose the launch channel: WhatsApp utility templates (order placed, on its way, ready to collect,
     delivered, return approved/collection day, refund sent, gift card), email, or both.
  2. **Engineering (medium):** a WhatsApp sender for `message()` using the owner's approved templates, falling back to
     email. Correct `owner-inputs.md` #3 today, so it says what WhatsApp unlocks now and what still needs building.
  3. **Until a channel works (small):**
     - a "Message on WhatsApp" button on the admin order and return pages, with the step's words and order number
       filled in (the pattern Refills and Batches already use);
     - every Admin confirmation says what really happened ("Return approved. Tell the customer: WhatsApp them");
     - remove the promises listed above, or make them conditional on a working channel;
     - hide "Reorder reminder" and the gift card "Email it on" date, and hide the newsletter.

### R4-PM-03 · P0 · Owner · Legal basics are still open, and the privacy policy lags behind the data now collected
- **Journeys:** 1, 3, 6. Carries R3-PM-02 forward.
- **What happens:**
  - The Help, Delivery, Returns, Terms, Privacy and Lens care pages all show "Draft pending legal review"
    (`show_draft_notice: true`).
  - Company name, CR, address, phone and licence are all empty in `app-config`, so the footer shows none of them.
  - The privacy policy still lists only name, contact, address and orders. New since round 3, it doesn't mention:
    - the **precise location** pin from Use my location, kept on the order and shown to drivers;
    - that the spot is looked up on **OpenStreetMap's servers** (a third party outside Qatar);
    - the **WhatsApp opt-in**, and WhatsApp/Meta as the channel for codes;
    - saved **prescriptions** (health data), how long data is kept, and who the data controller is.
  - Signing in by WhatsApp silently creates an account. There's no "By continuing you agree to the Terms and Privacy
    policy" line, on the website or in the app.
  - The app's store privacy answers (`LAUNCH.md` §5) declare precise location. The website's policy doesn't, so the
    two disagree.
- **Why it matters:** MoCI licence conditions (`ia.md` A1 #4), PDPPL (notice at collection, health data, cross-border
  transfer), App Store review, and the MOPH question still open since 20 Nov.
- **Recommendation:**
  - **Owner, with a lawyer:** the MOPH answer, the licence and company details (Settings › Contact and legal), and the
    final Terms, Privacy and Returns. Then turn the draft notices off.
  - **Engineering (small):**
    - a one-line notice under every "Send code by WhatsApp" that links to the Terms and Privacy policy;
    - a draft privacy section on location and OpenStreetMap, for the lawyer to finish.

### R4-PM-04 · P1 · WhatsApp code requests are limited to 10 an hour per internet address; shared mobile addresses will block real shoppers
- **Journeys:** 1, 3, 6.
- **What happens:**
  - Code requests are limited per internet address: `otp_request: 10/hour`, and the view has no sign-in, so it counts by
    address.
  - In Qatar, many mobile users share one public address through their carrier, and so does an office or mall Wi-Fi.
  - During this review, about 8 sign-ins from one machine led to "Too many attempts. Please wait a few minutes and try
    again." for any number.
- **Why it matters:**
  - Every first order and every sign-in needs a code.
  - At a campaign peak, the 11th shopper on a carrier's address that hour can't order, and the message blames her.
  - The code already protects each number with its own limit (`OTP_MAX_PER_HOUR`), so a low limit per address adds
    little.
  - The API already knows about shared carrier addresses: the token refresh has "its own budget" for exactly this
    reason (`identity/views.py:187`).
- **Evidence:**
  - `primzee-api/config/settings.py:129`.
  - `identity/views.py:107-112`.
  - `identity/services.py:70-73`.
- **Recommendation (small):**
  - Raise the limit per address a lot (e.g. 120/hour) and keep the limit per number.
  - Count throttled code requests in Analytics, beside the existing `otp_sent`/`otp_verified`.
  - At hosting, set `NUM_PROXIES` to the real number of proxies. Today DRF trusts the whole `X-Forwarded-For`, which a
    client can fake to dodge any limit (for the security tester).

### R4-PM-05 · P1 · Owner · Round-3 safeguards are switched off by blank settings, and nothing in Admin says so
- **Journeys:** 1, 3, 4; staff.
- **What happens on the test shop (default settings):**

  | Setting | State | Effect |
  |---|---|---|
  | Support WhatsApp | empty | The order page help falls back to "Need help? Contact us." |
  | Company name, CR, address, phone, licence | empty | The footer shows only "© 2026 PRIMZEE" |
  | Same-day areas | none | Same-day is accepted for any city: "no areas set means anywhere" (`shipping/delivery.py:72-74`) |
  | Holidays and closed days | none | My Wednesday-night order was promised for Mon 14 Dec, counting Friday and Saturday as working days |
  | Draft notices | on | Every help and legal page says "Draft" |

- **Why it matters:** round 3 fixed these promises in code. If the owner opens the shop before filling them, the shop
  behaves as if the fixes were never made. Same-day on National Day (18 Dec) or in Dukhan is the most likely first
  public failure.
- **Recommendation:**
  - **Small:** a "Ready to open" card on the owner's Dashboard. It lists each blank launch setting with a link: support
    WhatsApp, company details, licence, holidays, closed days, same-day areas, legal pages still drafts, and the review
    phone number. Also count it in `staging-checklist.md`.
  - **Owner:** fill `owner-inputs.md` #36 and #37.

### R4-PM-06 · P1 · "Use my location" keeps the pin when the shopper changes the address, so the driver can go to the wrong place
- **Journeys:** 3; staff (drivers).
- **What happens:**
  - A shopper at her office taps "Use my location". The pin is the office, and the city and street fill in.
  - She then picks her saved "Home" address, or retypes the street. The address changes, but the office pin stays and
    goes with the order.
  - The Deliveries board gives the driver a Google Maps link to the pin.
  - The admin order page doesn't show the pin, so staff can't spot the mismatch.
  - There's no "Remove pin", and nothing says the pin is where she is now, not where she wants it.
- **Why it matters:** same-day delivery by PRIMZEE's own drivers is the headline promise. A wrong pin means a failed
  delivery, a second trip and an angry call. Ordering at work for home is common.
- **Evidence:**
  - Website: `Checkout.tsx:129` (pin state), `:676-679` (a saved address doesn't clear it), `:292` (sent with the order).
  - App: `checkout_controller.dart:108-121` (`useAddress` keeps `pin`), `:313`.
  - Drivers: `administration/deliveries.py:94-103`.
- **Recommendation (small):**
  - Clear the pin when she picks a saved address or edits the city or street after pinning.
  - Show "Pinned to where you are now · Remove", with the street the pin points to.
  - Show "Map pin · open" on the admin order page.

### R4-PM-07 · P1 · Owner · The wallet minimum can lock shoppers out of their own money
- **Journeys:** 4, 5.
- **What happens:**
  - "Smallest balance that can pay" looks at the whole balance, including refunds and top-ups: the shopper's own money
    (`shopping/pricing.py:290`).
  - Example with a minimum of QAR 20:
    - a QAR 15 refund she chose to receive in "My PRIMZEE wallet (instant)" can't be spent;
    - neither can the QAR 11 left on a gift card after an order.
  - Nothing at the refund choice says so. The wallet page explains the minimum only after the money is there.
  - To delete her account she is told to "Spend them, or ask us to pay them back, first" (`identity/account.py:193-201`).
    She can't spend it, and there's no button to ask.
  - Promo credit below the minimum (e.g. a QAR 10 welcome credit) can never be used on its own. Advertising it could
    mislead.
- **Why it matters:** holding back a refund the shopper can't use invites a complaint to MoCI. "Instant" becomes
  "never".
- **Recommendation:**
  - **Owner (don't change the rule itself):** should the minimum count only credit PRIMZEE gave (promo, goodwill,
    bonus), not refunds, top-ups and gift cards?
  - **Small, whatever the answer:**
    - under "My PRIMZEE wallet (instant)", say "It can pay once your wallet holds QAR 20" when the refund is smaller;
    - on the wallet page, add "Ask us to pay it back" for refund and top-up money, which raises a staff task;
    - don't allow a "Wallet credit" promotion smaller than the minimum.

### R4-PM-08 · P1 · Owner · Money PRIMZEE holds for shoppers has no written terms
- **Journey:** 5.
- **What happens:** the Terms cover orders, medical devices and complaints. Nothing written covers:
  - **Wallet:**
    - promo credit expiry;
    - refunds and top-ups never expiring, and paid back on request;
    - the minimum balance;
    - the spend order;
    - the wallet bonus and when it's taken back.
  - **Gift cards:** the 12-month expiry and "not refundable for cash" appear only on the gift card page, after
    sign-in.
  - **Points:** worth QAR 0.02 each, added after the return window, expiring after 12 months without an order.
- **Why it matters:** top-ups make PRIMZEE hold customers' money. The owner is handling QCB (decision respected). The
  consumer still needs the rules in writing before paying in, and staff need something to point to when a customer
  disputes an expiry.
- **Recommendation:**
  - **Owner and lawyer:** add a "Wallet, gift cards and points" section to the Terms.
  - **Small:** link it from the Wallet and Rewards tabs, Add money and the gift card form. Fill its numbers from
    Settings, like `{return_days}`.

### R4-PM-09 · P1 · "Delete my account" says orders keep none of her details, but they keep her name, mobile, address and map pin
- **Journey:** 6.
- **What happens:**
  - The confirmation says: "Orders are kept for accounting, without your details."
  - Erasure clears the account, addresses, prescriptions and sessions. On past orders it clears only the email
    (`identity/account.py:212`).
  - The order's mobile, the delivery name, mobile and address, and now the exact map pin all stay
    (`orders/models.py:125-141`).
- **Why it matters:** a false statement in a PDPPL erasure flow is a regulator's easy win. The pin is a precise home
  location.
- **Recommendation:**
  - **Owner and lawyer:** what must an order keep for accounting?
  - **Small:** clear the pin and the recipient's mobile on erase, and mask the rest if the lawyer agrees. Reword the
    confirmation to say exactly what stays. The privacy policy states it too (R4-PM-03).

### R4-PM-10 · P2 · Owner · Returns: reasons that need an opened box, and three different stories about collection
- **Journeys:** 4; staff.
- **What happens:**
  - The return form offers "The colour isn't what I expected" and "They aren't comfortable". She can only know either
    after opening a lens. The form then makes her tick "The boxes are unopened and sealed". She either can't continue
    or ticks something untrue, and staff reject the return on arrival.
  - "A box arrived damaged" and "I received the wrong item" go through the same unopened-only form. The policy says
    "contact us within 48 hours with a photo". There's no photo step, no WhatsApp number is set, and there's no
    replacement order (R3-PM-04).
  - Who moves the boxes?
    - The Returns page says "We'll arrange collection".
    - The return-approved message says "We'll contact you to collect".
    - The admin approve dialog says "The customer is emailed to send the unopened boxes back".
- **Recommendation (small):**
  - **Colour and comfort:** before she sends, show "Opened lenses can't be returned for hygiene."
  - **Damaged and wrong item:** send her to WhatsApp or Contact with a photo and the order number, and skip the
    unopened tick.
  - **Owner:** collection or drop-off? Then use the same words in all three places.

### R4-PM-11 · P2 · "Order confirmed. Thank you." sits above a refused or unpaid card payment
- **Journey:** 3.
- **What happens:** on the thank-you view, the eyebrow "Order confirmed" and the title "Thank you." show whatever the
  status. A refused card reads "ORDER CONFIRMED · Thank you. · The payment didn't go through." The app does the same.
- **Evidence:** `OrderView.tsx:236-238`; `order_screen.dart:58-60`.
- **Recommendation (small):** for `payment_failed`, "Payment not completed"; for `pending_payment`, "Waiting for your
  payment". Keep "Order confirmed" for paid and cash-on-delivery orders.

### R4-PM-12 · P2 · "Worn on dark brown eyes" is one caption for every worn photo, true or not
- **Journeys:** 1, 2.
- **What happens:**
  - Round 3's fix added the caption as one Site text, shown on every product's worn photo.
  - On Skyline Blue it sits on a vivid blue eye (`shots/pdp-puralenses-skyline-blue.png`). If any photo isn't really
    on a dark brown eye, or is retouched, the caption is a false claim about the result.
  - This is exactly the claim behind the top reason for returns.
- **Recommendation (small):**
  - Add a per-photo tick in the product media, "Shot on dark brown eyes", and show the caption only when it's ticked.
  - **Owner:** real photos on dark eyes.

### R4-PM-13 · P2 · Owner · App welcome slides: demo content is ready to become the launch first impression
- **Journey:** 1 (first open).
- **What happens:**
  - The three slides on the test shop (and, per the owner's demo, in the owner's database) are demo faces with
    **hazel, green and grey eyes**.
  - The third headline is "Pay on delivery, anywhere in Qatar". In fact cash on delivery stops above QAR 1,000 and can
    be refused to numbers that refused before.
  - Slides are only a picture and a headline: nothing says genuine lenses, medical device or help on WhatsApp.
  - The Arabic headline is optional. An Arabic-first shopper may see English on her very first screen.
  - Staff can't preview a slide on a phone shape.
  - Slides show once per install, so a bad first set can't be undone for the people who saw it.
- **Recommendation:**
  - **Owner content:** dark-eyed pictures, and one trust slide ("Genuine PuraLenses · Pay on delivery up to QAR 1,000 ·
    Help on WhatsApp").
  - **Small:** require the Arabic headline for app welcome slides, and add a phone-shaped preview in Banners.

### R4-PM-14 · P2 · The app waits for the network before it opens
- **Journey:** 1 (every cold start).
- **What happens:**
  - Before the first screen, the app waits for `app-config` and, on first open, for the welcome slides. Each request
    may take up to 30 seconds.
  - On a weak signal, a captive Wi-Fi or a slow API, the wordmark launch screen sits there with no sign of life. A
    first-time user deletes the app.
- **Evidence:** `primzee-app/lib/services/config_service.dart:34`; `api_service.dart:63`; `main.dart:63-72`.
- **Recommendation (small):**
  - Open on the cached config (there's always one after the first open, and a bundled default before it), and refresh
    in the background. The Update-screen check can run when the refresh lands.
  - Give the first-open slide request a short limit (about 3 seconds).

### R4-PM-15 · P2 · Owner · The wallet bonus has no guardrails
- **Journey:** 5; owner and finance.
- **What happens:**
  - The setting accepts up to 20% per period, with a period as short as 1 day (`administration/store_settings.py:442-459`).
    That's 20% a day.
  - No yearly figure is shown, there's no ceiling on what the bonus can cost, and one person can switch it on.
  - On the test shop, a tester's 5% every 30 days showed shoppers "earns 5%… and again for every 30 days it stays".
    That's about 60% a year on top-ups, on top of the card fee PRIMZEE pays on each top-up.
- **Recommendation (small; the decision to have a bonus stands):**
  - Show the yearly equivalent beside the fields, and set sensible limits (e.g. a period of at least 30 days).
  - Require the second-person approval already used for large credits when the bonus is switched on or raised.
  - The lawyer reads the exact shopper sentence, not only the idea (`owner-inputs.md` #22).

### R4-PM-16 · P2 · Analytics counts "late" differently from what the shopper was promised
- **Journey:** 4; owner.
- **What happens:**
  - The shopper and the Dashboard use the stored "Arrives by" date: working days, holidays and days off skipped.
  - Analytics (on time vs promise, and "late now") recounts it as calendar days from the order
    (`accounting/insights.py:360-366`).
  - Once Friday is a day off, an express order placed on Thursday is promised for Sunday, but Analytics calls it late
    after Friday.
- **Why it matters:** the owner will chase "late" orders that aren't late, and judge couriers on the wrong numbers.
- **Recommendation (small):** use `Order.promised_by` in Analytics.

### R4-PM-17 · P2 · Arabic: one sentence says the opposite, and masculine words remain
- **Journeys:** 3, 4.
- **What happens:**
  - **Refund choice:** "عند استرداد المبلغ، أرسليه إلى" tells the shopper to *send* the money. The English "If money is
    refunded, send it to" is also unclear about who sends it.
  - **Announcement strip** (staff content): still "استخدم الرمز" (masculine).
  - **Skip link** for screen readers: "انتقل إلى المحتوى".
  - **Thank-you title:** "شكراً لك." (unmarked).
  - **Box size:** "2 عدسات في العلبة" (should be "عدستان").
- **Recommendation (small):**
  - English: "Where should we send any refund?". Arabic: "أين نُعيد المبلغ في حال الاسترداد؟".
  - Fix the strip in Admin, and the skip link and box size in the dictionary.
  - **Owner:** the native read-through (`owner-inputs.md` #16).

### R4-PM-18 · P2 · Owner · The cash-on-delivery fee isn't named where the shopper chooses it
- **Journey:** 3.
- **What happens:**
  - The option reads "Cash on delivery · Pay in cash or by card to the courier when your order arrives".
  - Once the owner sets a fee, it appears only as a line in the totals after she chooses. The Help answer "Can I pay on
    delivery?" doesn't mention it either.
  - "Or by card to the courier" is still unconfirmed (`owner-inputs.md` #28).
- **Recommendation (small):**
  - Show "Cash on delivery · +QAR 10" on the option, and use `{cod_fee}` in the Help answer.
  - **Owner:** confirm card at the door, or drop the words.

### R4-PM-19 · P3 · The admin order page puts the recipient's name beside the buyer's mobile
- **Journey:** staff.
- **What happens:**
  - With "Their mobile" filled in (a sister receives it), the Customer card shows the sister's name with the buyer's
    mobile (`OrderDetail.tsx:322-328`).
  - The Delivery card shows neither the delivery mobile nor the pin.
  - The Deliveries board is right, so only the order page misleads.
- **Recommendation (small):** "Buyer" and "Receiver" rows, each with name and mobile, plus the pin.

### R4-PM-20 · P3 · The website's Cancel question uses the browser's own OK/Cancel box
- **Journey:** 4.
- **What happens:**
  - "Cancel this order? Anything you've already paid comes back to you." appears with the browser's buttons, **Cancel**
    and **OK**. "Cancel" means keep the order.
  - An Arabic shopper with an English browser gets English buttons.
- **Evidence:** `OrderView.tsx:175`.
- **Recommendation (small):** an in-page dialog with "Yes, cancel the order" and "Keep my order", as Admin has.

### R4-PM-21 · P3 · The documents disagree on whether card top-ups are on at launch
- **Journey:** 5; planning.
- **What happens:**
  - `primzee-app/LAUNCH.md` ("Later (agreed)") says card top-ups "stay off until legal (QCB) sign-off".
  - `owner-inputs.md` #22 says "Top-ups work now".
  - This review's brief said off.
  - The owner's decision (handle QCB, keep top-ups working) isn't in question. The launch state of the switch just
    needs to be written in one place.
- **Recommendation (small):** one "launch settings" list (top-ups, bonus, minimum, step-up amount, cash-on-delivery fee
  and limit, WhatsApp check) in `owner-inputs.md`. Point `LAUNCH.md` at it.

---

## Plain bugs noticed in passing (for the testers)

1. **The checkout code step reloads the page** for anyone not signed in (R4-PM-01). Website only.
2. **The code panel at checkout doesn't take the Contact number**, so she types it twice (R4-PM-01).
3. **The pin isn't cleared when the address changes**, on the website and in the app (R4-PM-06).
4. **"Order confirmed" shows on a failed payment**, on the website and in the app (R4-PM-11).
5. **The OTP limit per address** blocked this machine after about 8 sign-ins (R4-PM-04).

---

## Round 3 PM findings: re-check

"Closed" means the code does what round 3 asked; owner questions may remain.

| Finding | Was | Now | Evidence |
|---|---|---|---|
| R3-PM-01 Messages promised, never sent | P0 | **Partly** → R4-PM-02 | The order page and Track no longer promise messages, and gift codes are shown and shareable. Still email-only and console; WhatsApp order messages not built; promises left in checkout, Delivery, product page, gift cards, Q&A and reminders; Admin says "has been emailed". |
| R3-PM-02 Legal basics | P0 | **Open** → R4-PM-03 | Company fields built (Settings › Contact and legal) but empty; `show_draft_notice: true` on all six pages; privacy text unchanged and now missing the location pin. |
| R3-PM-03 WhatsApp help | P1 | **Partly** | Links built on the product page, checkout, order, Track and menu (web and app). No number set, so the order page says "Need help? Contact us." **Owner** #25. |
| R3-PM-04 Staff orders and replacements | P1 | **Open (owner)** | No create-order or replacement path in Admin. The Returns page is still "Returns and exchanges … we'll put it right". |
| R3-PM-05 Delivery calendar and areas | P1 | **Partly** → R4-PM-05 | Holidays, closed days, same-day areas and "Due today or late" built. All blank on the test shop, so same-day is accepted for any city. |
| R3-PM-06 Cash-order refunds | P1 | **Closed** | Name and IBAN asked for a bank refund (`OrderView.tsx:575-597`, `return_sheet.dart:114-125`); "Bank transfer (3 to 10 days)"; Refunds shows them. Wallet minimum caveat → R4-PM-07. |
| R3-PM-07 Funnel by channel | P1 | **Closed** | Channel on every daily count; WhatsApp code, card page, empty-search and sold-out-power counts. **Owner:** ad pixels; the cookie banner still asks for marketing consent nothing uses. |
| R3-PM-08 App review, wallet rows, privacy manifest | P1 | **Partly** | Wallet rows per device (Google Pay shown, Apple Pay hidden in Chrome at phone size); manifest declares health, user content and location. Review sign-in still **Owner** #12. |
| R3-PM-09 Consent | P1 | **Closed** | Unticked "WhatsApp me new shades and offers" in Profile; Refills shows it; one consent line where prescriptions are saved. **Owner** #23 (service or marketing). |
| R3-PM-10 Arabic search and voice | P1 | **Partly** → R4-PM-17 | Search re-probed: "اخضر" 2, "أخضر" 2, "عدسات بنية" 3. Voice: the strip, skip link and refund sentence remain. |
| R3-PM-11 Returns collection | P2 | **Partly** → R4-PM-10 | "Returns to collect" and a collection day the shopper sees on the order. She isn't told (R4-PM-02); three stories about who moves the boxes. |
| R3-PM-12 Light eyes first | P2 | **Partly** → R4-PM-12, -13 | "On dark brown eyes" effect lines added. The caption is a blanket claim; the home hero is still light-eyed (`shots/phone-en_.png`); the new welcome slides are light-eyed. |
| R3-PM-13 Trust above the fold | P2 | **Partly** | Slim cookie bar on phones (about 17% of a 390×844 screen). The promise strip is **Owner** #33; 0 reviews at launch. |
| R3-PM-14 Splash on product links | P2 | **Open (owner)** | `Motion.tsx:135-147` unchanged. **Owner** #31. |
| R3-PM-15 Misleading promise copy | P2 | **Partly** | Same-day price, daily box days, the per-eye note and "Reorder reminder" fixed. Placeholders exist, but the seeded Help, Delivery and Returns pages still hard-code "3 to 5 working days, complimentary" and "within the return window". "Or by card to the courier" is **Owner** #28 (R4-PM-18). |
| R3-PM-16 Sold-out power dead end | P2 | **Closed** | "−5.75 · Out of stock" can be chosen, links to shades in stock, and is counted. |
| R3-PM-17 Failed card, no cash option | P2 | **Closed** | "Pay on delivery instead" (`OrderView.tsx:482-492`; app `order_screen.dart:155`). |
| R3-PM-18 No "arrives by" | P2 | **Closed** | "Arrives by Mon 14 Dec" on my test order, web and Arabic. Analytics disagrees → R4-PM-16. |
| R3-PM-19 App gaps | P2 | **Partly** | Banner links open every page the app has; strip and help line present. Still no 360°, no printed receipt, no shade change in the bag. |
| R3-PM-20 Message wording in Admin | P2 | **Closed** | Website › Messages to customers, EN/AR, with placeholders checked. It doesn't say messages go by email only (R4-PM-02). |
| R3-PM-21 WhatsApp single point of failure | P2 | **Closed** | Alert when fewer than half of today's codes are confirmed. A new related risk is the limit per address → R4-PM-04. |
| R3-PM-22 Ordering for someone else | P3 | **Closed** | "Their mobile" goes to the courier (Deliveries board). The admin order page misleads → R4-PM-19. |
| R3-PM-23 Tidy-ups | P3 | **Partly** | Dashboard label and the cash-on-delivery reason fixed. The newsletter still collects emails it can't send; base curve and diameter are **Owner** #14. |

**Summary:** of 23, **9 closed**, **11 partly**, **3 open** (R3-PM-02, -04 and -14, all waiting on the owner).
R3-PM-01, the other round-3 P0, is only partly fixed: its core problem continues as R4-PM-02.

---

## Parity: what's new since round 3 (app vs website)

| Feature | Website | App | Status |
|---|---|---|---|
| WhatsApp code at checkout | Inside checkout (broken: R4-PM-01) | Own screen | **Differs: app works, web doesn't** |
| Use my location (OpenStreetMap) | Yes | Yes | Same (both keep a stale pin: R4-PM-06) |
| Their mobile (someone else receives it) | Yes | Yes | Same |
| Cash-on-delivery fee line | Totals only | Totals only | Same (R4-PM-18) |
| Wallet minimum notes (bag, checkout, wallet) | Yes | Yes | Same |
| Wallet bonus line and Add money | When on | When on | Same |
| Arrives by, collection day | Yes | Yes | Same |
| Bank details for cash refunds | Yes | Yes | Same |
| Pay on delivery instead | Yes | Yes | Same |
| WhatsApp help line on the order | Link, or Contact when no number | Same | Same |
| WhatsApp offers opt-in (Profile) | Yes | Yes | Same |
| Effect on dark eyes, worn caption | Yes | Yes | Same |
| Refund shown as "to your gift card" | Yes | Says "to how you paid" | Differs (small) |
| Welcome slides (first open) | — | Yes | App only, by design |
| Light / dark appearance | Light only | Follows phone, or chosen | App only, by design |
| Words (`en.json`, `ar.json`) | — | Byte-identical to the website's | Same |

---

## Questions the owner must answer

1. **Messages at launch:** WhatsApp utility templates, email, or both? Until one works, do we hide Reorder reminder, the
   gift card "Email it on" date and the newsletter, and add staff one-tap WhatsApp buttons? (R4-PM-02)
2. **Legal:** the MOPH answer, the licence and company details, the final Terms, Privacy and Returns, including the
   location pin and OpenStreetMap, and a "Wallet, gift cards and points" section. (R4-PM-03, -08)
3. **Erasure:** what must past orders keep for accounting? (R4-PM-09)
4. **Wallet minimum:** should it count only credit PRIMZEE gave, and not refunds, top-ups or gift cards? (R4-PM-07)
5. **Returns:** collection or drop-off; what happens with damaged and wrong items; are exchanges offered? (R4-PM-10,
   R3-PM-04)
6. **Launch settings:** fill the support WhatsApp, company details, holidays, days off and same-day areas before
   opening. (R4-PM-05)
7. **Welcome slides:** dark-eyed pictures and one trust slide, in both languages. (R4-PM-13)
8. **Cash on delivery:** the fee, and whether the courier takes cards. (R4-PM-18)
9. Still open from round 3: assisted orders (#26), the splash (#31), the promise strip (#33), the review sign-in (#12),
   ad platforms (#30), refill reminders as service or marketing (#23).
