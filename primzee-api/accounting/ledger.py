"""The books, derived: balanced double-entry lines computed from what the shop already records.

Nothing here is stored. Payments, refunds, deliveries, stock movements, gift cards, the wallet, expenses, transfers,
suppliers' bills and payments and hand-written adjustments each turn into journal entries by fixed rules, so the
profit and loss, the balance sheet, the trial balance and the cash view all sum the same lines and can never disagree.
Revenue is recognised when an order is delivered; money taken before that waits in "Customer payments in advance".

Every entry has a stable `key` (its source record), so a bank statement line can be matched to it. `reconcile()`
checks the books against the shop's own records (stock, gift cards, wallets, courier cash, delivered orders), and a
closed month (accounting.PeriodClose) is compared with the balances saved when it was closed.

Speed: balances start from the snapshot saved when a month was closed (balances()), so a request only computes the
entries since the last close; high-volume sources read plain values with the local date computed by the database;
date filters are datetime ranges the indexes can use. accounting/tests/test_speed.py times it on two years of orders.
"""

from collections import defaultdict
from collections.abc import Callable, Iterable
from dataclasses import dataclass, field
from datetime import date, datetime, time, timedelta
from decimal import Decimal

from django.db.models import Exists, Min, OuterRef, Q, Sum
from django.db.models.functions import TruncDate
from django.utils import timezone
from django.utils.timezone import localdate
from django.utils.translation import gettext as _
from django.utils.translation import gettext_noop

ZERO = Decimal("0")
TOUCH = Decimal("0.001")

# code: (name, type). Types: asset, liability, equity, income, contra (reduces income), cost, expense.
# gettext_noop: the four the self-check names in a sentence (accounting/views.py); CSVs stay in English.
ACCOUNTS: dict[str, tuple[str, str]] = {
    "1000": ("Bank", "asset"),
    "1010": ("Cash on hand", "asset"),
    "1100": ("Payment gateway (not yet paid out)", "asset"),
    "1110": (gettext_noop("Cash with couriers"), "asset"),
    "1200": (gettext_noop("Stock at cost"), "asset"),
    "1250": ("Stock costs to spread", "asset"),
    "2000": ("Customer payments in advance", "liability"),
    "2100": (gettext_noop("Gift cards outstanding"), "liability"),
    "2200": (gettext_noop("Wallet balances"), "liability"),
    "2300": ("Tax payable", "liability"),
    "2500": ("Owed to suppliers", "liability"),
    "3000": ("Owner's money", "equity"),
    "4000": ("Product sales", "income"),
    "4010": ("Discounts", "contra"),
    "4015": ("Reward points used", "contra"),
    "4020": ("Returns", "contra"),
    "4100": ("Delivery charges", "income"),
    "4200": ("Expired gift card and credit balances", "income"),
    "4300": ("Other income", "income"),
    "5000": ("Cost of goods sold", "cost"),
    "5100": ("Stock written off", "cost"),
    "6000": ("Rent", "expense"),
    "6010": ("Salaries", "expense"),
    "6020": ("Marketing and ads", "expense"),
    "6025": ("Store credit given", "expense"),
    "6030": ("Courier and delivery", "expense"),
    "6040": ("Payment fees", "expense"),
    "6050": ("Packaging", "expense"),
    "6060": ("Software and subscriptions", "expense"),
    "6070": ("Utilities and phone", "expense"),
    "6080": ("Professional fees", "expense"),
    "6090": ("Other expenses", "expense"),
}
EXPENSE_ACCOUNT = {
    "rent": "6000",
    "salaries": "6010",
    "marketing": "6020",
    "courier": "6030",
    "payment_fees": "6040",
    "packaging": "6050",
    "software": "6060",
    "utilities": "6070",
    "professional": "6080",
    "other": "6090",
    "lab": "5000",
    "landed": "1250",  # spread over the boxes when their delivery is received (stock receipts' landed_cost)
}
CARD_METHODS = ("card", "apple_pay", "google_pay")
# Where a payment's money sits once captured, and where a refund of it comes from.
PAID_INTO = {"card": "1100", "apple_pay": "1100", "google_pay": "1100", "cash_on_delivery": "1110"}
PAID_INTO |= {"gift_card": "2100", "wallet": "2200"}
REFUNDED_FROM = PAID_INTO | {"cash_on_delivery": "1000"}  # COD refunds go out by bank transfer


