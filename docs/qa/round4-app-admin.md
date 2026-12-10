# PRIMZEE round 4: shopper app (iOS + Android) and Admin, through the API

**When:** 2026-12-09 23:46 to 2026-12-10 10:57 (Mac clock, IST; Doha = IST − 2:30). Paused from 00:25 to 09:29
(usage limit, then the Mac restarted and the scratchpad was wiped). Evidence for the important findings was captured
again after the restart.
**Build:** branch `feat/shopper-app` at `d00a4aa`. Flutter 3.47.6. No product code was changed.
**Stack:**
- API B `127.0.0.1:8003`: database `primzee_qa_app`, created and seeded for this round; Redis db 3; DEBUG on.
- Admin B `localhost:5175`: used before the restart only. After the restart, Admin actions went through the staff API.
- Try-on `localhost:5180`.
- Not touched: the owner's stack (`primzee`, 8000/3000/5173) and the second tester's stack (`primzee_qa`, 8001/3100/5174).

**Phones:**
- iPhone 17 Pro Simulator, iOS 26.5: English, light and dark.
- iPhone SE (3rd gen) Simulator, iOS 18.2, 375 × 667: Arabic, accessibility text XXXL.
- Android emulator "Pixel 10 Pro XL", Android 17 (API 37), 1344 × 2992: a release arm64 APK pointed at `10.0.2.2:8003`.

**Not repeated here:** earlier `docs/qa` findings, and the known list (Google/Apple sign-in, push, card top-ups off by
default, no email, fake gateway, WhatsApp not connected, app icon, try-on camera needs https on a real phone, stale
iOS launch-screen snapshot).

## Verdict

**GO with risks: no critical findings.** Money held to the fils in every flow I ran:
- card declined, then paid, then cancelled and refunded
- wallet-paid order
- wallet top-up with the app sent to the background on the card page
- cash on delivery with the new COD fee
- return refunded by bank transfer
- one order only when the API froze at Place order

Every round-3 app finding is fixed, apart from two that are only partly fixed (R3-A-07, R3-A-14).

**Fix before launch:**
- **R4-A-02:** the driver can be sent to the wrong place. The website shares it as R4-W-04.
- **R4-A-01:** on a slow network, every cold start sits on the launch screen for about 30 s.

**Fix before switching card top-ups on:** R4-A-03.

**Fix before calling the app accessible:** R4-A-04 and R4-A-14.

## Summary

| Severity | Count | IDs |
|---|---|---|
| Critical | 0 | |
| Major | 4 | R4-A-01 … R4-A-04 |
| Minor | 10 | R4-A-05 … R4-A-14 |
| Polish | 7 | R4-A-15 … R4-A-21 |

| ID | Sev | One line | Website too? |
|---|---|---|---|
| R4-A-01 | Major | API slow or stalled: every cold start stays on the launch screen for ~30 s (iOS and Android) | n/a |
| R4-A-02 | Major | "Use my location" pin is kept after choosing another saved address; the driver's map link goes to the wrong place | Yes (R4-W-04) |
| R4-A-03 | Major | Wallet top-up: "٧٥٫٥", "75,5" or "1,000" silently becomes the QAR 100 preset on the card button | No |
| R4-A-04 | Major | Form fields have no spoken name for VoiceOver/TalkBack (checkout, wallet, gift card, profile, track) | Not checked |
| R4-A-05 | Minor | "Pay on delivery instead" is offered when the COD fee takes the order over the cash limit; then refused with a limit above the shown total | Yes |
| R4-A-06 | Minor | Session ended while the app is open: a raw Python `ErrorDetail(...)` toast, silent sign-out, bag shows empty | Same API message |
| R4-A-07 | Minor | Product photo: the "Worn on dark brown eyes" caption collides with the NEW SHADE / MOST LOVED / جديد badge | No |
| R4-A-08 | Minor | "Your gift card covers this order" when the wallet pays it all | Yes (R4-W-19) |
| R4-A-09 | Minor | "ORDER CONFIRMED · Thank you" on a refused payment, an unpaid order and a cancelled one; refused text shown twice | Eyebrow yes |
| R4-A-10 | Minor | Arabic + biggest text on the iPhone SE: Home colour-family tiles overflow by 15 px (R3-A-14 partly fixed) | n/a |
| R4-A-11 | Minor | Search finds nothing for "daily", "monthly", "grey", "هازل", "يومية", "شهري" | Yes |
| R4-A-12 | Minor | iOS: deleting and reinstalling the app keeps the shopper signed in while showing the first-open welcome | n/a |
| R4-A-13 | Minor | Android: after two refusals, "Use my location" can only say "We couldn't get your location"; no way to Settings | n/a |
| R4-A-14 | Minor | Tab bar buttons expose no tap action to assistive tech | n/a |
| R4-A-15 | Polish | Gift card: a refused send day says "Check the highlighted fields" with nothing highlighted (R3-A-07 partly fixed) | Not checked |
| R4-A-16 | Polish | Addresses shown as bare numbers ("R4 Noor, 44, 1010, 90, …"); the website labels Zone/Street/Building | No |
| R4-A-17 | Polish | Product page on iPhone says "card, Apple Pay, Google Pay or cash on delivery" | Not checked |
| R4-A-18 | Polish | Payment page that can't load shows Android's raw "Webpage not available / net::ERR_…" with the gateway URL | n/a |
| R4-A-19 | Polish | Top-up messages: "QAR 1000" vs "QAR 1,000"; "Ensure that there are no more than 2 decimal places." | Same API |
| R4-A-20 | Polish | Cancelled wallet-paid order: nothing says the money went back to the wallet | No (website says it) |
| R4-A-21 | Polish | Home hero is one ~300-character screen-reader element (Android: one clickable full-screen node) | n/a |

## How it was run

- **Driving the app like a shopper.** Temporary Flutter driver tests (`integration_test/r4_*.dart`) tap, type and
  wait, then photograph each step and log the words on screen, the semantics tree and any layout error. They lived
  only in a scratchpad copy of `primzee-app` and are now deleted.
  - Signed-in runs used `dev_shopper` sessions (stack B only), written to secure storage before `start()`. This
    avoids the WhatsApp code rate limit.
  - "R4 Noor" is user 4, `+974 5551 2345`. "R4 Probe" is user 5, `+974 5551 2399`.
- **Staff and the network.** A small control server on the Mac (`ctl.py`) did the following:
  - made Admin API calls as `admin@example.com`
  - paused API B (`kill -STOP`/`-CONT`) at chosen moments
  - sent the app to the background
  - set the simulator's location and privacy
  - read `primzee_qa_app`

  Every action is timed in `logs/ctl.log`.
