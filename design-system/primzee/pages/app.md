# The shopper app

Overrides `MASTER.md` for `primzee-app`. The app has the website's look (2026-12-27); this file says only where it differs, and which pieces to build with. Where it says nothing, the website's phone layout counts.

## What differs from the website
- **Two looks:** night (black, white and plum) and day (the website's own light colours). It follows the phone, or the choice in Account › Appearance. No white cards or sheets at night, no grey cards, no gold.
- **Chosen is white** (black by day): options, tabs, the tab bar. Plum is the accent only. Rows of tabs inside a page have the plum ink stroke under them (`InkTabs`).
- **Getting around:** a bottom tab bar with Try on raised in the middle, instead of the website's menu. The Shop tab is that menu: a pair of eyes for each category, then staff's other links. While one category sells, it is that category's list. On pages over the tabs, the bag button leads back to the bag.
- **Buying:** the buy bar is always in sight on a product page. Phone patterns stay as they are: swipe back, pull to refresh, sheets, haptics.
- **Type:** page titles 32, section titles 30, and never larger than that outside the home opening. Sections stand 40 apart at the most.
- **Frames and lashes** stand on a light plate; at night it is softer and fills only the photo's own place (`PlatePhoto`).
- The launch screen is the wordmark, unchanged.

## Pieces
| For | Use |
|---|---|
| A photo of somebody, or an eye, at one size on one line | `PlacedPhoto` with the points in `assets/words/eyes.json` and `measured.json` |
| A frame or a lash, whole | `PlatePhoto` |
| Any other picture | `NetImage`: asks the website for the size shown, and takes the upload when it doesn't answer |
| Something that opens like an eye | `EyeOpen`, `EyeClipper` |
| Tabs in a page | `InkTabs`, `InkTabs.title`, `InkTabs.toggle` |
| A question or a group that folds | `Fold` |
| While something loads | `Skeleton`, `SkeletonRows`, `GridSkeleton`; a button that waits draws a line (`WaitingLine`) |
| A message | `showToast`, `confirm`, `ask` |
| Money taken off or put in | `signed('−', money(x))`: in Arabic the sign stays before its number |
| Names side by side in the heading or tab font | `strutStyle: context.level(style)`: in Arabic, one-word and two-word names stand on one line |

## Rules
- Times and curves come from `AppMotion`. When the phone asks for no animations, nothing moves by itself.
- `make words` copies the wording and the photo points from the website; CI checks that they match.
- Everything fits a phone 320 wide with text at 1.3, in English and Arabic (tests: `*_look_test.dart`).
