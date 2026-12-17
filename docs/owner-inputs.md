# PRIMZEE: what's still needed from you

Updated 17 December 2026 (after prescription glasses). The website, app, admin and API are built. Everything below is outside the code: accounts, keys,
artwork, legal answers and business decisions. Send each item when you have it. I connect it, test it and tick it off here.

Never paste passwords or keys in a document or chat that others can read. Send them securely, or put them straight
into the server settings.

## 1. Services to connect

| # | What | What to send | What it unlocks |
|---|---|---|---|
| 1 | **Payment gateway** (Tap, Checkout.com, SkipCash or Sadad) | Test and live API keys, the webhook signing secret. Confirm whether it supports Apple Pay, Google Pay, NAPS/Himyan debit cards and saved cards. | Real card, Apple Pay and Google Pay payments on the website and app; card refunds from Admin; automatic charging for Subscribe & reorder. Today only a test gateway exists. |
| 2 | **Email service** (you said you'll provide it soon) | The provider (e.g. Amazon SES, Postmark, SendGrid), its login (SMTP details or API key), and the sender address (e.g. `care@primzee.com`). Then add the DNS records it gives you (SPF, DKIM, DMARC) to `primzee.com`. I set it in the server settings (`EMAIL_BACKEND`, `EMAIL_HOST`, `EMAIL_PORT`, `EMAIL_HOST_USER`, `EMAIL_HOST_PASSWORD`, `DEFAULT_FROM_EMAIL`). | Gift card emails to recipients, order emails, wallet, points and reminder emails, the weekly summary to staff. Today emails only print to the server log. Staff passwords stay as they are (set in Admin), unless you tell me otherwise. |
| 3 | **WhatsApp Business** (Meta's WhatsApp Cloud API) | The business account, phone number ID and access token. Approved message templates in English and Arabic: the sign-in code (`primzee_login_code`) first, then one per message, named `primzee_` + the message's code: `primzee_order_placed`, `primzee_order_paid`, `primzee_order_shipped`, `primzee_order_ready_for_pickup`, `primzee_order_delivered`, `primzee_order_cancelled`, `primzee_return_approved`, `primzee_return_rejected`, `primzee_question_answered`, `primzee_reminder_due`, `primzee_reorder_due`, `primzee_wallet_credited`, `primzee_wallet_expiring`, `primzee_points_expiring`, `primzee_gift_card_ready`, `primzee_gift_card_sent`, `primzee_gift_card_received`, `primzee_glasses_question` (the optician's question about a prescription). Each template's wording and its named variables are shown in Admin › Messages to customers. Until a template is approved, that message goes by email only. | Real sign-in codes (the temporary fixed code 123456 is removed), the WhatsApp check before orders, order messages, the WhatsApp inbox in Admin, refill reminders and review requests. |
| 4 | **Google sign-in** | OAuth client IDs for the website, iOS and Android. | "Continue with Google" on the website and app, and Connect Google in Profile. |
| 5 | **Apple sign-in** | A Services ID for the website (with the domain and return addresses), and Sign in with Apple switched on for the app's App ID. Needs the paid Apple Developer account. | "Continue with Apple" on the website and app, and Connect Apple in Profile. |
| 6 | **Hosting** | An AWS account on the **Paid** plan (the Free plan can't use the CloudFront plans the design relies on), with MFA on the main login; the `primzee.com` DNS on Cloudflare; a Sentry project for error alerts. The design and monthly cost (about US$ 46–48 for live and staging together) are in `docs/deploy/aws-deployment.md` and its PDF; the deploy steps are in `deploy/README.md`. | The live and staging sites. |
| 7 | **Domains** | DNS access for `primzee.com`, so I can set up `api.`, the admin address and `tryon.primzee.com`. | The live addresses. The try-on moves off the temporary `workers.dev` address onto your own domain. |

## 2. App stores

| # | What | What to send |
|---|---|---|
| 8 | **Apple Developer account** (paid) and **App Store Connect** | Create the app record with bundle ID `com.primzee.app`, and give me an App Store Connect API key. |
| 9 | **Google Play Console** | Create the app `com.primzee.app`, and give me a service account with release rights. |
| 10 | **Codemagic** | Access to the GitHub repo, for store builds. |
| 11 | **Android upload key** | You create it once (steps in `primzee-app/LAUNCH.md`), keep it in your password manager and upload it to Codemagic. Losing it means a new app listing. |
| 12 | **App review sign-in** | Your OK for one review phone number with a fixed code, so Apple and Google reviewers can sign in. |

## 3. Artwork and content

| # | What | Notes |
|---|---|---|
| 13 | **App icon** (and splash artwork, optional) | A 1024 × 1024 PNG with no transparency. The launch screen already shows the PRIMZEE wordmark (white by day, black at night); send splash artwork only if you want something else. |
| 14 | **The real PuraLenses catalogue** | Product lines, which shades are in each, daily or monthly, pack sizes, power range, prices and photos. Also base curve and diameter for every product (today only graphic diameter is shown). |
| 15 | **Dark-eyed pictures** (optional) | A home hero and try-on band picture on a dark brown eye, closer to most shoppers here. |
| 16 | **Native Arabic read-through** | All Arabic is a draft: website, app, admin and messages. A native speaker checks it, including the feminine voice for shoppers. |
| 17 | **A photo of a lens box barcode** | So staff can scan batch and expiry with a phone camera. |
| 18 | **Supplier certificates** | For the certificate store per product and batch. |
| 18a | **Frame photos for the try-on** | 25 of the 45 frames are in the try-on, each built from its shop photo at its real size. The other 20: **a new front photo** (straight on, plain white background, at least 1600 px wide, arms folded away so they don't show through the lenses) for Classic Black Wayfarer, Glossy Black Cat Eye, Black & Orange Kids Glasses, Rose Gold Round (its thin bridge was lost) and Baby Sunglasses with Strap (without the strap). **Check the printed size** of Carrera Black Sunglasses: its photo reads lenses wider than 62 mm. **A 3D model (GLB) from the maker** for frames a photo can't show: dark lenses that merge into a black frame, rimless, shield and wrap-around frames, and a white that comes out grey: Black & Gold Clubmaster, Black Sunglasses with Gold, Glossy Black Square, Luxury Geometric Black, Diamond Butterfly, Gucci Glossy Black Round, Christian Dior Monogram, Black Wraparound Sports, Vibrant Sport Kids, Cartier Luxury Gold Rimless, Rimless Gold, Rimless Silver Black and Oval Glossy White. **Pink Heart Sunglasses** wait for a pink lens tint in the try-on (developer). |

## 4. Legal answers (with your lawyer)

| # | Question |
|---|---|
| 19 | The Ministry of Public Health (MOPH) position on cosmetic contact lenses, in writing. |
| 20 | The e-commerce licence number, plus the legal company name, CR number, address and phone for the footer. |
| 21 | Who signs off the final Terms, Privacy and Returns pages. Drafts are written for your lawyer: Terms now cover the wallet, the wallet bonus, gift cards and reward points; Privacy covers location, WhatsApp and prescriptions. They're in Admin › Pages, still marked Draft, and the Dashboard lists them until they're published. |
| 22 | Qatar Central Bank (QCB): may shoppers top up their wallet by card? You're handling it. Top-ups work now on the website and in the app; the switch is in Admin › Settings › Wallet if you need to pause them. Also ask before switching on the **wallet bonus** (Settings › Wallet, off until you set a rate above 0): a bonus on money kept in the wallet may count as interest on deposits for QCB, and under Sharia if you want the shop compliant. |
| 23 | Are refill reminders a service message or marketing (do they need marketing consent)? |
| 23a | **Where the data lives:** the AWS Gulf regions (Bahrain, UAE) were knocked out by strikes in 2026, so the plan hosts in Mumbai (India) with backups in Frankfurt (Germany). Is storing customer data there acceptable under Qatar's data protection law (PDPPL)? |

## 5. Business decisions

| # | Question |
|---|---|
| 24 | **Returns:** how many days, who pays for collection, and are exchanges offered? |
| 25 | **Support:** the WhatsApp number, its hours, and who answers it and the care@ inbox. |
| 26 | **Staff ordering for customers:** must staff be able to take an order from WhatsApp, or send a replacement, at launch? |
| 27 | **Delivery:** which days drivers work (Friday?), the holiday dates, which areas get same-day, and whether standard delivery should be next-day rather than 3 to 5 days. |
| 28 | **Cash on delivery:** can shoppers pay the courier by card? Should cash refunds go to the wallet by default, or by bank transfer (which needs the shopper's IBAN)? |
| 29 | **The WhatsApp check before card orders:** keep it, given the extra step? |
| 30 | **Ads at launch:** which platforms (Instagram, Snapchat, TikTok…)? Their tracking would only run with the shopper's consent. |
| 31 | **The splash:** skip it when a shopper opens a product link from an ad? |
| 32 | **Gift cards by WhatsApp:** once WhatsApp sending works, should a gift card also go to the recipient's mobile? |
| 33 | **Home page promise strip:** a short line under the hero (pay on delivery, same-day in Doha, help on WhatsApp, genuine lenses)? The hero itself stays as it is. |
| 34 | **Cash on delivery limit:** it now counts the cash on delivery fee, since the courier carries it. Keep that? |
| 35 | **Refunds for cash orders:** they now ask for the shopper's bank account (IBAN). Should the wallet (instant) be offered first instead? |
| 36 | **Returns: collection or drop-off?** The Returns page says "We'll arrange collection", while the return-approved message asks the shopper to send the boxes back. Tell me which, and I'll use the same words in both. (Opened lenses and damaged or wrong boxes are already handled: the form says opened lenses can't come back, and sends damaged or wrong boxes to WhatsApp or Contact with a photo.) |
| 37 | **A second person to approve the wallet bonus?** Today one owner or finance manager can set the bonus rate. If you want a second person to confirm it before it applies, say so; it needs a small approval step in Settings. |
| 37a | **Home picture speed with Lenses only:** the preview card now changes every 2.5 s (it was 4.2 s), the same pace as with Glasses and Eyelashes on. Keep it, or go back to 4.2 s while only Lenses is on? |
| 37b | **Two staff editing the same product at once:** today the later save quietly replaces the earlier one. Should Admin warn "someone else changed this, reload first" instead? It's a few days of work across every edit screen. |
| 37c | **Cancelling glasses already at the lab:** Admin now warns that the lab isn't told. Should the cancel also record the lab's cost (for the books), or send the lab a message once email or WhatsApp works? |

## 6. Fill in Admin (new settings, ready now)

The Dashboard shows a **Ready to open?** card to owners, listing every setting below that's still empty and every
page still marked Draft, each with a link to fill it in.

| # | Where | What |
|---|---|---|
| 38 | Settings › Contact and legal | Company name, CR number, address and phone (shown in the footer and the app's Help), the licence number and the support WhatsApp number (turns on the WhatsApp help links). |
| 39 | Settings › Delivery | Holidays (no deliveries, no same-day), the drivers' days off, and the areas same-day reaches. |
| 40 | Website › Messages to customers | Read every message to customers in English and Arabic, and reword any you like. |
| 41 | Settings › Wallet | **Smallest balance that can pay** (e.g. QAR 20; 0 lets any balance pay), and once your lawyer agrees, the **wallet bonus**: the percentage and the number of days money added by card must stay. |
| 42a | Products and stock › **Prescription lenses** | The lab you send glasses to (name, contact person, phone, email), your lens packages (name in English and Arabic, single vision, bifocal or progressive, lens index, your price, what the lab charges, making days, and the strongest powers each takes) and your extras (coatings and tints, with prices). The prescription option stays hidden on the shop until at least one package is on. |
| 42b | Products and stock › each frame's details | **Takes prescription lenses**, **Strongest power it takes** and **Takes bifocal and progressive lenses**. Only frames that take prescription lenses offer "With my prescription". |
| 42c | Settings › Staff | Give whoever checks prescriptions the **Optician** role. Only opticians and the Super Admin open prescriptions, and every look is recorded in the Activity log. |
| 42 | Marketing › Banners › **App: welcome slides (first open)** | The app's welcome carousel: three tall pictures (phone-screen shape, about 1290 × 2796 px), each with a short headline in English and Arabic. Until you add them, the app opens straight on Home. |

## 7. Housekeeping

| # | What |
|---|---|
| 43 | **Admin password:** change yours to at least 10 characters before launch. |
| 44 | **Try-on publishing tokens:** the Cloudflare and GitHub tokens behind Publish to try-on expire around 20 November 2027. They were pasted in chat, so consider replacing them sooner. |
| 45 | **A staging day:** your staff run `docs/qa/staging-checklist.md` on the staging site before opening. |
| 46 | **Old test data in your local database:** 43 test shopper accounts (`e2e-…@example.com`) and 291 test orders from earlier test runs. Say the word and I'll remove them; your own account and settings stay. |
| 47 | **Use my location** at checkout looks addresses up on OpenStreetMap's free service. It allows about one lookup a second for the whole shop, which is plenty at launch. If checkouts grow far past that, we move to a paid map service. |

## 8. Launch settings (one place)

How each money and safety switch should be set on opening day. Tell me if any line should change; the staging run
(45) checks them.

| Setting (Admin › Settings) | At launch | Why |
|---|---|---|
| Wallet › Card top-ups | **On** | Your decision: you handle QCB (22). A new site starts with it off, so switch it on once. |
| Wallet › Wallet bonus (%) | **Off** (0) | Until your lawyer agrees (22, 37). |
| Wallet › Smallest balance that can pay (QAR) | Your choice (e.g. QAR 20, or 0 for any balance) | Whole balance rule, as you decided: a wallet below it waits, and the shopper can ask for refunds and top-ups to be paid back. |
| Wallet › Ask for a WhatsApp code above (QAR) | 500 | Stops a stolen session from emptying a wallet. |
| Payments › Cash on delivery: fee (QAR) | Your choice (today 0) | Shown on the cash option at checkout. |
| Payments › Cash on delivery: order limit (QAR) | 1,000 | Counts delivery and the cash fee (34). |
| Payments › Confirm the mobile number by WhatsApp before every order | **On** | Needs WhatsApp connected (3); see 29. |

## What can launch first

Of all the above, the public launch needs these four first: **the payment gateway (1)**, **WhatsApp (3)**, **the
app store setup (8–13)** and **a staging run (6, 45)**. The legal answers (19–21) are needed before you take real
orders. Everything else can follow.