- **Real cold starts.** A standalone simulator build and a release APK were used for the launch screen, the stalled
  start, reinstalling and Android.
- **Android.** Release APK with `API_URL=http://10.0.2.2:8003`. I drove it with `adb` taps and read it with
  `uiautomator` dumps, so this is the tree TalkBack reads; I did not listen to TalkBack itself.
  - Release builds block cleartext `http` in the WebView, so the payment page and the try-on can't load on this test
    wiring (see R4-A-18). Dart HTTP calls are not affected.
  - The emulator's `/data` had 287 MB free, under Android's reserve. To install, I set
    `sys_storage_threshold_percentage=1` and `sys_storage_threshold_max_bytes=50 MB` for a few minutes. Both are
    deleted again.
- **API probes** for money rules and second reproductions. Location lookups (OpenStreetMap) were kept to a handful,
  with made-up Doha and Dubai points.
- **Two reproductions** for every finding, either two app runs or an app run plus an API/Admin reproduction. Where
  only one run exists, the finding says so.

**Evidence** is in `/private/tmp/claude-501/s/546948625788/scratchpad/r4/app/`:
- `shots/`: full-size screenshots, named after the run and step.
- `sheet-*.png`: contact sheets.
- `crop-*.png`: crops.
- `logs/`: the driver logs (`walk-dark`, `loc-ar`, `pay-topup`, `pay-topup2`, `pay-card2`, `pay-wallet`, `r3-*`,
  `se-ar-big`, `se-ar-home`, `misc`, `expired2`, `repro`), plus `ctl.log` and `api.log`.

Evidence from before 00:25 was lost when the Mac restarted; where it mattered it was captured again.

## Charters and coverage

| # | Charter | Coverage | Notes |
|---|---|---|---|
| 1 | Explore the new features (welcome slides, launch screen, Appearance, wallet minimum and top-up bonus, Use my location, WhatsApp opt-in, COD fee, promised date, return collection with bank details, Arabic search) with staff changes and bad input, to discover dead ends and wrong data | **Covered** | Welcome: 9 checks plus staff changes. Location: Dubai, frozen API, other address, Android permission states. Return: wrong IBAN, empty name, good IBAN, then staff collect and refund. **Not done:** bonus credited after 30 days (time) |
| 2 | Explore money in the app against the API and the database, to discover errors to the fils | **Partial** | Card declined, paid and refunded; COD with fee; wallet-paid; top-up 200 with bonus pending; return refunded by bank. **Not done:** gift card purchase payment, points + promo together, partial delivery |
| 3 | Explore interruptions and bad networks (stalled API at start, at the location lookup and at Place order; background on the card page; Android back mid-payment; session ended; reinstall), to discover stuck or duplicate states | **Partial** | **Not done:** killing the app mid-payment, airplane mode on a device, "Pay now" after the hold expired |
| 4 | Explore every main screen in light and dark, Arabic RTL with the biggest text on the smallest phone, and Android release, to discover overflow and unreadable states | **Partial** | Screens: light EN 42 (appearance switched mid-sheet and mid-checkout), dark EN 30, SE Arabic XXXL 30 plus welcome, Android launch/sign-in/checkout. **Not done:** Android dark walk, Android big text |
| 5 | Explore accessibility through the semantics trees, to discover unnamed and unreachable controls | **Partial** | iOS semantics dumps on every walk screen; Android `uiautomator`. **Not done:** listening with VoiceOver/TalkBack, contrast measurement |
| 6 | Re-check R3-A-01…19 and the round-3 PM items that reach the app | **Covered** | R3-A-09 by code reading only (no free-delivery threshold configured) |
| 7 | Staff actions while the app is open (settings, home sections, minimum version, banners, pack/ship/deliver, returns) | **Partial** | Through the staff API; Admin B screens opened before the restart only |

## Session log (short)