@dataclass(slots=True)
class Entry:
    on: date
    kind: str  # what happened, e.g. "sale", "payment", "refund" (the journal filters by it)
    ref: str
    memo: str
    key: str = ""  # the record it comes from, e.g. "ex:12" (expense 12); stable, so bank lines can match it
    lines: list[tuple[str, Decimal, Decimal]] = field(default_factory=list)  # (account, debit, credit)

    def add(self, account: str, debit: Decimal = ZERO, credit: Decimal = ZERO) -> "Entry":
        if debit or credit:
            self.lines.append((account, debit.quantize(TOUCH), credit.quantize(TOUCH)))
        return self

    def move(self, to: str, frm: str, amount: Decimal) -> "Entry":
        """Debit `to`, credit `frm`."""
        return self.add(to, debit=amount).add(frm, credit=amount) if amount else self


def _card(card) -> str:
    return f"GC …{card.code[-4:]}" if card else ""


def _code(code: str | None) -> str:
    return f"GC …{code[-4:]}" if code else ""


def _local(day: date, plus: int = 0) -> datetime:
    return timezone.make_aware(datetime.combine(day + timedelta(days=plus), time.min))


def _between(start: date | None, end: date, path: str) -> Q:
    """Local days [start, end] as a datetime range, so the date column's index does the work."""
    q = Q(**{f"{path}__lt": _local(end, 1)})
    return q & Q(**{f"{path}__gte": _local(start)}) if start else q


def _payments(start, end):
    from payments.models import Payment

    rows = (
        Payment.objects.filter(
            _between(start, end, "captured_at"), payment_status__in=["captured", "refunded", "partially_refunded"]
        )
        .annotate(on=TruncDate("captured_at"))
        .values_list(
            "pk",
            "on",
            "gift_card_id",
            "gift_card__code",
            "wallet_lot_id",
            "order__order_number",
            "payment_method",
            "amount",
        )
    )
    for pk, on, card, code, lot, number, payment_method, amount in rows:
        if card:
            yield Entry(on, "gift_card_sold", _code(code), _("Gift card sold"), f"pay:{pk}").move(
                "1100", "2100", amount
            )
        elif lot:
            yield Entry(on, "wallet_top_up", f"WL-{lot}", _("Wallet top-up"), f"pay:{pk}").move("1100", "2200", amount)
        elif number is not None:
            into = PAID_INTO.get(payment_method, "1100")
            yield Entry(on, "payment", number, _("Paid: %(method)s") % {"method": payment_method}, f"pay:{pk}").move(
                into, "2000", amount
            )


def _delivered_on():
    """order_id -> the day it was first delivered."""
    from orders.models import OrderStatusHistory

    return OrderStatusHistory.objects.filter(to_status="delivered").values("order_id").annotate(at=Min("created_at"))


def _deliveries(start, end):
    from orders.models import Order

    first = Min("status_history__created_at", filter=Q(status_history__to_status="delivered"))
    rows = (
        Order.objects.annotate(at=first)
        .filter(at__lt=_local(end, 1), **({"at__gte": _local(start)} if start else {}))
        .values_list(
            "pk",
            "at",
            "order_number",
            "total_amount",
            "subtotal_amount",
            "discount_amount",
            "points_discount_amount",
            "shipping_amount",
            "tax_amount",
        )
    )
    for pk, at, number, total, subtotal, discount, points, shipping, tax in rows:
        points = points or ZERO
        e = Entry(localdate(at), "sale", number, _("Delivered: sale recognised"), f"sale:{pk}")
        e.add("2000", debit=total)
        e.add("4010", debit=discount - points).add("4015", debit=points)
        e.add("4000", credit=subtotal).add("4100", credit=shipping).add("2300", credit=tax)
        yield e


