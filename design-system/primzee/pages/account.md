# Account

Overrides `MASTER.md` for `/account`, an order's page and `/wishlist`. Code: `components/account/`, `components/orders/OrderView.tsx`, `components/WishlistView.tsx`.

## Wide screens (1024px and up)
- **Band (`.accthead`)**: welcome and mobile number. Beside it, two glass tiles, Wallet and Rewards, each opening its section. An amount about to expire shows in the tile.
- **Side list (`.acctnav`)**, sticky, icon and word, in three groups: Shopping, Wallet and rewards, Settings. Sign out sits apart at the end. The open section has a plum tint and `aria-current`.
- Orders open by default.

## Phones and tablets
- `/account` is the band and the list, in rounded groups with 56px rows.
- A section takes the list's place: a "‹ Account" link, its title, its content. Back returns to the list.

## Order page and wishlist
- An order has the same band: breadcrumb (it links back to Orders), state, title. No tiles and no side list. The arrival day shows only once it's paid, or for cash on delivery.
- **Not paid yet:** "Pay now" is there at once from the orders list or a link to pay (`?pay`). Back from the payment page it waits about 30 seconds for the bank's answer, so nobody pays twice.
- **Refused card:** "Try paying again" (primary) and, up to the cash limit, "Pay on delivery instead". Both put back only the boxes that aren't in the bag yet, keep the code and fill in the order's address (never a pickup point's).
- The wishlist has the bag's plain heading (`.pagehead`): title and count.

## Sections
- Each has its own address (`?tab=wallet`), so emails can link to it. Opening one moves focus to its title.
- **Cards (`.ocard`, `.acard`)**: white, a hairline border, 20px corners. Panels (`.panel`) are for forms and lists of money.
- **Orders**: photo (with "+2" for the rest), state as a dot and a word, names, date and number, total. The whole card opens the order.
- **Addresses**: zone, street and building as on the plate by the door (`.plate`). Prescriptions show each eye's power the same way.
- **One action per section**, beside the line that says what it's for. Adding and editing happen in the side panel, never in the page.
- **Wallet and Rewards** lead with the plum card (`.panel--club`): the balance, what it's made of, what expires.
- **Empty**: an icon, one sentence, one button.
- Removing is a quiet word at the far end of the card and always asks first. Deleting the account is only in Privacy.
- **Signing out** forgets everything typed in this tab and loads the page afresh, so the next person sees none of it.