| Time | Tag | Note |
|---|---|---|
| 23:46 | NOTE | Stack B created: `primzee_qa_app` migrated and seeded, API :8003, Admin :5175, settings baseline saved |
| 23:55 | NOTE | Welcome slides: first open, next/swipe/back, Start shopping, Back on Home, reopen, Skip: all pass |
| 23:57 | RISK | `start()` takes ~30 s while the API is paused → R4-A-01 |
| 00:03 | NOTE | Staff add a slide with no picture (skipped) and one with a broken picture (shown with its title); all slides off: the phone is marked welcomed; back on: not shown again. Fine |
| 00:04 | BUG | Search: "daily", "monthly", "grey", "هازل", "يومية" find nothing → R4-A-11 |
| 00:05 | NOTE | Real cold start: launch screen right in light and dark. With the API paused it holds ~30 s → R4-A-01 |
| 00:12 | BUG | Use my location, then the Al Wakrah address: PRZ-26-DFY85B carries the West Bay pin → R4-A-02 |
| 00:13 | NOTE | Staff pack, ship and deliver; the promised date (14 Dec) is shown; COD fee line QAR 10 |
| 00:17 | NOTE | Return on a COD order: wrong IBAN and empty name are refused inline; collection day shown; staff receive and refund 135 → processing, bank details kept |
| 00:20 | BUG | Light walk: product page "card, Apple Pay, Google Pay" on iPhone → R4-A-17; caption on badge → R4-A-07 |
| 00:23 | BUG | Light walk done: 42 screens, 0 layout errors; unnamed fields on 5 screens → R4-A-04 |
| 00:23 | NOTE | API: R3-A-02, -03, -10, -13 fixed |
| 00:24 | BUG | Expired token: the API message is a Python repr → R4-A-06 |
| 00:25 | NOTE | Paused (usage limit); the Mac restarted |
| 09:29 | NOTE | API B restarted on 8003; harness, sessions and drivers re-created |
| 09:42 | NOTE | Dark walk EN: 30 screens, 0 layout errors. Caption on NEW SHADE again → R4-A-07 |
| 09:45 | NOTE | Arabic, location in Dubai: refused, nothing pinned. API frozen during the lookup: 31 s spinner, then "pinned" |
| 09:46 | BUG | Then Al Wakrah picked: PRZ-26-MZ2HDH carries the pin → R4-A-02 (second) |
| 09:49 | BUG | Top-up "٧٥٫٥", "75,5", "1,000", empty → button "ADD QAR 100 BY CARD" → R4-A-03 |
| 09:51 | NOTE | Below the minimum refused with a reason; 200 by card with the app in the background on the card page: paid, wallet 15 → 215 |
| 09:59 | BUG | API: an expired access token gives the raw `ErrorDetail` message again → R4-A-06 |
| 10:01 | NOTE | R3-A-01 fixed (order number kept apart from the account's); R3-A-12 fixed; R3-A-17 messages right in EN and AR |
| 10:05 | BUG | Card declined → "Pay on delivery instead" with limit 125, fee 10, order 119 → refused at checkout → R4-A-05 (PRZ-26-8HCRVG, U89Q97) |
| 10:05 | BUG | Refused payment page says "ORDER CONFIRMED" and the failure twice → R4-A-09 |
| 10:06 | NOTE | Paid by card, then cancelled: "QAR 119 being refunded to how you paid". Fine |
| 10:07 | BUG | Wallet covers the order: "Your gift card covers this order" → R4-A-08. Cancelled: no wallet line → R4-A-20 |
| 10:14 | NOTE | API frozen 40 s as Place order is tapped: one order (PRZ-26-8JMJ7N: 201, 409 in progress, 200 replay). R3-A-04 fixed |
| 10:16 | BUG | Gift card send day refused: "highlighted fields" with nothing highlighted → R4-A-15 |
| 10:19 | NOTE | Home sections reordered (Bestsellers first) and resume after 1 min: no error, new order shown. R3-A-05/06 fixed |
| 10:21 | NOTE | Try-on opens on the shade; its Add to cart lands on the product with the power picker; Close works. WhatsApp offers switch saved |
| 10:29 | BUG | SE Arabic XXXL: colour families overflow by 15 px (2 runs) → R4-A-10 |
| 10:31 | BUG | Reinstall: welcome slides, but already signed in (`/store/me` 200) → R4-A-12 |
| 10:31 | NOTE | Stalled cold start, timed shots 3 s → 40 s: launch screen until ~30 s → R4-A-01 (second) |
| 10:35 | NOTE | Android launch screen: wordmark whole (no circle crop), white in light, black in dark |
| 10:35 | BUG | Android with the API paused: launch screen still at 5 s → R4-A-01 (third) |
| 10:36 | BUG | Android tree: tab buttons not clickable → R4-A-14; hero one node → R4-A-21; checkout fields nameless → R4-A-04 |
| 10:39 | BUG | Android location refused twice: only "We couldn't get your location" → R4-A-13. Granted in Settings: works |
| 10:40 | NOTE | Android checkout: Card, Google Pay, Cash (no Apple Pay). Wallet covers: "gift card covers" → R4-A-08 (second) |
| 10:41 | BUG | Android payment page can't load (cleartext, test wiring): raw WebView error → R4-A-18. Back → order page; Pay now after ~1 min offered. Fine |
| 10:43 | NOTE | Every setting I changed reset to its default |
| 10:45 | BUG | App: sessions ended elsewhere + expired token, tap + in the bag → raw toast, bag empty → R4-A-06 (second) |
| 10:56 | NOTE | Second app runs for R4-A-03 and R4-A-17 (top-ups switched on for 2 minutes, then reset) |

## Findings

### R4-A-01: When the API is slow or stalled, every cold start stays on the launch screen for about 30 seconds
- **Severity:** major. This is the first thing a shopper on a weak mobile signal or a captive Wi-Fi sees, and it
  happens every time she opens the app, not only the first time. **Area:** app start, iOS and Android.
- **Steps:**
  1. Have the app installed (signed in or not).
  2. Make the network reach the phone while the API doesn't answer. Here I paused API B; for a shopper it would be a
     bad signal or a stuck server.
  3. Cold-start the app.
- **Expected:** the app opens in a second or two on what it already has (the stored settings and words). It shows
  Home or an "offline / try again" state, and catches up in the background.
- **Actual:**
  - The launch screen stays up for about 30 s, and Home skeletons appear at about 33 s.
  - The driver measured `start()` at 30,024 ms with the API paused, against 150–200 ms normally.
  - On Android the release build still shows the launch screen at 5 s, in light and in dark.
- **Evidence:**
  - `shots/stalled-launch-3s.png`, `-10s`, `-20s`, `-29s`, `-33s`, `-40s`, and `sheet-stalled.png`
  - `shots/android-launch-night-no-5s.png`, `android-launch-night-yes-5s.png`
  - `ctl.log` 10:31 and 10:35 (API paused/resumed)
- **Reproduced:** three times: a driver run before the restart, a standalone iOS build, and the Android release build.
- **Cause:** `lib/main.dart:65-77`: `start()` awaits `ConfigService().init()` before `runApp`, and that awaits
  `Future.wait([refresh(), _firstOpen()])` (`services/config_service.dart:34`). The client timeout is 30 s
  (`services/api_service.dart:63`). Auth, shop and cart start only after that.
- **Fix:** start on the cached config and refresh it in the background, re-checking the minimum version when the
  answer arrives. Or give the first config call a short timeout (3–5 s) and carry on with the cache.
- **Website:** not applicable.

### R4-A-02: The "Use my location" pin is kept after choosing another saved address
- **Severity:** major. The driver's Google Maps link points to the wrong place, possibly in another town. **Area:**
  checkout, app and website.
- **Steps:**
  1. Signed in, with two saved addresses (West Bay; Al Wakrah).
  2. Open checkout.
  3. Tap **Use my location** while in West Bay. The app says "Filled from your location…".
  4. Pick the Al Wakrah address from the saved-address list.
  5. Place the order.
- **Expected:** choosing another address (or typing over the address) clears the pin and the note, or asks whether
  the pin still applies.
- **Actual:** the order is addressed to Al Wakrah but carries the pin from step 3.
  - **PRZ-26-DFY85B** (English): Al Wakrah, zone 90, with pin 25.321500, 51.531000 (West Bay).
  - **PRZ-26-MZ2HDH** (Arabic): the API was frozen during the lookup and the note said "تم تحديد الموقع للمندوب".
    After picking Al Wakrah, the order went out with pin 25.286000, 51.520000.
  - Staff Deliveries builds the driver's link from that pin (`primzee-api/administration/deliveries.py:94-103`).
  - Typing a new address by hand doesn't clear the pin either.
- **Evidence:**
  - `shots/loc-ar-01-dubai.png` … `loc-ar-05-placed.png`, `sheet-loc-ar.png`
  - `logs/loc-ar.log` 09:45:51 ("after picking: city=Al Wakrah … pin=(25.286000, 51.520000)")
  - `ctl.log` 09:46:11 (the order address row)
- **Reproduced:** twice (two orders, English and Arabic).
- **Cause:** `presentation/checkout/controller/checkout_controller.dart:108-121`. `useAddress` copies the fields but
  never clears `pin` or `locationNote`. The pin is sent at `:313`.
- **Fix:** clear `pin` and `locationNote` in `useAddress`, and when the street, zone or building is edited after a
  lookup.
- **Website:** yes, filed as R4-W-04 (`Checkout.tsx`).

### R4-A-03: The wallet top-up amount the shopper typed is silently replaced by the first preset (QAR 100)
- **Severity:** major (the card is charged a different amount from the one typed). Card top-ups are off by default,
  so this matters once the owner switches them on. **Area:** Account › Wallet › Add money.
- **Steps:**
  1. Admin: card top-ups on.
  2. Open Wallet › Add money › "Or enter an amount".
  3. Type 75.5 on the Arabic keyboard (`٧٥٫٥`), or `75,5`, or `1,000`.
- **Expected:** the amount is understood (75.5, 1,000), or the button is disabled with "Type an amount like 75.5".
  The shopper is never charged a different amount.
- **Actual:**
  - All three inputs select the QAR 100 chip, and the button reads **"ADD QAR 100 BY CARD"**. An empty field does
    the same.
  - `٧٥` alone works (75).
  - `75.555` shows "ADD QAR 75.56 BY CARD", and the API then refuses it in Django's words (R4-A-19).
  - So the Arabic decimal sign, the usual way to type a decimal on an Arabic keyboard, charges 100 for 75.5, and
    "1,000" charges 100.
- **Evidence:**
  - `shots/pay-topup-en-arabic-decimal.png`, `shots/repro-thousand.png`
  - `logs/pay-topup.log` 09:49:16–09:49:36, `logs/repro.log` 10:56:05–10:56:12
- **Reproduced:** twice (two runs, 09:49 and 10:56).
- **Cause:** `presentation/account/screen/wallet_screen.dart:111`:
  `onChanged: (v) => controller.topUpAmount.value = num.tryParse(v) ?? presets.firstOrNull`.
  `utils/latin_digits.dart` converts Arabic-Indic digits only, not `٫` (U+066B), `٬` or `,`.
- **Fix:** read `٫` and `,` before the last 1–2 digits as the decimal point, and drop thousands separators. On
  anything unreadable, set no amount and disable the button with a message. The website already disables it.
- **Website:** no. `Wallet.tsx:319-330` uses a number input; an unreadable value gives 0 and a disabled button.

### R4-A-04: Form fields have no spoken name
- **Severity:** major (accessibility). A VoiceOver or TalkBack user hears "Doha, text field" or nothing at all, and
  can't tell City from Zone, Street from Building, or the top-up amount from the gift card recipient. **Area:** every
  form that uses `LabeledField`: checkout, wallet, gift cards, profile, track.
- **Steps:** read the semantics tree (iOS) or the `uiautomator` tree (Android) on checkout, Wallet › Add money, Gift
  cards, Profile and Track.
- **Expected:** each field is read as "City, text field, Doha".
- **Actual:**
  - **iOS:** fields carry only their value ("Doha", "66", "850") or are UNLABELLED when empty. This shows on 5
    screens in the light walk and again in the dark walk.
  - **Android:** the checkout `EditText`s have an empty hint and an empty content description, and the code field's
    hint is "••••••".
  - **Checkboxes on iOS:** each one also has an unlabelled 40 × 40 duplicate node.
  - **Sign-in:** the phone field is fine, because its label is merged into the hint.
- **Evidence:**
  - `logs/walk-dark.log` (A11Y lines for checkout, wallet and gift cards), `shots/android-checkout.png`
  - The Android dump at 10:38 was read live and not kept.
- **Reproduced:** iOS light walk, iOS dark walk, Android.
- **Cause:** `lib/widgets/labeled_field.dart` draws the label as a separate `Text` above the field. The `TextField`
  gets no `labelText` or `Semantics(label:)`, so the two are never tied together.
- **Fix:** give the field `Semantics(label: label, textField: true)` (or a hidden `labelText`), and exclude the
  visual label from semantics.
- **Website:** not checked in this round.

### R4-A-05: "Pay on delivery instead" is offered when the COD fee takes the order over the cash limit
- **Severity:** minor. **Area:** order page after a refused card, app and website.
- **Setup:** COD limit QAR 125, COD fee QAR 10. The order is 1 box at QAR 119 with free delivery, paid by card.
- **Steps:**
  1. Decline on the payment page.
  2. The order page offers **Pay on delivery instead**. Tap it.
- **Expected:** not offered when a cash order would be refused (119 + 10 = 129 > 125). If it is offered, the
  message should name the fee.
- **Actual:** checkout opens with cash chosen and refuses it: "Cash on delivery is for orders up to QAR 125, delivery
  included. Pay by card instead." The shopper sees an order of QAR 119 and a limit of 125, and nothing explains the
  refusal.
- **Evidence:**
  - `shots/pay-card-en-declined.png`, `pay-card-en-cod-instead.png`, `sheet-card.png`
  - `logs/pay-card2.log` 10:05:28–10:05:39 (`canPayCash=true total=119.000` → `codAvailable=false … due=129.000`)
- **Reproduced:** twice (PRZ-26-8HCRVG and PRZ-26-U89Q97).
- **Cause:**
  - App: `presentation/order/controller/order_controller.dart:111-116`. `canPayCash` compares the order total
    without the fee, and app-config doesn't send `cod_fee_amount`.
  - API: `shopping/pricing.py:252-256` counts the fee (rightly), and its message (`:261`) says "delivery included"
    but not the fee.
- **Fix:** send `cod_fee_amount` in app-config and add it in `canPayCash`. Make the message "…including delivery and
  the QAR 10 cash fee".
- **Website:** yes, `OrderView.tsx:482` makes the same check.

### R4-A-06: Session ended while the app is open: a raw Python error toast, then a silent sign-out
- **Severity:** minor. **Area:** API error envelope and app session renewal.
- **Steps:**
  1. Signed in on the phone.
  2. The session ends elsewhere ("Sign out everywhere" on another device, or staff end it), and the 15-minute access
     token runs out.
  3. In the app, tap + on a bag line (any signed-in action).
- **Expected:** "You've been signed out. Sign in again to see your bag." The bag is kept or explained.
- **Actual:**
  - The toast reads `{'detail': ErrorDetail(string='Given token not valid for any token type', code='token_not_valid'), 'code': ErrorDetail(...), 'messages': [{'token_class': ErrorDetail(string='AccessToken', …`.
  - The app signs out without a word, and the bag says "Your bag is empty."
  - Through the API, an expired or invalid token returns the same text in `error.message`.
- **Evidence:** `shots/expired-plus-tapped.png`, `expired-bag.png`; `logs/expired2.log` 10:45:54.
- **Reproduced:** app run at 10:45; API at 00:24 and 09:59.
- **Cause:**
  - API: `primzee-api/core/errors.py:80-83`. For `InvalidToken`, `get_codes()` is a dict, so the message falls back
    to `str(exc.detail)`.
  - App: `services/api_service.dart:94-104` renews once, then throws the original 401. `services/cart_service.dart:119`
    shows `e.message` as it is.
- **Fix:**
  - API: map `token_not_valid` / `not_authenticated` to a plain message.
  - App: on a failed renewal, show "You've been signed out" once, and keep the guest bag.
- **Website:** gets the same API message (not checked in a browser).

### R4-A-07: Product photo: the "Worn on dark brown eyes" caption collides with the badge
- **Severity:** minor (visual, on the first photo of every badged product). **Area:** product gallery.
- **Steps:** open a product with a badge, for example Olive Story ("NEW SHADE"), a "MOST LOVED" product, or any
  product in Arabic ("جديد").
- **Expected:** the caption and the badge sit apart.
- **Actual:** both are drawn in the bottom-end corner of the worn photo and overlap. Seen in English dark, English
  light and Arabic.
- **Evidence:** `crop-product-caption.png`, `shots/walk-dark-en-07-product.png`, `shots/walk-dark-ar-07-product.png`.
- **Reproduced:** three walks.
- **Cause:** `lib/widgets/product_gallery.dart`. The caption is at `:29-31` (`end: 12, bottom: 40`) and the badge at
  `:120-122` (`end: 20`, near the same bottom).
- **Fix:** move the badge to the top (as the website does) or the caption to the start side.
- **Website:** no. The caption is at the bottom and the tag at the top (`.shot__caption` / `.pdp__tag`).

### R4-A-08: "Your gift card covers this order" when the wallet pays it all
- **Severity:** minor (the shopper is told something false about her money). **Area:** checkout.
- **Steps:** have a wallet balance at or above the total, tick "Pay with my wallet", and use no gift card.
- **Expected:** "Your wallet covers this order: nothing more to pay."
- **Actual:** "Your gift card covers this order: nothing more to pay." Seen in English and Arabic, on iOS and Android.
- **Evidence:** `shots/pay-wallet-en-checkout-wallet.png`, `shots/android-covered-note.png`, `sheet-wallet.png`.
- **Reproduced:** twice (iOS, Android).
- **Cause:** `presentation/checkout/screen/checkout_screen.dart:440-441` shows `checkout.coveredNote`
  (`assets/words/en.json:455`) for any stored value.
- **Fix:** choose the words by what covers the order: the wallet, a gift card, or both.
- **Website:** yes, filed as R4-W-19.

### R4-A-09: "ORDER CONFIRMED · Thank you" on a refused payment, an unpaid order and a cancelled one
- **Severity:** minor. **Area:** order page reached right after checkout (`fresh`).
- **Steps:** a) decline on the card page; b) close the card page without paying; c) cancel the order from the page
  you land on.