def _refunds(start, end):
    from payments.models import Refund

    rows = list(
        Refund.objects.filter(_between(start, end, "completed_at"), refund_status="succeeded").select_related(
            "payment__order", "payment__gift_card", "order"
        )
    )
    ids = {(r.order_id or r.payment.order_id) for r in rows} - {None}
    delivered = {d["order_id"]: d["at"] for d in _delivered_on().filter(order_id__in=ids)} if ids else {}
    for r in rows:
        p, on = r.payment, localdate(r.completed_at)
        key = f"rf:{r.pk}"
        if p.gift_card_id:
            e = Entry(on, "refund", _card(p.gift_card), _("Gift card purchase refunded"), key)
            yield e.move("2100", "1100", r.refund_amount)
            continue
        if p.wallet_lot_id:
            e = Entry(on, "refund", f"WL-{p.wallet_lot_id}", _("Wallet top-up paid back"), key)
            yield e.move("2200", "1100", r.refund_amount)
            continue
        if r.paid_back_from_id:  # refund credit moved from the wallet to the card or bank: the order was refunded once
            e = Entry(on, "refund", f"WL-{r.paid_back_from_id}", _("Wallet credit paid back"), key)
            yield e.move("2200", REFUNDED_FROM.get(p.payment_method, "1100"), r.refund_amount)
            continue
        order = r.order or p.order
        after_delivery = bool(
            r.return_request_id or (order and order.pk in delivered and delivered[order.pk] <= r.completed_at)
        )
        to = "4020" if after_delivery else "2000"
        frm = "2200" if r.refund_to == "wallet" else REFUNDED_FROM.get(p.payment_method, "1100")
        to_wallet = r.refund_to == "wallet"
        if after_delivery:
            memo = _("Return refunded to the wallet") if to_wallet else _("Return refunded")
        else:
            memo = _("Cancelled: refunded to the wallet") if to_wallet else _("Cancelled: refunded")
        yield Entry(on, "refund", order.order_number if order else "", memo, key).move(to, frm, r.refund_amount)


def _gift_cards(start, end):
    from payments.models import GiftCard, GiftCardTransaction, Payment, Refund

    paid = Payment.objects.filter(gift_card=OuterRef("gift_card"), payment_status__in=["captured", "refunded"])
    refunded = Refund.objects.filter(payment__gift_card=OuterRef("gift_card"), refund_status="succeeded")
    rows = (
        GiftCardTransaction.objects.filter(_between(start, end, "created_at"))
        .annotate(paid=Exists(paid), refunded=Exists(refunded))
        .select_related("gift_card", "order")
    )
    for t in rows:
        on, ref, amount, key = localdate(t.created_at), _card(t.gift_card), abs(t.amount), f"gct:{t.pk}"
        if t.entry_type == "voided" and not t.refunded:
            yield Entry(on, "breakage", ref, _("Gift card voided: balance kept"), key).move("2100", "4200", amount)
        elif t.entry_type == "to_wallet":
            yield Entry(on, "gift_card", ref, _("Gift card moved into a wallet"), key).move("2100", "2200", amount)
        elif t.entry_type == "refunded" and t.order and t.order.order_status in ("cancelled", "payment_failed"):
            # cancelled before delivery: the card is topped back up directly (returns go through Refund rows)
            e = Entry(on, "gift_card", t.order.order_number, _("Cancelled: back on the gift card"), key)
            yield e.move("2000", "2100", amount)
        elif t.entry_type == "issued" and not t.paid:
            yield Entry(on, "store_credit", ref, _("Gift card given free"), key).move("6025", "2100", amount)
    expired = GiftCard.objects.filter(card_status="active", balance_amount__gt=0, expires_on__lte=end)
    for card in expired.filter(expires_on__gte=start) if start else expired:
        e = Entry(card.expires_on or end, "breakage", _card(card), _("Gift card expired unused"), f"gcx:{card.pk}")
        yield e.move("2100", "4200", card.balance_amount)


def _wallet(start, end):
    from wallet.models import GIVEN, WalletTransaction

    rows = WalletTransaction.objects.filter(_between(start, end, "created_at")).select_related("lot", "order")
    for t in rows:
        on, ref, amount, key = localdate(t.created_at), f"WL-{t.lot_id}", abs(t.amount), f"wt:{t.pk}"
        if t.entry_type == "credited" and t.lot.source in GIVEN:
            memo = {
                "promo": _("Store credit given (promo code)"),
                "goodwill": _("Store credit given (goodwill)"),
                "bonus": _("Store credit given (wallet bonus)"),
            }[t.lot.source]
            yield Entry(on, "store_credit", ref, memo, key).move("6025", "2200", amount)
        elif t.entry_type == "restored":
            e = Entry(on, "wallet", t.order.order_number if t.order else ref, _("Cancelled: back in the wallet"), key)
            yield e.move("2000", "2200", amount)
        elif t.entry_type == "expired":
            yield Entry(on, "breakage", ref, _("Wallet credit expired"), key).move("2200", "4200", amount)
        elif t.entry_type == "adjusted":
            e = Entry(on, "store_credit", ref, _("Wallet credit adjusted by staff"), key)
            yield e.move("6025", "2200", amount) if t.amount > 0 else e.move("2200", "6025", amount)


