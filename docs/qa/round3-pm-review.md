# PRIMZEE round 3: product review before launch (shopper app, website, admin)

**Date:** 2026-12-06
**Reviewer:** senior PM view (Claude). This is not a bug hunt: two testers cover bugs hands-on.
**Scope:** six journeys on the website and the app, and what staff must do in the admin for each promise to come true.
**How:**
- I walked the test shop signed out (http://localhost:3100, API :8001) at 390 px and 1440 px, in English and Arabic. I added one box to a bag and opened checkout. I placed no order.
- I read the app screens (`primzee-app/lib/presentation/**`) and its words, and compared them with the website (`primzee-web/src`).
- I read the API rules behind each promise, the admin screens, the plans, the owner's decisions and the earlier QA reports.

**Screenshots and notes:** `/private/tmp/claude-501/s/546948625788/scratchpad/r3-pm/` (`shots/`, `text/`).

## Verdict

**Not ready to launch from a product view.** The shop itself is polished. Browsing, the power picker, the bag, checkout, the order page, wallet, points and both languages work, and the app matches the website closely.

But the business around the shop isn't ready:
- **Shoppers get no messages.** The shop promises messages it can't send. Every shopper message goes by email only, the email service is off (owner decision), and WhatsApp messages aren't built.
  - No order confirmations or delivery updates are sent.
  - Gift cards are paid for and marked "sent", but the person never receives them.
  - Reorder plans and lens reminders do nothing.
- **The legal basics are open.** The MOPH position, the e-commerce licence, and legal pages that still say "Draft pending legal review".
- **Staff can't keep the promises.** In a WhatsApp-first market the shop has no WhatsApp help link where shoppers need it. Same-day delivery is offered on holidays and outside Doha. Staff can't take an order or send a replacement for a customer.

These come on top of the four blockers already known in `release-readiness-2026-11-30.md`: the real gateway, WhatsApp codes, store setup and a staging run.

**A soft launch is realistic once the 2 P0s and the 8 P1s are closed.** For example: Doha only, cash on delivery and card, with staff sending updates by one-tap WhatsApp.

**Counts (new findings only):**

| Priority | Count |
|---|---|
| P0, launch blocker | 2 |
| P1, before launch | 8 |
| P2, soon after | 11 |
| P3, later | 2 |
| **Total** | **23** |

"Owner" in a finding means it needs the owner's decision, not just engineering work.

---

## Findings

### R3-PM-01 · P0 · Shoppers are promised messages that are never sent; gift cards never arrive
- **Journeys:** 1, 2, 3, 4, 6.
- **What happens (shopper):**
  - After paying, a shopper reads "We've received your order. We'll message you at each step." Nothing comes: not the order, packing, shipping or delivery, nor "ready to collect" or "return approved".
  - The Track page says the number is "in your order confirmation, by email and WhatsApp". Neither is sent.
  - A gift-card buyer pays by card. The card is marked sent, but the recipient never receives the code.
  - "Subscribe & reorder" promises "We'll remind you with your bag ready". Lens reminders promise an email. Neither is sent.
  - Shoppers who signed in by WhatsApp often have no email on file anyway.
- **What happens (staff):** The admin gift-card list shows the card as sent. No screen tells staff that nothing went out.
- **Why it matters:**
  - **Trust:** an order with no confirmation looks like a scam, and that kills repeat cash-on-delivery orders.
  - **Money and legal:** gift-card money is taken and the goods are never delivered.
  - **Features:** wave-2 features (reorders, reminders, gift cards) silently do nothing.
  - **Process:** the staging checklist (`staging-checklist.md:21`, `:49`) expects these messages to arrive, so staging day will fail.
- **Evidence:**
  - Email only, and only when there's an email: `primzee-api/engagement/services.py:69-80`, with the comment "ponytail: WhatsApp messages need approved templates (open item); email for now".
  - The email backend is the console: `config/settings.py:208`.
  - A gift card is marked sent before the message goes: `payments/giftcards.py:176-195` (`sent_at` at :182).
  - The copy: `en.json:456` (order.lede), `:756` (track.whereText), `:814` (gift.lede), `:246` (pdp.subscribeNote), `:399` (checkout.orderVerify: "…and its updates reach the right number").
- **Recommendation:**
  1. **Owner:** choose the channel for launch:
     - (a) WhatsApp Business *utility* templates: order placed, on its way, delivered, ready to collect, return approved, gift card. The login-code template alone isn't enough.
     - (b) a transactional email service;
     - (c) both.
  2. **If neither channel is ready on day one, bridge with staff WhatsApp (medium).** Use the same one-tap `wa.me` pattern as Customers › Refills due:
     - an order page button with the owner's words for each step;
     - a "Send gift card on WhatsApp" button.
  3. **If neither channel is ready on day one, also:**
     - rewrite every promise to say what really happens (small);
     - hide Gift cards and "Subscribe & reorder" until a channel exists (small);
     - show the gift code to the buyer on the thank-you page with "Share on WhatsApp", so they can send it themselves (small).
  4. Don't mark a gift card "sent" until a message has really left (small).

### R3-PM-02 · P0 · Legal basics are unfinished: MOPH, licence, seller identity, draft pages
- **Journeys:** 1, 4, 5, 6.
- **What happens:**
  - Every help and legal page opens with "Draft pending legal review." (`phone-en_returns.png`).
  - The footer shows no company name, commercial registration (CR), address or phone. The licence field is empty, so no licence shows.
  - The Returns page says "within the return window" without the number of days. The product page says 14. The Returns page doesn't say who pays for collection either.
  - The privacy policy doesn't mention:
    - saved prescriptions (health data);
    - WhatsApp/Meta as a processor;
    - where data is hosted;
    - how long data is kept;
    - who the data controller is.
- **Why it matters:**
  - **The licence:** the plan's own research (`ia.md` A1 #4, MoCI Decision 25/2026) says the licence needs a displayed returns policy, complaint handling and seller details.
  - **MOPH:** whether coloured lenses can be sold online from this setup has been an open item since 20 Nov. If the answer is no, nothing else matters.
- **Evidence:**
  - `GET /api/v1/store/pages/*` returns `show_draft_notice: true`.
  - `app-config` has `licence_number: ""` and `support_whatsapp: ""`.
  - Only the licence is shown: `primzee-web/src/components/Footer.tsx:78`.
- **Recommendation:**
  - **Owner, with a lawyer:**
    - get the MOPH answer in writing;
    - enter the licence;
    - finalise the Terms, Privacy and Returns pages with the window, collection cost, refund timing and the cash-on-delivery refund method;
    - turn the draft notices off.
  - **Engineering (small):** a "Company details" block (legal name, CR, licence, address, phone) in Settings › Contact and legal, shown in the footer and on the app's Help screen.

### R3-PM-03 · P1 · No WhatsApp help where shoppers need it; the contact form demands an email
- **Journeys:** 1, 4, 5.
- **What happens:**
  - A shopper who wants to ask "which shade on dark brown eyes?" or "where's my order?" finds WhatsApp only on the Contact page, and only if the owner sets a number. Today none is set.
  - The website's order page says "Need help? Message us on WhatsApp." as plain text with no link. The app's order screen has no help line at all.
  - There's no WhatsApp in the menu and no floating button, though the approved IA planned both.
  - The contact form makes email required. Many Qatar shoppers would rather give a mobile number.
- **Why it matters:** In Qatar, WhatsApp is how people ask before they buy and complain after. Every missing link costs sales and turns into a phone call. Note: click-to-chat needs only a WhatsApp Business *app* number, not the API.
- **Evidence:**
  - `OrderView.tsx:502-504`; `contact/page.tsx:17,46-48`.
  - App: `contact_screen.dart:117`, `help_screen.dart:31`, and nothing in `order_screen.dart`.
  - `ContactMessage.email` is required: `engagement/models.py:289`.
  - The planned button: `ia.md` (Overlays: "floating WhatsApp button").
- **Recommendation:**
  - **Owner:** set the support number and the hours it's answered.
  - **Engineering (small):**
    - add WhatsApp links with a ready-made message (order number filled in) on the product page, checkout, order page, Track and the menu;
    - in the contact form, require either an email or a mobile, not email.

### R3-PM-04 · P1 · Staff can't take an order or send a replacement for a customer
- **Journeys:** 4, 6.
- **What happens:**
  - A customer messages on WhatsApp or Instagram: "send me Olive Story −2.50". Staff have no "new order" screen in the admin.
  - They can't place it on the shop either: the WhatsApp check sends the code to the customer's phone.
  - For a wrong item, a damaged box or a wrong-power exchange, the Returns page promises "we'll put it right". The admin can only refund. There is no replacement or exchange order.
- **Why it matters:**
  - **Sales:** chat-led ordering is a large share of beauty sales in the Gulf.
  - **Cost:** every replacement becomes refund + re-order + new delivery fee, and a frustrated customer.
- **Evidence:**
  - No create-order, replacement or exchange path in `primzee-admin/src/pages/OrderDetail.tsx`, `Returns.tsx` or `primzee-api/administration/*`.
  - The phone check: `orders/services.py:150-161`.
- **Recommendation (owner decides the scope):**
  - **"New order for a customer" (medium-large):** staff confirm the phone by calling, then choose cash on delivery or send a pay link.
  - **"Send a replacement" (medium):** a zero-price order linked to the original. Stock moves and the books treat it as goodwill.
  - Until then, rename the page "Returns" and drop "exchanges" (small, owner content).

### R3-PM-05 · P1 · Delivery promises ignore the calendar and the area, and staff aren't told what must leave today
- **Journeys:** 1, 4, 6.
- **What happens (shopper):**
  - Same-day is offered before 11:00 on any day, including Fridays and public holidays such as National Day (18 Dec) and the Eids.
  - "Next working day" for express ignores holidays.
  - "Same-day delivery (Doha)" can be chosen for any address, for example Al Khor or Dukhan, because the city is free text and nothing checks it.
- **What happens (staff):**
  - The dashboard shows one flat "Orders to pack" count, with no split for "must leave today".
  - The first alert comes after an order has waited a full day. By then a same-day promise broke hours ago.
- **Why it matters:** Same-day Doha delivery is a headline promise (`ia.md` A1 #1). Breaking it on day one costs reviews, refunds of the QAR 35 fee and calls.
- **Evidence:**
  - `same_day_open()` checks only the time of day: `shopping/pricing.py:164-166`, `:221-229`.
  - Closed weekdays apply only to time windows: `shipping/delivery.py:46-50`.
  - There are no holiday dates in `administration/store_settings.py`.
  - The flat counts: `administration/dashboard.py:264-290`. The 24-hour alert: `administration/alerts.py:66-75`.
  - On test data, same-day is QAR 35 and standard (Aramex) is 3 to 5 working days (`app-config`).
- **Recommendation (medium):**
  - Holiday dates and closed weekdays in Settings, applied to same-day and express, the product-page promise and the "arrives by" date.
  - An admin-editable list of areas (Doha, Lusail, Al Wakrah…) with the methods that serve each one.
  - A dashboard job, "Leaves today", split by method, with the cut-off time.
  - **Owner:** which days do drivers work, and is 3 to 5 days for standard acceptable when the market expects next-day?

### R3-PM-06 · P1 · Refunds for cash-on-delivery orders have no way to reach the shopper
- **Journeys:** 4, 6.
- **What happens (shopper):**
  - On a cash order, the refund choice offers "How I paid (3 to 10 days)". The shopper paid cash, so that means nothing to them.
  - The Returns page says cash orders are refunded by bank transfer, but no form asks for an IBAN.
  - The cancel dialog says "Paid orders are refunded to the same card", even where the shopper just chose the wallet.
- **What happens (staff):** The refund waits in "Refunds to send" until finance confirms a transfer. Nothing tells them to get the bank details, so someone has to call.
- **Why it matters:** Cash is the trust payment for first orders. A slow, unclear refund turns into a complaint, possibly to MoCI.
- **Evidence:**
  - `payments/services.py:186-190` (cash refunds wait in "processing"); `ledger.py:83`.
  - No IBAN field anywhere in the API.
  - `OrderView.tsx:431-433` (refund choice); `en.json:489` (cancelConfirm), `:535` (refundOriginal).
- **Recommendation:**
  - **Owner:** for cash orders, should the wallet ("instant") be the default, worded plainly?
  - **Small-medium:**
    - if the shopper picks bank transfer, ask for the account name and IBAN in the return or cancel form, show them in Admin › Refunds, and erase them once paid;
    - fix the cancel wording to match the choice.

### R3-PM-07 · P1 · The owner can't measure the funnel per channel or see where checkout loses people
- **Journeys:** all.
- **What happens (owner):**
  - Analytics counts visits, views, bag adds and checkouts with **no channel**. App and website traffic are mixed, so app conversion can't be compared with web conversion. Only orders carry a channel.
  - The app counts a "visit" at each cold start. The website counts arrivals from outside. These are two different definitions in one number.
  - **Not counted:**
    - the new WhatsApp step (code sent, code confirmed);
    - the card page opened or failed;
    - searches with no results;
    - powers that were out of stock when shoppers wanted them.
  - There are no ad pixels or server events, though the cookie banner asks for "marketing" consent. App installs have no campaign attribution.
- **Why it matters:** The WhatsApp step on every first order is the biggest new friction point. Paid social is how coloured lenses are sold here. Without these counts the owner flies blind in launch week.
- **Evidence:**
  - `DailyCount` has day, event and product only: `engagement/models.py:256-275`.
  - The events accepted: `engagement/views.py:363-401`.
  - App visit count: `primzee-app/lib/main.dart:40`.
  - No pixel code in `primzee-web/src`. Marketing consent is unused: `CookieBanner.tsx:34,80`.
- **Recommendation:**
  - **Small:**
    - add `channel` (from `X-Client`) to the daily counts and split the funnel;
    - add the counts `otp_sent`, `otp_verified`, `payment_opened`, `payment_failed` and `search_empty`;
    - count picks of sold-out powers.
  - **Owner:** which ad platforms at launch? If any, add consent-gated pixels with server-side conversion events (medium).

### R3-PM-08 · P1 · App store review and in-app wallets: likely rejections and dead ends
- **Journeys:** 1, 5.
- **What happens:**
  - **Reviewers:** Apple and Google reviewers can't sign in or order. Sign-in is a WhatsApp code to a Qatar number, and there's no review account.
  - **Payment rows:** the app shows Apple Pay on Android and Google Pay on iPhone, and the website shows all four methods on every device. Choosing a wallet the device can't use leads to a dead end on the hosted page.
  - **Wallets inside the app's WebView:** untested, and often limited.
  - **Privacy manifest:** it declares no health data, though shoppers save prescriptions in the app.
- **Why it matters:** App Review guideline 2.1 requires working access to login-gated features. Data labels must match what the app collects. Wrong wallet rows lose payments.
- **Evidence:**
  - No review or demo sign-in in `identity/`.
  - `checkout_screen.dart:226-231` lists all four methods, with no platform check.
  - `ios/Runner/PrivacyInfo.xcprivacy` has no Health or user-content types.
  - `LAUNCH.md` §5 doesn't mention review access.
- **Recommendation (small):**
  - **Review access:** one review phone number with a fixed code, allowed only by a setting and logged; put it in the review notes.
  - **Wallet rows:** show Apple Pay only on Apple devices and Google Pay only where supported. Or use one row, "Card, Apple Pay or Google Pay", until native wallets are built and checked with the real gateway.
  - **Privacy:** add Health (prescriptions) and user content (reviews, questions) to the manifest and to Play's data safety form.

### R3-PM-09 · P1 · Consent: staff WhatsApp messages and prescriptions
- **Journeys:** 2, 6.
- **What happens:**
  - **Refills due:** Customers › Refills due lists every recent buyer with a one-tap WhatsApp "time to reorder" message, whether or not they agreed to marketing. The only marketing opt-in is "Email me new shades and offers". There's no WhatsApp opt-in at all.
  - **Prescriptions:** they're saved without a word about consent.
  - **Cookie banner:** it asks for marketing consent the site doesn't use (see R3-PM-07).
- **Why it matters:**
  - PDPPL needs prior consent for direct marketing. Prescriptions are health data, a special category.
  - A complaint here is a regulator's first easy win.
- **Evidence:**
  - `administration/refills.py:1-5` has no consent filter. The segment CSV does filter: `administration/people.py:206`.
  - `en.json` checkout.marketing and account.marketing are email only.
- **Recommendation:**
  - **Owner and lawyer:** is a refill reminder a service message or marketing?
  - **Small:**
    - show the consent on each Refills row and filter by it if it's marketing;
    - add a "WhatsApp me offers" opt-in, unticked;
    - add one line of consent text where prescriptions are saved.

### R3-PM-10 · P1 · Arabic-first shoppers: search misses common spellings, and the feminine voice slips
- **Journey:** 5.
- **What happens:**
  - **Search:**
    - "اخضر", typed without the hamza as most phones do, finds 0 shades; "أخضر" finds 2.
    - "عدسات بنية" finds 0.
    - None of these are counted, so nobody sees them.
  - **Feminine voice:** the owner wants every Arabic word addressed to a woman. Some aren't:
    - API messages a shopper sees are masculine: "اختر مكان استلام طلبك", "أدخل مدينتك", "أدخل الرمز", "أدخل القوة لعين واحدة على الأقل", "رمز بطاقة الهدية غير صالح. تحقق منه وحاول…", "تغيّر رصيد محفظتك. تحقق…".
    - Web words: "ابحث" (search), "اشترك" (subscribe), "اختر السبب" (return reason), "تحقق من الرصيد" (gift card balance).
    - The announcement strip, which is staff content, says "استخدم الرمز".
  - **Missing Arabic:** some content still has no Arabic (QA-17).
- **Why it matters:** Arabic is the first language of the target shopper. Zero results reads as "they don't sell it". Mixed gender reads as careless translation in a luxury brand.
- **Evidence:**
  - Search probes against `GET /store/products?q=` on :8001.
  - `primzee-api/locale/ar/LC_MESSAGES/django.po`.
  - `ar.json` keys nav.searchLabel, nav.searchPlaceholder, footer.subscribe, order.returnChoose, gift.check.
  - `admin-test-report.md` QA-17.
- **Recommendation:**
  - **Small:** make Arabic search treat these as the same (أ إ آ → ا, ة → ه, ى → ي) and match بنية with بني.
  - **Small:** one pass over shopper-facing Arabic for the feminine voice.
  - **Owner:** the native Arabic review (an open item), and fill in the missing Arabic content.

### R3-PM-11 · P2 · Returns and damaged items: promises without a staff step
- **Journeys:** 4, 6.
- **What happens:**
  - The return is approved, and the policy says "We'll arrange collection". The admin has no collection step or date, and the dashboard counts only *requested* returns. Approved returns waiting for collection drop out of sight.
  - For a damaged or wrong item, the policy says "contact us within 48 hours with a photo". The contact form takes no photo, and no WhatsApp number is set.
- **Evidence:**
  - `administration/dashboard.py:278`.
  - Return statuses: `shipping/models.py:148-154`.
  - Returns page text from `/store/pages/returns`.
- **Recommendation (small):**
  - A dashboard job, "Approved returns to collect".
  - A collection date the shopper can see.
  - Point damaged items to WhatsApp (R3-PM-03) instead of the contact form.

### R3-PM-12 · P2 · Owner · The first impression shows light eyes to dark-eyed shoppers
- **Journey:** 1.
- **What happens:**
  - The first screen on a phone is a model with light green-grey eyes (`fold-phone-ar-home.png`). The try-on band shows blue eyes.
  - "Worn" photos don't say which natural eye colour they're shown on.
  - The Effect labels (Natural, Enhancing, Bold) aren't explained for dark eyes. "Suits dark eyes" sits in the filters and is "Yes" for 9 of 10 products, so it helps little.
- **Why it matters:** "Will it show on my brown eyes?" is the top question and the top reason for returns (`ia.md` A1 #2).
- **Evidence:** `en.json:82` (heroAlt), `:106` (tryImageAlt); product attributes from `/store/products`.
- **Recommendation:**
  - **Owner content:** a hero picture on a dark brown eye. This is a picture, not a design change, so the hero layout stays as the owner wants.
  - **Small:**
    - a caption on worn photos ("Worn on dark brown eyes"), set in admin;
    - one line per Effect on the product page ("On dark eyes: subtle / visible / striking").

### R3-PM-13 · P2 · Trust signals are missing above the fold, and the cookie banner takes a quarter of the phone screen
- **Journey:** 1.
- **What happens:**
  - The home page doesn't say the things a first-time Qatar buyer checks: pay on delivery, same-day in Doha, help on WhatsApp, genuine lenses.
  - It doesn't say "never sent near expiry" either, though the system enforces the minimum shelf life and could promise it.
  - These appear only on the product page.
  - On phones the cookie banner covers the product gallery and the hero.
  - At launch there are 0 reviews and 0 questions.
- **Evidence:** `fold-phone-ar-home.png`, `phone-en_p_puralenses-ash-brown.png`; home text in `text/phone-en_.txt`.
- **Recommendation:**
  - **Small:** an admin-editable promise strip under the hero (reuse the ticker band), and a slimmer cookie bar on phones.
  - **Owner:** plan the first reviews, for example by asking early customers on WhatsApp.

### R3-PM-14 · P2 · Owner · A 2–3 second splash covers product pages opened from ads and shared links
- **Journey:** 1.
- **What happens:** The first page in every new browser session shows a full-screen black PRIMZEE splash, even a product link from Instagram or WhatsApp. It's still on screen at 1.8 s and fades at about 3 s.
- **Why it matters:** Paid-social visitors leave within seconds, and the product they clicked is hidden.
- **Evidence:** `shots/intro-pdp-1800ms.png`; `primzee-web/src/components/Motion.tsx:135-147`.
- **Recommendation (small):** show it only on the home page, or never when the shopper lands on a product or shop page. This is the owner's call: the splash comes from the mockup.

### R3-PM-15 · P2 · Promise copy that misleads
- **Journeys:** 1, 2.
- **What happens:**
  - **Same-day:** the product page shows "Order before 11:00 for same-day delivery in Doha" directly above "Complimentary delivery". Same-day costs QAR 35.
  - **Card at the door:** cash on delivery says "Pay in cash or by card to the courier". Do Aramex and the drivers carry card machines?
  - **Box size:** "10 lenses per box" on daily lenses is 5 days of wear for two eyes, not 10.
  - **Different powers per eye:** this doubles the price with no word of why (one box per eye).
  - **Subscribe & reorder:** it's a reminder, not a subscription.
  - **Delivery text in two places:** the Help and Delivery pages repeat times and prices as free text, so they drift when Settings change.
- **Evidence:** `en.json:212-213`, `:397`; `text/flow-phone-en-01-pdp-power.txt`; `/store/pages/help` and `/store/pages/delivery`.
- **Recommendation (small):**
  - "Same-day in Doha (QAR 35) if you order before 11:00".
  - "10 lenses · 5 days for both eyes".
  - A note under "Different per eye".
  - Rename the option to "Reorder reminder".
  - **Owner:** confirm card at the door.
  - Let pages use placeholders such as {same_day_price} and {return_days} from Settings.

### R3-PM-16 · P2 · An out-of-stock power is a dead end
- **Journey:** 4.
- **What happens:** The shopper's power shows "Out of stock" and can't be chosen. There's no "see shades in stock in −3.00" link, though the shop's power filter does exactly that. Nothing records the missed demand. "Notify me" was not picked by the owner, and that decision stands.
- **Evidence:** `ProductView.tsx:191-200`; `shop/state.ts:21,35` (the power filter).
- **Recommendation (small):** under a sold-out power, link to `/shop?power=<power>`, and count the pick (R3-PM-07).

### R3-PM-17 · P2 · A failed card payment doesn't offer pay on delivery
- **Journey:** 4.
- **What happens:** After "The payment didn't go through", the only way forward is "Try paying again" with a card. In Qatar many shoppers would switch to cash rather than try another card.
- **Evidence:** `en.json` order.failed and order.retry; `OrderView.tsx`; app `order_screen.dart`.
- **Recommendation (small):** when cash on delivery is allowed for the order, add "Pay on delivery instead". It puts the bag back with cash chosen. The phone is already confirmed.

### R3-PM-18 · P2 · The order page doesn't say when the order should arrive
- **Journey:** 4.
- **What happens:** Unless the shopper chose a time window, the order page shows no "arrives by" date. A shopper on standard (3 to 5 working days) can't tell whether the order is late. Analytics already works out "on time vs promise".
- **Recommendation (small):** store the promised date when the order is placed (with R3-PM-05's calendar) and show "Arrives by Tue 9 Dec" on the website and in the app.

### R3-PM-19 · P2 · App gaps that staff will notice
- **Journeys:** 1, 2, 6.
- **What happens:**
  - **Banner links:** a banner linking to Gift cards, About, Track or a help page does nothing in the app. Only product and shop links open.
  - **Announcement:** the app has no announcement strip, so the PRIMZEE10 strip doesn't show.
  - **Smaller gaps:**
    - no 360° view;
    - no printed receipt;
    - no help line on the order page;
    - the bag changes power but not shade.
  - The full list is in the parity table below.
- **Evidence:** `primzee-app/lib/utils/app_routes.dart:96-100`, and the parity table.
- **Recommendation (small each):** open every website path the app has a screen for. Add the strip and the order-page help line. The rest can follow.

### R3-PM-20 · P2 · Owner rule · Message wording isn't editable in the admin
- **Journey:** 6.
- **What happens:** The words of every shopper message (order steps, gift card, reminders) are written in code (`engagement/services.py:10-63`). There's no admin screen for them, against the owner's rule that the admin controls all shopper content. WhatsApp templates also need Meta's approval, word for word.
- **Recommendation (medium):** a Messages screen in Settings (EN and AR, with placeholders), built together with R3-PM-01's channel.

### R3-PM-21 · P2 · Owner · WhatsApp is a single point of failure for sign-in and every order
- **Journeys:** 1, 2, 5.
- **What happens:**
  - With "Confirm the mobile number by WhatsApp before every order" on (the default), a WhatsApp outage stops all first orders, card ones too. So does a paused template or a drop in the number's quality rating.
  - There's no fallback (no SMS, an owner decision) and no alert.
- **Recommendation:**
  - **Small:**
    - an admin alert when the share of codes confirmed drops;
    - a one-line runbook: switch the check off for card orders during an outage; cash on delivery still needs it.
  - **When WhatsApp is set up:** use its one-tap or copy-code button in the code template, to cut the app-switch drop-off.

### R3-PM-22 · P3 · Ordering for someone else
- **Journey:** 3 (gifting physical lenses).
- **What happens:**
  - The delivery mobile is the buyer's own. Ordering lenses for a sister at another address means the courier calls the buyer.
  - Using the sister's number needs her WhatsApp code.
  - Gift cards go to an email address only.
- **Recommendation (small):**
  - An optional "Recipient's mobile" on the address.
  - **Owner:** a mobile instead of an email as a gift card recipient, once WhatsApp sending exists.

### R3-PM-23 · P3 · Small tidy-ups
- **Dashboard label:** "Deliveries late" means supplier orders, and sits next to customer delivery cards. Rename it "Supplier deliveries late" (`Dashboard.tsx:210-213`).
- **Cash on delivery unavailable:** "isn't available for this order" should say why, for example "over QAR 1,000".
- **Product data:** add base curve and diameter to every product. Specs show only graphic diameter (owner content).
- **Newsletter:** it collects emails that can't be sent yet (no email service).

---

## Plain bugs noticed in passing (for the testers)

1. **The bag shows the placeholder.** It reads "Use code {code} at checkout": `primzee-web/src/components/BagView.tsx:116` uses `d.home.codeUse` without `t()`. See `text/flow-phone-en-03-bag.txt`.
2. **Same-day isn't limited to Doha** (in R3-PM-05).
3. **A gift card is marked "sent" when nothing was sent** (in R3-PM-01).
4. **The website's order page help line is not a link.** The app has none (in R3-PM-03).
5. **Arabic search misses alef variants** (in R3-PM-10).

---

## Parity: app vs website (shopper features)

| Feature | Website | App | Status |
|---|---|---|---|
| Home sections and their order from admin | Yes | Yes | Same |
| Announcement strip (`home_strip` banner) | Yes | No | **Missing in app** |
| Menu links set by staff (`header_links`) | Top menu | Fixed tabs; Gift cards and About under Account | Differs (by design) |
| Banner links | Any page | Only products and shop pages; others do nothing | **Differs** |
| Search | Yes | Yes | Same (both miss Arabic spellings, API) |
| Filters: colour, wear, effect, dark eyes, my power, price, sort | Yes | Yes | Same |
| Offers and Bestsellers pages | Yes | Yes | Same |
| Product: shades, power same or per eye, stock note, saved prescription, 1–10 boxes | Yes | Yes | Same |
| Product: 360° view | Yes | No | Missing in app |
| Product: try-on | Overlay | Full-screen | Same (different shell) |
| Product: reviews, questions (ask), medical note, illustration note | Yes | Yes | Same |
| Subscribe & reorder (reminder) | Yes | Yes | Same (sends nothing: R3-PM-01) |
| Wishlist (guest, then synced), Compare, Recently viewed | Yes | Yes | Same |
| Bag: change power, quantity, remove with Undo | Yes | Yes | Same |
| Bag: change shade | Yes | No | Differs |
| Bag: welcome-code note | Broken placeholder | None | Differs (web bug) |
| Checkout: saved addresses, days, time windows, pickup | Yes | Yes | Same |
| Checkout: "Use my location" pin | Yes | No | Missing in app (deferred) |
| Checkout: wallet used by itself | Yes, and "use a different amount" | Yes, capped at the WhatsApp step-up amount | Differs (deferred) |
| Checkout: points, promo code, gift card code | Yes | Yes | Same |
| Checkout: Apple Pay / Google Pay rows | All on every device | All on both platforms | Same (both wrong: R3-PM-08) |
| Checkout: WhatsApp code | Yes | Yes | Same |
| Card payment | Gateway page | Gateway page in the app | Same (wallets in the app unchecked) |
| Order: timeline, cash amount, cancel with refund choice, return, review, Buy again, Pay now | Yes | Yes | Same |
| Order: print receipt | Yes | No | Missing in app |
| Order: help line | Text, no link | None | Both weak |
| Track as a guest | Yes | Yes | Same |
| Account: wallet and points strip, Wallet (statement, add code, filter), Rewards (levels, referral on WhatsApp) | Yes | Yes | Same |
| Prescriptions, Reminders (with Add to calendar), Reorders, Addresses | Yes | Yes | Same |
| Profile: language, marketing, confirm phone; Privacy: download, delete | Yes | Yes | Same |
| Google / Apple sign-in and Connect | Ready, waiting for IDs | Not built | Missing in app (needs IDs) |
| Gift cards: buy, balance, thank-you | Yes | Yes | Same (never delivered: R3-PM-01) |
| Contact, Help and legal pages, About | Yes | Yes | Same |
| WhatsApp support link | Contact page | Contact and Help | Differs |
| Newsletter sign-up | Footer | None | Missing in app |
| Cookie consent and campaign attribution | Yes | None (no install attribution) | Differs |
| Reorder links and referral links | Open the website | Open the website (no app links yet) | Deferred (owner) |
| Push notifications | — | Not yet | Deferred (owner) |
| Language at first visit | Browser language | Phone language | Same idea |
| Analytics counts | Arrivals from outside | Each app start | Differs (definition); neither has a channel |

---

## Questions the owner must answer

1. **Messages at launch:** WhatsApp Business utility templates, an email service, or staff one-tap WhatsApp as a bridge? Until one exists, are Gift cards and "Subscribe & reorder" hidden? (R3-PM-01)
2. **Legal:**
   - the MOPH answer in writing;
   - the e-commerce licence number;
   - legal name, CR, address and phone for the footer;
   - who signs off the final Terms, Privacy and Returns. (R3-PM-02)
3. **Returns:** the return window to state, who pays for collection, and whether exchanges exist. (R3-PM-02, -04, -11)
4. **Support:** the WhatsApp number, its hours, and who answers it and the care@ inbox. (R3-PM-03)
5. **Assisted orders:** must staff be able to take orders from WhatsApp and send replacements at launch? (R3-PM-04)
6. **Delivery:**
   - which days drivers work (Friday?);
   - the holiday dates;
   - the areas that get same-day;
   - whether standard should be next-day rather than 3 to 5 days. (R3-PM-05)
7. **Cash on delivery:** can shoppers pay the courier by card? Are cash refunds made to the wallet by default, or by bank transfer with an IBAN? (R3-PM-06, -15)
8. **The WhatsApp check:** keep it for card orders, given the extra step and the outage risk? (R3-PM-21)
9. **Ads:** which platforms at launch, and consent-gated pixels? (R3-PM-07)
10. **Refill reminders:** service or marketing? Must they follow marketing consent? (R3-PM-09)
11. **App review:** may we add one review phone number with a fixed code? (R3-PM-08)
12. **Images and splash:** can the hero and try-on band use dark-eyed pictures? Should the splash be skipped on product links? (R3-PM-12, -14)

---

## Status after fixes (2026-12-06)

"Owner" rows wait for the decisions in `docs/owner-inputs.md`. Each fix is in the website, the app, the API and
Admin where it applies; API tests in `primzee-api/orders/tests/test_open_findings.py`, app tests in
`primzee-app/test/open_findings_test.dart`.

| Finding | Status | What changed |
|---|---|---|
| R3-PM-01 | Partly | Gift cards: buyers must sign in and always get the code (thank-you page, Account › Gift cards, Share). The order and Track pages no longer promise messages. **Owner:** the message channels (email service, WhatsApp). |
| R3-PM-02 | Partly | Company name, CR, address and phone in Settings › Contact and legal, shown in the footer and the app's Help. **Owner:** the legal answers and final pages. |
| R3-PM-03 | Fixed | WhatsApp help with a ready message on the product page, checkout, order page, Track and the phone menu (website and app), once Settings has a number. The contact form takes an email or a mobile. **Owner:** the number and its hours. |
| R3-PM-04 | Owner | Staff ordering for customers and replacements wait for the scope decision. |
| R3-PM-05 | Fixed | Settings: holidays, closed days (now also for same-day and promised days), and the areas same-day reaches. Same-day is refused outside them. Dashboard: "Due today or late", and Orders can show just those. **Owner:** fill the dates and areas. |
| R3-PM-06 | Fixed | Cash orders refunded "the way I paid" ask for the account name and IBAN (checked), shown in Refunds and erased once the transfer is confirmed. "Bank transfer" replaces "How I paid" for cash orders; the cancel message no longer says "the same card". **Owner:** wallet as the default? |
| R3-PM-07 | Fixed | Every daily count carries its channel; the funnel splits Website / App; new counts: WhatsApp codes sent and confirmed, card pages opened and refused, searches that found nothing, sold-out powers chosen. **Owner:** ad pixels. |
| R3-PM-08 | Partly | Apple Pay shows only where the device has it, Google Pay never on an iPhone (website and app). The privacy manifest and LAUNCH.md declare health data and user content. **Owner:** the review sign-in. |
| R3-PM-09 | Fixed | A separate, unticked "WhatsApp me new shades and offers" in Profile; Refills due shows it per customer. One line of consent where prescriptions are saved. **Owner:** service or marketing? |
| R3-PM-10 | Fixed | Arabic search treats أ إ آ / ة / ى as one and matches بنية with بني, ignoring "عدسات". Shopper messages and words are in the feminine; shared messages are neutral. **Owner:** the native read-through. |
| R3-PM-11 | Fixed | Dashboard "Returns to collect"; staff set a collection day on an approved return, and the shopper sees it on the order. |
| R3-PM-12 | Partly | One line per effect on the product page ("On dark brown eyes: …") and a "Worn on dark brown eyes" caption, both editable in Website text. **Owner:** dark-eyed pictures. |
| R3-PM-13 | Partly | A slim cookie bar on phones. **Owner:** a promise strip under the hero (the hero stays as you want it). |
| R3-PM-14 | Owner | The splash on product links. |
| R3-PM-15 | Fixed | "Same-day in Doha (QAR 35) if you order before 11:00"; a daily box says how many days it lasts for both eyes; a note under "Different per eye"; "Reorder reminder"; help and legal pages can write {return_days}, {same_day_price}, {same_day_cutoff}, {cod_fee} and {cod_limit}. **Owner:** card at the door? |
| R3-PM-16 | Fixed | A sold-out power can be chosen, says so, and links to the shades in stock in that power; the pick is counted. |
| R3-PM-17 | Fixed | After a refused card, "Pay on delivery instead" when cash is allowed for that total (website and app). |
| R3-PM-18 | Fixed | Every order stores the day it should arrive (working days, holidays skipped); "Arrives by" on the order page, in the app and in Admin. |
| R3-PM-19 | Partly | Banner and menu links open every page the app has (gift cards, about, track, contact, help pages, orders). The strip and the order help line were done earlier. 360°, printed receipt and changing a shade in the bag can follow. |
| R3-PM-20 | Fixed | Website › Messages to customers: every message in English and Arabic, with the placeholders it fills; a typo in a placeholder is refused; Back to ours. |
| R3-PM-21 | Fixed | An alert when fewer than half of today's WhatsApp codes are confirmed, with the step to take. |
| R3-PM-22 | Fixed | An optional "Their mobile" at checkout: the courier calls the person receiving it. **Owner:** gift cards by WhatsApp later. |
| R3-PM-23 | Fixed | "Supplier deliveries late"; cash on delivery says why it isn't offered (over the limit, or refused deliveries). The newsletter waits for the email service. |