- **Expected:** the heading follows the state, for example "Payment not taken", "Waiting for payment" or "Order
  cancelled".
- **Actual:**
  - The eyebrow says "ORDER CONFIRMED" and "Thank you" in all three cases.
  - After the cancel there is also a tick and "We've received your order".
  - On a refused payment, the failure sentence appears twice.
- **Evidence:** `shots/pay-card-en-declined.png`, `pay-card-en-declined-2.png`, `pay-card-en-card-refund.png`.
- **Reproduced:** PRZ-26-44ALPC, PRZ-26-U89Q97 (refused); PRZ-26-2YGWYE, PRZ-26-HKLHDL (cancelled).
- **Cause:** `presentation/order/screen/order_screen.dart:57` uses `t('order.confirmed')` whenever `fresh`. The
  badge logic is at `:46-55`, and the failure text is at both `:64-66` and `:142-143`.
- **Fix:** derive the eyebrow, tick and sentence from `order_status` / `payment_status`, and show the failure once.
- **Website:** the eyebrow, yes (`OrderView.tsx:236`).

### R4-A-10: Arabic with the biggest text on the iPhone SE: the colour-family tiles overflow
- **Severity:** minor (layout; R3-A-14 is only partly fixed). **Area:** Home.
- **Steps:** iPhone SE, Arabic, Settings › Accessibility › Larger Text at maximum, then Home and scroll to the colour
  families.