def _stock(start, end):
    from inventory.models import InventoryMovement

    # A cost added after its month was closed is booked on the day it was added (cost_booked_on).
    later = Q(cost_booked_on__isnull=False, cost_booked_on__lte=end) & (Q(cost_booked_on__gte=start) if start else Q())
    rows = (
        InventoryMovement.objects.filter(
            later | (Q(cost_booked_on__isnull=True) & _between(start, end, "created_at")),
            movement_type__in=["receipt", "shipment", "return", "adjustment"],
            unit_cost__isnull=False,
        )
        .annotate(happened=TruncDate("created_at"))
        .values_list(
            "pk",
            "happened",
            "cost_booked_on",
            "quantity_delta",
            "unit_cost",
            "movement_type",
            "cost_added_later",
            "note",
            "inventory_item__sku__sku_code",
            "inventory_lot__lot_number",
            "supplier__name",
            "landed_cost",
        )
    )
    for pk, happened, booked, qty, cost, kind, opening, note, sku, lot, supplier, landed in rows:
        on, value, key = booked or happened, abs(qty) * (cost or ZERO), f"mv:{pk}"
        ref = f"{sku} · {lot or ''}"
        late = " " + _("(on %(date)s, cost added later)") % {"date": happened.isoformat()} if booked else ""
        if kind == "receipt":
            if opening:  # stock owned before costs were recorded: the owners' opening stock
                yield Entry(on, "stock_in", ref, _("Opening stock (cost added later)"), key).move("1200", "3000", value)
            else:
                memo = (
                    _("Stock received from %(supplier)s") % {"supplier": supplier} if supplier else _("Stock received")
                ) + late
                yield Entry(on, "stock_in", ref, memo, key).move("1200", "2500", value)
                if landed:
                    memo = _("Shipping and customs spread over the boxes")
                    yield Entry(on, "stock_in", ref, memo, f"ml:{pk}").move("1200", "1250", abs(qty) * landed)
        elif kind == "shipment":
            yield Entry(on, "cost_of_sale", ref, _("Boxes shipped: cost of sale") + late, key).move(
                "5000", "1200", value
            )
        elif kind == "return":
            yield Entry(on, "cost_of_sale", ref, _("Boxes back on the shelf") + late, key).move("1200", "5000", value)
        elif qty < 0:
            yield Entry(on, "write_off", ref, (note or _("Stock written off")) + late, key).move("5100", "1200", value)
        else:
            yield Entry(on, "write_off", ref, (note or _("Stock found")) + late, key).move("1200", "5100", value)


def _expenses(start, end):
    from accounting.models import Expense

    rows = Expense.objects.filter(spent_on__lte=end, **({"spent_on__gte": start} if start else {}))
    for x in rows:
        paid = "1000" if x.paid_from == "bank" else "1010"
        memo = x.description + (f" · {x.vendor}" if x.vendor else "")
        e = Entry(x.spent_on, "expense", f"EX-{x.pk}", memo, f"ex:{x.pk}")
        yield e.move(EXPENSE_ACCOUNT[x.category], paid, x.amount)


def _transfers(start, end):
    from accounting.models import Transfer

    rows = Transfer.objects.filter(occurred_on__lte=end, **({"occurred_on__gte": start} if start else {}))
    for t in rows:
        ref, e, key = t.reference or f"TR-{t.pk}", None, f"tr:{t.pk}"
        if t.kind == "cod_payout":
            e = Entry(
                t.occurred_on,
                "transfer",
                ref,
                (_("Courier paid over cash %(carrier)s") % {"carrier": t.carrier_code}).strip(),
                key,
            )
            e.add("1000", debit=t.amount).add("6030", debit=t.fee).add("1110", credit=t.amount + t.fee)
        elif t.kind == "gateway_payout":
            e = Entry(t.occurred_on, "transfer", ref, _("Card gateway paid out"), key)
            e.add("1000", debit=t.amount).add("6040", debit=t.fee).add("1100", credit=t.amount + t.fee)
        elif t.kind == "owner_in":
            e = Entry(t.occurred_on, "transfer", ref, _("Owner put money in"), key).move("1000", "3000", t.amount)
        elif t.kind == "owner_out":
            e = Entry(t.occurred_on, "transfer", ref, _("Owner took money out"), key).move("3000", "1000", t.amount)
        if e:
            yield e


def _bills(start, end):
    from accounting.models import Bill

    rows = Bill.objects.filter(bill_date__lte=end, **({"bill_date__gte": start} if start else {}))
    for b in rows.select_related("supplier"):
        e = Entry(
            b.bill_date, "bill", b.bill_number or f"BL-{b.pk}", f"{b.description} · {b.supplier.name}", f"bl:{b.pk}"
        )
        yield e.move(EXPENSE_ACCOUNT[b.category], "2500", b.amount)


