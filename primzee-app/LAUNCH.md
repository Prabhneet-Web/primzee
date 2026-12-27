# Launch checklist: PRIMZEE app

Every step from here to the app being live on Google Play and the App Store, in order. Steps marked **(you)** are the owner's; **(Claude)** steps follow once the one before is done.

App ID (final, never changes): `com.primzee.app` on both stores.

---

## 1 · What only you can provide (you)

- [ ] **App icon:** a 1024 × 1024 PNG with no transparency. The wordmark launch screen is already in place.
- [ ] **Apple Developer account** (paid) and **App Store Connect**: create the app record with bundle ID `com.primzee.app`.
- [ ] **Google Play Console**: create the app `com.primzee.app`.
- [ ] **Codemagic** access to the GitHub repo.
- [ ] **Google sign-in:** iOS and Android OAuth client IDs. **Apple sign-in:** enable it on the App ID. Add the IDs to the API's `GOOGLE_CLIENT_IDS` / `APPLE_CLIENT_IDS`.
- [ ] **Live addresses:** the API (`https://api.primzee.com`), the website (`https://primzee.com`) and the try-on on your own domain (`https://tryon.primzee.com`).
- [ ] **The real payment gateway:** card payments in the app open its page. Apple Pay and Google Pay inside the app come after it.

## 2 · App icon, splash and sign-in buttons (Claude)

- [ ] Icon from your artwork, for both platforms. The launch screen already shows the PRIMZEE wordmark (white by day,
  black at night); it changes only if you send splash artwork.
- [ ] Google and Apple buttons on Sign in and in Profile ("Connect"), with the IDs from step 1.

## 3 · Android upload key (you, once; keep it safe forever)

```sh
keytool -genkey -v -keystore primzee-upload.jks -keyalg RSA -keysize 2048 -validity 10000 -alias primzee
```

- [ ] Store the `.jks` and its passwords in your password manager. Losing it means a new app listing.
- [ ] Codemagic → Team → Code signing → Android: upload it as `primzee_upload_keystore`.
- [ ] For a local build only, create `android/key.properties` (never committed):

```
storeFile=/path/to/primzee-upload.jks
storePassword=…
keyAlias=primzee
keyPassword=…
```

## 4 · Codemagic (you, with Claude's help)

- [ ] Environment group `primzee_app`: `API_URL`, `SITE_URL`, `VTO_URL` (the live addresses from step 1).
- [ ] Group `google_play`: `GCLOUD_SERVICE_ACCOUNT_CREDENTIALS` (a Play Console service account with release rights).
- [ ] App Store Connect API key, named `primzee_asc_key`.

## 5 · Store listings, English and Arabic (Claude drafts, you approve)

- [ ] Name, subtitle and short description, plus the full description, keywords and the "what's new" text.
- [ ] Screenshots: iPhone 6.9" and 6.5", and Android phone. Shoot the Home, Shop, product, try-on, bag and order pages in both languages.
- [ ] Privacy policy URL: `https://primzee.com/en/privacy` (and `/ar/privacy`).
- [ ] **App Store privacy answers:** match `ios/Runner/PrivacyInfo.xcprivacy`.
  - Collected for orders: name, phone, email, address and purchases.
  - Anonymous product views for analytics.
  - Nothing is used for tracking.
- [ ] **Google Play data safety:** the same answers. Both include **health** (the prescriptions shoppers save) and
  **user content** (reviews and product questions), linked to the account, for the app to work.
  - **Precise location**, only when the shopper taps Use my location at checkout: it fills the address (looked up
    through our API on OpenStreetMap) and goes with the order as the driver's pin. Linked to the order, never for
    tracking.
  - The camera feed never leaves the phone (the try-on runs on the device).
  - Data is encrypted in transit.
  - Shoppers can delete their account in the app (Profile › Privacy).
- [ ] Content rating questionnaire, the target audience (adults), and support email `care@primzee.com`.
- [ ] Contact lenses are medical devices: keep the in-app medical note. Confirm the MOPH position before launch (open legal item).

## 6 · Before each release (Claude)

- [ ] `make check` is green (format, analyze, tests).
- [ ] Every photo's WebP sizes are ready on the live website (`/_next/image`, quality 65). The app asks for WebP; the
  website's own pages use AVIF, so the first shopper would otherwise wait for each one to be made.
- [ ] Run on a real iPhone and a real Android phone against the staging API:
  - [ ] Try-on: the camera opens, and "Add to cart" lands on a lens's power picker, and puts a frame in one size in the bag.
  - [ ] A card order through the gateway page.
  - [ ] Cash on delivery with the WhatsApp code.
  - [ ] Arabic, right to left.
  - [ ] Signing in and out.

## 7 · Release

- [ ] `make release` bumps the version and runs the checks, then tags `app-vX.Y.Z+N` and pushes. Codemagic then sends the builds to Play closed testing and TestFlight.
- [ ] **(you)** Promote from closed testing / TestFlight to production when happy.

## Later (agreed)

- [ ] Push notifications for order updates: needs a Firebase project. The API already has the `UserDevice` model.
- [ ] Opening the app from links: order messages and reorder links (universal links / app links).
- [ ] Apple Pay and Google Pay inside the app, after the real gateway.
- [ ] Launch settings (card top-ups, wallet bonus and minimum, cash on delivery fee and limit, the WhatsApp check): as listed in `docs/owner-inputs.md` § 8, the one place they are written.