- **Expected:** the tiles grow, or the label wraps or shrinks.
- **Actual:** "A RenderFlex overflowed by 15 pixels on the bottom", with the family names clipped under the striped
  overflow band. The other 29 screens and the welcome slides were clean. The tab bar labels now shrink and fit,
  though they are tight.
- **Evidence:** `crop-families.png`, `se-home.png`, `sheet-se-1.png`, `sheet-se-2.png`; `logs/se-ar-big.log`,
  `logs/se-ar-home.log` 10:29:24.
- **Reproduced:** two runs.
- **Cause:** `lib/widgets/colour_families.dart:56`: a `Column` in a fixed-width (148) tile inside a fixed-height
  strip.
- **Fix:** let the strip's height follow the text scale, or cap the scale for this label.
- **Website:** not applicable.

### R4-A-11: Search finds nothing for wear type, "grey" or common Arabic colour words
- **Severity:** minor (lost sales; "searches that found nothing" is a new owner metric). **Area:** API search, app
  and website.
- **Steps:** in Shop, search for "daily", "monthly", "monthly lenses", "grey", "هازل", "يومية", "يومي" or "شهري".
- **Expected:** daily and monthly lenses, grey shades and hazel shades.
- **Actual:** 0 results for each. The catalogue does have:
  - daily lenses (One Day Colour) and monthly ones
  - grey shades ("Silver Gray", "Graphite Gray"…)
  - hazel shades

  For comparison, "gray" finds 2, "hazel" 2 and "عسلي" 4. The Arabic normalisation from R3-PM-10 works: أخضر = اخضر,
  رماديه = رمادي, بنية → بني.