def _supplier_payments(start, end):
    from accounting.models import SupplierPayment

    rows = SupplierPayment.objects.filter(paid_on__lte=end, **({"paid_on__gte": start} if start else {}))
    for p in rows.select_related("supplier", "bill"):
        ref = p.reference or (p.bill.bill_number if p.bill else "") or f"SP-{p.pk}"
        paid = "1000" if p.paid_from == "bank" else "1010"
        yield Entry(
            p.paid_on, "supplier_payment", ref, _("Paid %(supplier)s") % {"supplier": p.supplier.name}, f"sp:{p.pk}"
        ).move("2500", paid, p.amount)


def _adjustments(start, end):
    from accounting.models import Adjustment

    rows = Adjustment.objects.filter(on__lte=end, **({"on__gte": start} if start else {}))
    for a in rows.prefetch_related("lines"):
        e = Entry(a.on, "adjustment", a.reference or f"AJ-{a.pk}", a.memo, f"aj:{a.pk}")
        for line in a.lines.all():
            e.add(line.account, debit=line.debit, credit=line.credit)
        yield e


SOURCES = (
    _payments,
    _deliveries,
    _refunds,
    _gift_cards,
    _wallet,
    _stock,
    _expenses,
    _transfers,
    _bills,
    _supplier_payments,
    _adjustments,
)


Source = Callable[[date | None, date], Iterable[Entry]]
# The only sources that move the Bank account (1000): bank matching never needs sales or stock.
BANK_SOURCES: tuple[Source, ...] = (_refunds, _expenses, _transfers, _supplier_payments, _adjustments)


def journal(start: date | None, end: date, sources: tuple[Source, ...] = SOURCES) -> list[Entry]:
    """Every entry dated in [start, end] (start None: from the beginning), oldest first."""
    entries = [e for source in sources for e in source(start, end) if e.lines]
    return sorted(entries, key=lambda e: (e.on, e.kind, e.ref))


def totals(entries: list[Entry]) -> dict[str, Decimal]:
    """account -> debit minus credit."""
    out: dict[str, Decimal] = defaultdict(lambda: ZERO)
    for e in entries:
        for account, debit, credit in e.lines:
            out[account] += debit - credit
    return out


def profit_and_loss(
    start: date, end: date, entries: list[Entry] | None = None, t: dict[str, Decimal] | None = None
) -> dict:
    """The statement for [start, end]: from `t` (debit minus credit per account for the period, e.g. Reader.net),
    else from `entries`, else read."""
    if t is None:
        t = totals(entries if entries is not None else journal(start, end))

    def credit(code: str) -> Decimal:  # income shows as positive
        return -t.get(code, ZERO)

    def debit(code: str) -> Decimal:
        return t.get(code, ZERO)

    gross_sales = credit("4000")
    discounts, points, returns = debit("4010"), debit("4015"), debit("4020")
    delivery = credit("4100")
    net_sales = gross_sales - discounts - points - returns + delivery
    cogs, written_off = debit("5000"), debit("5100")
    gross_profit = net_sales - cogs - written_off
    breakage, other_income = credit("4200"), credit("4300")
    expenses = {code: debit(code) for code, (_n, kind) in ACCOUNTS.items() if kind == "expense"}
    total_expenses = sum(expenses.values(), ZERO)
    net_profit = gross_profit + breakage + other_income - total_expenses
    return {
        "gross_sales": gross_sales,
        "discounts": discounts,
        "points_used": points,
        "returns": returns,
        "delivery_charges": delivery,
        "net_sales": net_sales,
        "cost_of_goods_sold": cogs,
        "stock_written_off": written_off,
        "gross_profit": gross_profit,
        "gross_margin": (gross_profit / net_sales * 100).quantize(Decimal("0.1")) if net_sales else None,
        "breakage": breakage,
        "other_income": other_income,
        "expenses": [{"account": c, "amount": v} for c, v in expenses.items() if v],
        "total_expenses": total_expenses,
        "net_profit": net_profit,
    }


def balances(at: date) -> dict[str, Decimal]:
    """Every account's balance at the end of `at`: debit minus credit since the beginning. Starts from the balances
    saved when the books were last closed (if that's on or before `at`), so only the entries since are computed."""
    from accounting.models import PeriodClose

    row = PeriodClose.objects.order_by("-pk").first()
    if row is None or row.closed_through is None or row.closed_through > at:
        return totals(journal(None, at))
    out: dict[str, Decimal] = defaultdict(lambda: ZERO, {k: Decimal(v) for k, v in row.totals.items()})
    for account, v in totals(journal(row.closed_through + timedelta(days=1), at)).items():
        out[account] += v
    return out


