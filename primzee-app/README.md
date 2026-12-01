# PRIMZEE shopper app

Flutter (iOS and Android) on the PRIMZEE API (`/api/v1`), with everything the website has: browse and filter,
product pages with the power picker, the camera try-on, wishlist and compare, bag and checkout (card through the
payment partner's page, cash on delivery with a WhatsApp check, wallet, points, codes), orders (track, cancel,
return, review, buy again), the account (addresses, wallet, rewards, prescriptions, reminders, reorders, profile,
privacy), gift cards, help pages and contact. English and Arabic (right to left), the website's look.

Written in the GymSensei style: GetX, features in `lib/presentation/<feature>/{binding,controller,model,screen}`,
data in `lib/services`, design tokens in `lib/utils`, shared widgets in `lib/widgets`. One class per file.

- `make run` (iOS Simulator) or `make run-android`, against the API on this Mac. Another API:
  `make run API_URL=https://api.example.com`. The website and try-on addresses are `SITE_URL` and `VTO_URL`
  (`--dart-define`); card payments return to `SITE_URL`, which the API already accepts.
- `make words` copies the shop's English and Arabic words from `primzee-web`. Staff edits in Admin › Site text
  apply to the app too. App-only words: `assets/words/app_en.json`, `app_ar.json`.
- `make check`: format, analyze and tests (CI runs the same).
- Releasing: `make release` (version, checks, tag `app-v…`; Codemagic builds for both stores). Everything still
  to do before the first release is in `LAUNCH.md`.