- **Evidence:** API probes at 00:04 and 10:58 gave the same counts.
- **Reproduced:** twice (API).
- **Cause:** `primzee-api/catalog/models.py:161-170`: `search_vector` covers the name and short description only.
  `catalog/services.py:107-119` adds the colour option labels. Wear type is not indexed, and there are no synonyms
  (grey/gray, هازل/عسلي).
- **Fix:** add the wear-type label (EN and AR) to the vector, and a small synonym list.
- **Website:** yes (same API).

### R4-A-12: iOS: reinstalling the app keeps the shopper signed in while showing the first-open welcome
- **Severity:** minor (privacy). Someone who deletes the app expects to be signed out. A phone handed to a relative
  after deleting the app opens on her wallet, addresses and prescriptions. **Area:** auth storage, iOS.
- **Steps:**
  1. Sign in.
  2. Delete the app, then install it again.
  3. Open it.
- **Expected:** a fresh install starts signed out.
- **Actual:** the welcome slides show, as on a new install, but the first API call `GET /store/me` returns 200, and
  Account says "Welcome back, R4 Noor".
- **Evidence:** `shots/keychain-reinstall-9s.png`; `logs/api.log` (10:31 `/store/me` 200).
- **Reproduced:** twice (before the restart, and at 10:31).
- **Cause:** tokens are kept in `flutter_secure_storage`, which is the iOS Keychain and survives an uninstall. The
  first-open flag is kept in GetStorage, which is deleted with the app.
- **Fix:** on first open (no GetStorage flag), clear secure storage before reading the tokens.
- **Website:** not applicable.

### R4-A-13: Android: after two refusals, "Use my location" can only say it failed
- **Severity:** minor. **Area:** checkout, location permission.
- **Steps:**
  1. Android checkout: tap Use my location and choose "Don't allow".
  2. Tap it again and choose "Don't allow" again. Android now stops asking.
  3. Tap it a third time.
- **Expected:** "Location is off for PRIMZEE" with an **Open settings** button.
- **Actual:** "We couldn't get your location. Type the address instead." This is the same message as a GPS timeout,
  with no way forward. After granting the permission in Settings it works ("Filled from your location…").
- **Evidence:** `shots/android-loc-prompt1.png`, `android-loc-denied1.png`, `android-loc-denied-forever.png`,
  `android-loc-granted.png`.
- **Reproduced:** seen once on Android; the code path confirms it. Not repeated because the emulator was shut down.
  Not run on iOS, where a single "Don't Allow" is already final.
- **Cause:** `checkout_controller.dart:179-182` treats `deniedForever` like any failure.
- **Fix:** on `deniedForever`, show its own message and `Geolocator.openAppSettings()`.
- **Website:** not applicable.

### R4-A-14: The tab bar buttons expose no tap action to assistive tech
- **Severity:** minor (accessibility). **Area:** main tab bar.
- **Actual:**
  - Android `uiautomator`: Home, Shop, Try on, Bag and Account are `Button`s with `clickable=false`.
  - iOS semantics: the tab nodes carry a label but no tap action.
  - Whether TalkBack or VoiceOver still falls back to a tap at the centre was not checked by ear.
- **Evidence:** the Android dump at 10:36 (read live) and the iOS walk A11Y lines.
- **Reproduced:** Android and iOS.
- **Cause:** `lib/widgets/app_tab_bar.dart:41-47`. `Semantics(excludeSemantics: true)` wraps the `InkResponse`, so its
  tap action is dropped.
- **Fix:** add `button: true, onTap: …` to that `Semantics`, or drop `excludeSemantics` and label the child.

### R4-A-15: Gift card: a refused send day says "Check the highlighted fields" with nothing highlighted
- **Severity:** polish (R3-A-07 is partly fixed: the form now says something, but not what). **Area:** Gift cards.
- **Steps:** choose a send day the API refuses. Here it was two years ahead. In real life it happens when the phone's
  date is behind Doha's (`payments/store.py:42-45` checks against Doha's today).
- **Actual:** the API returns `send_on: "Choose today or a day within the next year."`. The screen shows only "Some
  details need fixing. Check the highlighted fields." and no field is highlighted.
- **Evidence:** `shots/r3-gift-gift-refused.png`; `logs/r3-gift.log` 10:16:34.
- **Reproduced:** one app run; the code confirms the field has nowhere to show the reason.
- **Cause:** `presentation/gift_cards/screen/gift_cards_screen.dart:183-201`. The date field has no `error` slot,
  unlike the text fields.
- **Fix:** pass `error: controller.errors['send_on']` to that `LabeledField`.

### R4-A-16: Addresses are shown as bare numbers
- **Severity:** polish. **Area:** order page, confirmation, Account › Addresses, checkout's saved-address list.
- **Actual:** "Delivering to: R4 Noor, 12, 850, 66, 3, West Bay, near City Center, Doha" and, in the saved-address
  list, "R4 Noor · 66 · 850 · 12". The shopper can't tell the building from the zone. The website writes "Zone 66,
  Street 850, Building 12".
- **Evidence:** `logs/pay-card2.log`, `logs/r3-slow3.log` (order page words), `logs/walk-dark.log` (address list),
  `shots/walk-dark-en-21-addresses.png`.
- **Cause:** `presentation/order/screen/order_screen.dart:98-110` joins the values without labels.
- **Website:** no, it is labelled (`OrderView.tsx:465-476`).

### R4-A-17: The product page lists "Google Pay" on an iPhone
- **Severity:** polish (PM-08 is fixed at checkout but not here). **Area:** product page, iOS.
- **Actual:** "Secure checkout: card, Apple Pay, Google Pay or cash on delivery". On the same phone, checkout correctly
  offers no Google Pay.
- **Evidence:** `shots/repro-product-pay-line.png`; `logs/repro.log` 10:56:24; light walk (00:20, before the restart).
- **Reproduced:** twice.
- **Cause:** `paymentList` in `lib/.../delivery.dart:53` (used by `product_screen.dart:72`, `pdp.secure`) lists the
  config's methods without the platform filter that checkout uses.
- **Website:** not checked in this round.

### R4-A-18: A payment page that can't load shows Android's raw error page
- **Severity:** polish. **Area:** payment WebView.
- **Steps:** place a card order when the payment page can't load (no signal, gateway down). On this test stack it
  happens every time on Android release, because the page is plain `http`.
- **Actual:** the WebView shows "Webpage not available … net::ERR_CLEARTEXT_NOT_PERMITTED" with the full gateway URL.
  There is no PRIMZEE message and no Try again. Android back returns to the order page, where Pay now works (good).