def first_day() -> date | None:
    """The day the books start: the earliest dated record any source turns into an entry (indexed minimums)."""
    from accounting.models import Adjustment, Bill, Expense, SupplierPayment, Transfer
    from inventory.models import InventoryMovement
    from orders.models import OrderStatusHistory
    from payments.models import GiftCardTransaction, Payment
    from wallet.models import WalletTransaction

    stamps = [
        Payment.objects.filter(captured_at__isnull=False).aggregate(d=Min("captured_at"))["d"],
        OrderStatusHistory.objects.filter(to_status="delivered").aggregate(d=Min("created_at"))["d"],
        InventoryMovement.objects.filter(unit_cost__isnull=False).aggregate(d=Min("created_at"))["d"],
        GiftCardTransaction.objects.aggregate(d=Min("created_at"))["d"],
        WalletTransaction.objects.aggregate(d=Min("created_at"))["d"],
    ]
    days = [localdate(d) for d in stamps if d]
    days += [
        d
        for d in (
            Expense.objects.aggregate(d=Min("spent_on"))["d"],
            Transfer.objects.aggregate(d=Min("occurred_on"))["d"],
            Bill.objects.aggregate(d=Min("bill_date"))["d"],
            SupplierPayment.objects.aggregate(d=Min("paid_on"))["d"],
            Adjustment.objects.aggregate(d=Min("on"))["d"],
        )
        if d
    ]
    return min(days) if days else None


CASH = ("1000", "1010", "1100", "1110")
Flows = dict[str, list[Decimal]]  # account -> [debits, credits]; "_cash": money into / out of the cash accounts


def flows_of(entries: Iterable[Entry]) -> Flows:
    """Debits and credits per account. "_cash" nets each entry across the cash accounts first, so money moving
    between them (a gateway payout into the bank) isn't counted as both in and out."""
    out: Flows = defaultdict(lambda: [ZERO, ZERO])
    for e in entries:
        cash = ZERO
        for account, d, c in e.lines:
            f = out[account]
            f[0] += d
            f[1] += c
            if account in CASH:
                cash += d - c
        if cash > 0:
            out["_cash"][0] += cash
        elif cash < 0:
            out["_cash"][1] -= cash
    return out


def month_end(day: date) -> date:
    return (day.replace(day=28) + timedelta(days=4)).replace(day=1) - timedelta(days=1)


class Reader:
    """The books for one request, read as little as possible. Months up to the last close can't change, so each
    one's debits and credits are computed once and cached against that close (a reopen or a new close starts afresh);
    the open months since are read once; balances start from the close's snapshot. With nothing closed yet, the whole
    history is the open part (still one read)."""

    def __init__(self, today: date | None = None):
        from accounting.models import PeriodClose

        self.today = today or localdate()
        row = PeriodClose.objects.order_by("-pk").first()
        self.row = row.pk if row else None
        self.lock = row.closed_through if row else None
        self.snapshot: dict[str, Decimal] = {k: Decimal(v) for k, v in row.totals.items()} if row and self.lock else {}
        self.open_from = self.lock + timedelta(days=1) if self.lock else (first_day() or self.today)
        self.entries = journal(self.open_from, self.today) if self.open_from <= self.today else []

    def _month(self, first: date) -> Flows:
        from django.core.cache import cache

        key = f"books:month:{self.row}:{first.isoformat()}"
        hit = cache.get(key)
        if hit is None:
            hit = {k: [str(d), str(c)] for k, (d, c) in flows_of(journal(first, month_end(first))).items()}
            cache.set(key, hit, 60 * 60 * 24 * 40)
        return {k: [Decimal(d), Decimal(c)] for k, (d, c) in hit.items()}

    def flows(self, a: date, b: date) -> Flows:
        """Debits and credits per account for the days [a, b]."""
        out: Flows = defaultdict(lambda: [ZERO, ZERO])

        def merge(f: Flows) -> None:
            for k, (d, c) in f.items():
                out[k][0] += d
                out[k][1] += c

        lo = max(a, self.open_from)
        if lo <= b:
            merge(flows_of(e for e in self.entries if lo <= e.on <= b))
        if self.lock and a <= self.lock:
            day, hi = a, min(b, self.lock)
            while day <= hi:
                last = min(month_end(day), hi)
                merge(self._month(day) if day.day == 1 and last == month_end(day) else flows_of(journal(day, last)))
                day = last + timedelta(days=1)
        return out

    def net(self, a: date, b: date) -> dict[str, Decimal]:
        """Debit minus credit per account for [a, b] (what profit_and_loss(t=...) takes)."""
        return {k: d - c for k, (d, c) in self.flows(a, b).items() if not k.startswith("_")}

    def balances(self, at: date) -> dict[str, Decimal]:
        """Every account's balance at the end of `at`."""
        out: dict[str, Decimal] = defaultdict(lambda: ZERO, self.snapshot)
        if self.lock and at < self.lock:
            for k, v in self.net(at + timedelta(days=1), self.lock).items():
                out[k] -= v
        elif self.open_from <= at:
            for k, v in self.net(self.open_from, at).items():
                out[k] += v
        return out


