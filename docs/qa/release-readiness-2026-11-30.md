# PRIMZEE go/no-go — shopper app + website, 2026-11-30

**Release candidate:** branch `feat/shopper-app` (uncommitted): the Flutter shopper app (first release), plus website
and API changes made with it (WhatsApp check before every order, family caption, Arabic for new API messages).
**Decision owner:** the owner. **Prepared by:** Claude, from the evidence below.

## Verdict

| Release | Verdict | Why |
|---|---|---|
| Merge to `main` (after review) | **GO, once CI is green** | All local checks pass, including 22 website browser tests; CI has not run yet (nothing committed) |
| Internal testing (owner's phone, TestFlight) | **GO** | Release build runs on the owner's iPhone against the local API |
| Public launch (App Store, Play, live website) | **NO-GO** | 4 launch blockers below, all outside the code: real payments, WhatsApp sending, store setup, a staging run |

## Automated checks

| Check | Result | Evidence |
|---|---|---|
| App: format, analyze, unit and widget tests | Pass | `make check`: 0 issues, 43/43 tests |
| App: hands-on run on the Simulator (39 steps, every screen, wrong input and double taps on purpose) | Pass | `make flows`: 39/39 (round 2 added 12) |
| App: screenshot walk (45 screens, signed out, signed in, Arabic) | Pass | `make shots`, reviewed screen by screen |
| App: small phone (320 wide), text 130 %, Arabic, odd API data | Pass | `test/edges_test.dart` |
| API: full test suite | Pass | 321 passed (adds: no return offered once every box is on one) |
| API: lint, types, migrations, OpenAPI schema, Arabic | Pass | ruff, mypy, `makemigrations --check`, schema regenerated, 602/602 translated |
| Website: types, lint, formatting | Pass | `tsc`, eslint, prettier |
| Website: browser tests (Playwright) | Pass (4 of 8 files, 2026-12-01) | checkout, edges, orders, wallet: 22/22 on the test stack, including Pay now, quick clicks on + and a guest's checkout kept. catalog, content, delivery are wired to port 8000 (the owner's data), so they run in CI only |
| **CI on GitHub** | **Not run** | Nothing committed yet |
| Security: known vulnerabilities | Pass | npm audit (web, admin): 0; pip-audit (API): 0; Flutter: none retracted |
| Accessibility | Partial | Contrast checked (text 7–12:1, sale price 9.5:1, toast link 9:1); labels on icon buttons; **no full VoiceOver/TalkBack pass** |
| Performance | Partial | Release build on iPhone 16 Pro; blur only on floating bars; **not profiled** |

## Launch blockers (public)

1. **Payments are the fake gateway.** Card, Apple Pay and Google Pay need the real gateway connected and tested.
2. **WhatsApp sending isn't connected.** With "Confirm the mobile number by WhatsApp before every order" on (the
   default), no real shopper can order until WhatsApp Business and its approved code template are live.
3. **Stores aren't set up.** App icon and splash artwork, Apple Developer and Play accounts, Google/Apple sign-in IDs,
   store listings, privacy labels.
4. ~~Website money bug~~ — fixed: "pay on delivery" now leaves out the wallet part too.
5. **No staging run.** Nothing has run on a production-like server yet: smoke tests, rollback plan and monitoring
   (Sentry) are not exercised.

## Known gaps (not blockers)

- ~~No undo / no address confirmation / Arabic-Indic digits accepted as-is~~ — fixed in app, website and API.
- ~~Closed card page left the order unpayable; quick taps on + lost; a guest's checkout emptied on stepping back; no Add to calendar in the app~~ — fixed 2026-12-01 (QA log R2-14 to R2-17).
- Deferred features: Connect Google/Apple, checkout location pin, wallet above the WhatsApp step-up, push
  notifications, links into the app.

## Before public launch

1. Commit, open the PR, get CI green (API, web incl. Playwright, admin, app).
2. Connect the real gateway and WhatsApp; run the 27-step hands-on run and the website browser tests on staging.
3. Smoke suite on staging and then production (under 5 minutes): app opens, shop loads, product loads, add to bag,
   checkout with the WhatsApp code, card payment in the gateway's test mode, order page.
4. Release in stages: TestFlight / Play internal → 10 % → 100 %, watching crashes and checkout errors at each step.
5. Roll back if the crash rate passes 0.5 %, or checkout errors double the baseline, in the first hour.