- **Evidence:** `shots/android-pay-page.png`, `android-after-back.png`, `android-after-back-70s.png`.
- **Reproduced:** once. The trigger here is test wiring; the missing handler is in the code.
- **Cause:** `presentation/payment/screen/payment_screen.dart:63-79`. The `NavigationDelegate` has no
  `onWebResourceError`.
- **Fix:** on a main-frame error, show the app's own "Couldn't open the payment page" with Try again and Back to
  order.

### R4-A-19: Wallet top-up messages
- **Severity:** polish. **Area:** API wording, shown in the app.
- **Actual:**
  - Below the minimum: "Add between QAR 50 and QAR 1000 at a time.", while the note under the field says "From QAR
    50 to QAR 1,000."
  - Three decimals: "Ensure that there are no more than 2 decimal places." (Django's default wording).
- **Evidence:** `logs/pay-topup.log` 09:49:43, `pay-topup2.log` 09:51:07, `shots/pay-topup-en-below-min.png`.
- **Fix:** format the limits with `{:,}`, and give `amount` a `decimal_places` message of its own.

### R4-A-20: A cancelled wallet-paid order doesn't say the money went back to the wallet
- **Severity:** polish. **Area:** order page.
- **Steps:** place an order paid fully by the wallet, then cancel it.
- **Actual:** the wallet is credited (correct), but the order page says nothing about where the QAR 119 went.
  `refunds` is `[]`, because wallet money goes straight back without a refund record.
- **Evidence:** `logs/pay-wallet.log` 10:07:26 (`refunds=[]`); PRZ-26-LKM8AY (in the app), PRZ-26-C2C7LM (same data).
- **Cause:** `primzee-api/orders/services.py:365-395` creates a `Refund` only for card or cash payments. The app's
  refund line (`order_screen.dart:255-260`) reads only `refunds`.
- **Fix:** do what the website does (`OrderView.tsx:404-414`): when `payment_method` is wallet or gift card and the
  order is cancelled, say "QAR 119 is back in your wallet".

### R4-A-21: The Home hero is one long screen-reader element
- **Severity:** polish (accessibility). **Area:** Home.
- **Actual:** Android shows the hero as one clickable, full-screen node of about 300 characters (eyebrow, title,
  text, both buttons, stats); iOS reads it as one element too. I did not check whether TalkBack can still reach "Shop
  all shades" and "Try a shade on" on their own.
- **Fix:** keep the two buttons as separate semantics nodes, and give the decorative stats `excludeSemantics`.

## Other observations (not filed)

- **R4-W-02 probably reaches the app (not run in the app).** When the wallet covers the order, a price change is
  taken from the wallet without a word. The app sends the same `expected_amount_due`
  (`checkout_controller.dart:315`), and with the wallet covering everything that amount is 0 before and after.
- **`requote` has no guard against answers arriving out of order** (`checkout_controller.dart:220-246`). My harness
  made one placement go out with an older total, and the API's `total_changed` check refused it (the safety net
  held). I didn't see it from normal taps.
- The welcome slides use the device language on first open, and the API returns the Arabic titles. My English slides
  in Arabic runs came from my driver switching language after start.
- The try-on page's own button says "Add to cart" (the try-on is a separate product).
- An admin staff call without an `Origin` header gets 403. This was harness wiring, not a bug.

## Round-3 app findings: status

| ID | Round-3 title (short) | Status | How checked |
|---|---|---|---|
| R3-A-01 | Confirming another mobile moves the account | **Fixed** | API: confirming +974 5551 2377 for an order adds it to `order_phones`; the account keeps +974 5551 2345 |
| R3-A-02 | A code that doesn't apply stays stuck | **Fixed** | API: PRIMZEE10 for a returning shopper → 400 with a clear message, nothing left on the cart |
| R3-A-03 | Order placed for the server's bag, not the total on screen | **Fixed** | API: a stale total → 409 `total_changed` "Check the new total" (except when the wallet covers it all: see R4-W-02) |
| R3-A-04 | Slow API at Place order: failure shown, order placed | **Fixed** | App: API frozen 40 s at the tap → one order (PRZ-26-8JMJ7N), retry replayed |
| R3-A-05 | Home top bar breaks with another section first | **Fixed** | App: Bestsellers first, no error |
| R3-A-06 | Open app never picks up Admin changes | **Fixed** | App: resume after more than 1 min redraws Home with the new section order |
| R3-A-07 | Refused gift card purchase says nothing | **Partly** | Generic message shows, but the field's reason is lost: R4-A-15 |
| R3-A-08 | Admin price ≥ "was" price → "Something went wrong" | **Fixed** | Staff API: 400 `price_above_compare_at` with a message |
| R3-A-09 | "Unlocked free delivery" ignoring the promo | **Fixed (code)** | `bag_screen.dart:112` passes subtotal − coupon discount; no threshold configured to run it |
| R3-A-10 | "Add QAR 82 more" while delivery is already free | **Fixed** | API: no nudge while Standard is free |
| R3-A-11 | Announcement strip never shows | **Fixed** | App: strip shown on Home |
| R3-A-12 | Admin orders: no channel, payments without amounts | **Fixed** | Staff API: `channel: app`, payment amounts present |
| R3-A-13 | COD fee charged when wallet/gift card pays everything | **Fixed** | API: wallet covers → `cod_fee 0`; part wallet → fee 10 on the rest |
| R3-A-14 | Arabic + biggest text on the SE: overflows | **Partly** | Tab bar fixed; colour families still overflow: R4-A-10 |
| R3-A-15 | Tracking steps with a date and no words | **Fixed** | App: every step named (Preparing, Packed, On its way, Delivered) |
| R3-A-16 | Update screen: no way out | **Fixed** | App: minimum 9.0.0 → Update screen; staff set 1.0.0 → Try again → Home |
| R3-A-17 | "Already being packed" for cancelled/shipped/delivered | **Fixed** | API: "already cancelled", "has been delivered", in EN and AR (feminine) |
| R3-A-18 | Masculine Arabic in shared strings | **Fixed** | `ar.json` has both strings in the feminine; no masculine imperatives found in a scan |
| R3-A-19 | Quote's points or wallet problem never shown | **Fixed** | App: the wallet-minimum note shows under the checkbox |

**Round-3 PM items that reach the app:**