class Books:
    """One read of the books for a request: balances the day before `start` (from the last close's snapshot) and the
    entries from `start` to `end`. Balances at any day in between come from those, without reading again."""

    def __init__(self, start: date, end: date):
        self.start, self.end = start, end
        self.opening = balances(start - timedelta(days=1))
        self.entries = journal(start, end)

    def within(self, a: date, b: date) -> list[Entry]:
        return [e for e in self.entries if a <= e.on <= b]

    def balances(self, at: date) -> dict[str, Decimal]:
        out: dict[str, Decimal] = defaultdict(lambda: ZERO, self.opening)
        for account, v in totals(self.within(self.start, at)).items():
            out[account] += v
        return out


def balance_sheet(at: date, t: dict[str, Decimal] | None = None) -> dict:
    """What the business owns and owes at the end of `at`. Profit to date closes the gap, so it always balances.
    `t`: balances(at), when the caller already has them."""
    t = t if t is not None else balances(at)

    def side(kind: str, sign: int) -> list[dict]:
        return [
            {"account": c, "amount": sign * t.get(c, ZERO)}
            for c, (_n, k) in ACCOUNTS.items()
            if k == kind and t.get(c, ZERO)
        ]

    assets, liabilities = side("asset", 1), side("liability", -1)
    owner = -t.get("3000", ZERO)
    profit = -sum((v for c, v in t.items() if ACCOUNTS[c][1] in ("income", "contra", "cost", "expense")), ZERO)
    total_assets = sum((a["amount"] for a in assets), ZERO)
    total_liabilities = sum((x["amount"] for x in liabilities), ZERO)
    return {
        "at": at,
        "assets": assets,
        "total_assets": total_assets,
        "liabilities": liabilities,
        "total_liabilities": total_liabilities,
        "owner_money": owner,
        "profit_to_date": profit,
        "equity": owner + profit,
        "balanced": total_assets == total_liabilities + owner + profit,
    }


def trial_balance(before: dict[str, Decimal], period: dict[str, list[Decimal]]) -> list[dict]:
    """Every account with a balance or activity: opening (`before`: balances the day before the period), debits and
    credits in the period (`period`: Reader.flows), closing. Debits and credits total the same, by construction."""
    debits = {k: f[0] for k, f in period.items()}
    credits = {k: f[1] for k, f in period.items()}
    rows = []
    for code in ACCOUNTS:
        opening = before.get(code, ZERO)
        d, c = debits.get(code, ZERO), credits.get(code, ZERO)
        if opening or d or c:
            rows.append({"account": code, "opening": opening, "debit": d, "credit": c, "closing": opening + d - c})
    return rows


def locked_through() -> date | None:
    """The books are closed through this day (inclusive); nothing dated on or before it may change."""
    from accounting.models import PeriodClose

    row = PeriodClose.objects.order_by("-pk").first()
    return row.closed_through if row else None


def closed_drift() -> list[dict]:
    """Accounts whose balance at the lock date no longer matches what was saved when the month was closed."""
    from accounting.models import PeriodClose

    row = PeriodClose.objects.order_by("-pk").first()
    if not row or not row.closed_through:
        return []
    now = totals(journal(None, row.closed_through))
    saved = {k: Decimal(v) for k, v in row.totals.items()}
    return [
        {"account": code, "saved": saved.get(code, ZERO), "now": now.get(code, ZERO)}
        for code in sorted(set(now) | set(saved))
        if (now.get(code, ZERO) - saved.get(code, ZERO)).copy_abs() >= TOUCH
    ]


NIGHTLY_KEY = "books:nightly"