| ID | Status in the app |
|---|---|
| PM-03 WhatsApp help | Fixed: product page, order page and Help |
| PM-06 COD refunds by bank | Fixed: name and IBAN checked inline; staff refund keeps them |
| PM-08 Wallet rows per device | Fixed at checkout (iOS: no Google Pay; Android: no Apple Pay). The product page still lists Google Pay on iPhone: R4-A-17 |
| PM-09 WhatsApp consent | Fixed: separate switch in Profile, off by default, saved |
| PM-10 Arabic search | Fixed for spelling; wear type and synonyms still missing: R4-A-11 |
| PM-11 Collection day | Fixed: shown on the order |
| PM-12 Dark-eyed caption | Present; collides with the badge: R4-A-07 |
| PM-15 Promise copy | Fixed: "Same-day in Doha (QAR 35) if you order before 11:00" |
| PM-17 COD after a refused card | Fixed; edge with the COD fee: R4-A-05 |
| PM-18 Arrives-by date | Fixed: promised date on the order page |

## What worked

- **Welcome slides:**
  - Shown on first open only. Next, swipe, back, Skip and Start shopping all work.
  - Back on Home doesn't return to the slides.
  - A slide without a picture is skipped, and one with a broken picture still shows its title.
  - With staff switching all slides off, the phone is marked welcomed and never sees later slides.
  - If the first open fails while the API is stalled, it tries again on the next open.
- **Launch screen:**
  - iOS: right in light and dark.
  - Android 17: wordmark whole (no circle crop), white in light and black in dark, status bar icons readable.
- **Appearance:**
  - Light (42 screens) and dark (30 screens) walks had no layout errors.
  - Switching appearance with the filters sheet or checkout open redraws cleanly.
- **Use my location:**
  - Dubai is refused in Arabic and nothing is pinned.
  - With the API frozen, it gives up after 31 s and keeps the pin with an honest note.
  - On Android, the permission prompt and grant flow work.
- **Wallet:**
  - The minimum note shows under the checkbox.
  - A top-up below the minimum is refused with a reason.
  - A top-up of 200 by card, with the app in the background on the card page, came back to the same page, was paid,
    and the balance went 15 → 215.
  - The 2% bonus is held for 30 days as designed.
- **Card payments:**
  - Declined → order page with "Try paying again".
  - Paid → cancel → "QAR 119 being refunded to how you paid" (refund record 119 requested).
  - Android back on the card page → order page; Pay now offered a minute later.
- **COD fee:** the QAR 10 line on checkout and the order matches the order's `cod_fee_amount`.
- **Promised date:** 14 Dec on PRZ-26-DFY85B.
- **Return with bank details:**
  - Wrong IBAN and empty name are refused inline, and the collection day is shown.
  - Staff collect and refund 135 by bank, kept as "processing" with the details.
- **Place order with a frozen API:** exactly one order; the in-progress retry gets 409, then a replay.
- **Try-on:**
  - Opens on the chosen shade.
  - Its Add to cart lands on the product with the power picker open, and Close returns to Home.
- **WhatsApp offers switch:** saves and reads back.
- **Android tree:** checkboxes and radio buttons are named. Sign-in accepts "00974 5551 2345".

## Not covered, and why

- **Listening with VoiceOver or TalkBack:** only the semantics and `uiautomator` trees were read. No time to do it by
  ear; R4-A-04, -14 and -21 should be confirmed that way.
- **Android payment page and try-on:** the release WebView blocks cleartext `http` on this test stack. The card flow
  on Android was checked up to the page, and from the back button onwards.
- **Android dark walk, Android big text, Android Arabic:** time. Only the launch screen was checked in dark.
- **Admin B screens after the restart:** Admin actions went through the staff API, so no Admin screen was re-checked
  in this round.
- **Gift card purchase payment, partial delivery, points with a promo, Pay now after the payment hold expired,
  killing the app mid-payment, airplane mode on a device:** time.
- **The wallet bonus actually being credited:** it is held for 30 days.
- **R4-W-02 in the app:** shared by code reading, not run.
- **Real phones:** none used, by rule.

## Questions for the owner (not bugs)

1. **Slow start (R4-A-01):** may the app open on the settings it saved last time and refresh them in the background?
   The minimum-version check would then apply a moment later instead of before the first screen.
2. **Reinstall (R4-A-12):** should deleting the app sign the shopper out? That is the usual expectation, and it is
   what Android does.
3. **COD limit and fee (R4-A-05):** the limit counts the QAR 10 fee. Should the message say so, or should the limit
   apply before the fee?

## Clean-up done

- **Settings:** every setting I changed was reset to its default with `DELETE /api/v1/admin/settings/{key}`:
  `cod_max_order_amount`, `cod_fee_amount`, `wallet_min_use`, `wallet_top_ups_enabled`, `wallet_bonus_percent`,
  `support_whatsapp`, `home_sections` and `min_app_versions`. Those defaults are the values the freshly seeded database
  had at 23:50. Card top-ups were switched on again for 2 minutes at 10:56 and reset.
- **Banners:** the two test welcome slides (ids 11, 12) are deleted, and slides 8–10 are back on.
- **Sessions:** every `user_sessions` row in `primzee_qa_app` is deleted (all were created in this round, for staff
  user 2 and shoppers 4 and 5).
- **Data left in `primzee_qa_app`** (test data, kept as evidence):
  - PRZ-26-DFY85B: returned; refund 135 by bank, processing, RET-26-GZ2JXX.
  - Payment failed: PRZ-26-44ALPC, 8HCRVG, U89Q97.
  - Cancelled: PRZ-26-MZ2HDH, 2YGWYE (card refund 119 requested), LKM8AY and C2C7LM (wallet, credited back), 8X9GUM,
    8JMJ7N, HKLHDL.
  - "R4 Noor" (user 4): wallet QAR 215, including a QAR 200 test top-up; order number +974 5551 2377 added by the
    R3-A-01 check.
  - "R4 Probe" (user 5): wallet QAR 300 test credit.
- **Devices:**
  - iPhone 17 Pro simulator (booted by me): app uninstalled, privacy and keychain reset, appearance light, shut down.
  - iPhone SE simulator (booted by me): app uninstalled, text size back to Large, appearance light, shut down.
  - Android emulator (booted by me): app uninstalled, the two storage-threshold settings deleted, night mode off, the
    `uiautomator` dump file removed, emulator shut down.
  - The owner's iPhone was never used.
- **Servers:** API B (8003) and the control server stopped. Admin B (5175) did not come back after the Mac restart.
- **Files:** the scratchpad copy of the app, the `r4_*.dart` drivers, the scripts, the standalone builds and the
  session files are deleted, and tokens are scrubbed from the kept logs. `primzee-app` has no changes; the only new
  repo file from this round is this report.