def nightly_checks(refresh: bool = False) -> dict:
    """The two checks that need the whole history: closed months unchanged since they were closed, and delivered
    orders paid in full. Run each night (accounting.tasks) and remembered against the current close, so pages read
    the result instantly; Month end and closing run their own live checks."""
    from django.core.cache import cache

    from accounting.models import PeriodClose

    row = PeriodClose.objects.order_by("-pk").values_list("pk", flat=True).first()
    hit = None if refresh else cache.get(NIGHTLY_KEY)
    if hit and hit["row"] == row:
        return hit
    hit = {
        "row": row,
        "at": timezone.now(),
        "drift": closed_drift(),
        "unsettled": unsettled_orders(journal(None, localdate())),
    }
    cache.set(NIGHTLY_KEY, hit, 60 * 60 * 26)
    return hit


def after_close(unsettled: list[dict]) -> None:
    """A close has just run the live checks: remember them as tonight's result, and prepare the last 24 closed
    months, so the first page after closing is as quick as the rest."""
    from django.core.cache import cache

    from accounting.models import PeriodClose

    row = PeriodClose.objects.order_by("-pk").first()
    if row is None or row.closed_through is None:
        return
    cache.set(
        NIGHTLY_KEY,
        {"row": row.pk, "at": timezone.now(), "drift": [], "unsettled": unsettled},
        60 * 60 * 26,
    )
    first = (row.closed_through.replace(day=1) - timedelta(days=700)).replace(day=1)
    Reader().flows(first, row.closed_through)


def reconcile(today_totals: dict[str, Decimal]) -> list[dict]:
    """The books against the shop's own records, now. `today_totals`: totals of every entry through today.
    Each row: what the books say, what the records say. Anything over a dirham apart means a rule is missing."""
    from inventory.models import InventoryLot
    from inventory.transfers import on_the_way
    from payments.models import GiftCard, Payment, Refund
    from wallet.models import WalletLot

    today = localdate()

    def total(qs, expr) -> Decimal:
        return qs.aggregate(n=Sum(expr))["n"] or ZERO

    stock = sum(
        (
            lot.quantity_on_hand * (lot.unit_cost or ZERO)
            for lot in InventoryLot.objects.filter(unit_cost__isnull=False)
        ),
        ZERO,
    ) + sum((line.quantity * (line.from_lot.unit_cost or ZERO) for line in on_the_way()), ZERO)  # still ours
    cards = total(
        GiftCard.objects.filter(card_status="active").filter(Q(expires_on__isnull=True) | Q(expires_on__gt=today)),
        "balance_amount",
    )
    # Wallet credit being paid back has left the wallet but not the bank yet: still owed until the refund completes.
    wallets = total(WalletLot.objects.filter(lot_status="active"), "balance_amount") + total(
        Refund.objects.filter(
            Q(payment__wallet_lot__isnull=False) | Q(paid_back_from__isnull=False),
            refund_status__in=["requested", "processing"],
        ),
        "refund_amount",
    )
    couriers = total(
        Payment.objects.filter(
            payment_method="cash_on_delivery",
            payment_status__in=["captured", "partially_refunded", "refunded"],
            captured_at__isnull=False,
            courier_payout__isnull=True,
        ),
        "amount",
    )
    rows = [
        ("1200", today_totals.get("1200", ZERO), stock, Decimal("1")),  # averaged batch costs round to 0.001 a box
        ("2100", -today_totals.get("2100", ZERO), cards, TOUCH),
        ("2200", -today_totals.get("2200", ZERO), wallets, TOUCH),
        ("1110", today_totals.get("1110", ZERO), couriers, TOUCH),
    ]
    return [
        {"account": a, "books": b, "records": r, "ok": (b - r).copy_abs() < tolerance} for a, b, r, tolerance in rows
    ]


def unsettled_orders(entries: list[Entry], since: date | None = None) -> list[dict]:
    """Delivered orders whose "payments in advance" don't net to zero: paid more or less than the order total.
    Judges the orders delivered on or after `since` (all, if None); `entries` must start early enough to hold their
    payments (callers read about 90 days before `since`; orders are paid when placed)."""
    delivered = {e.ref for e in entries if e.kind == "sale" and (since is None or e.on >= since)}
    held: dict[str, Decimal] = defaultdict(lambda: ZERO)
    for e in entries:
        if e.ref in delivered:
            for account, d, c in e.lines:
                if account == "2000":
                    held[e.ref] += c - d
    return [{"order_number": ref, "difference": v} for ref, v in sorted(held.items()) if v.copy_abs() >= TOUCH]
