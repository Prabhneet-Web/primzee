"""Returns (PRIMZEE Admin): requested -> approved -> received -> refunded, or rejected.

Unopened boxes go back on the shelf in the lots they were shipped from (recall traceability both ways).
Opened or damaged boxes are recorded and never re-enter stock.
"""

from datetime import date
from decimal import Decimal

from django.db import transaction
from django.db.models import Sum
from django.utils import timezone
from django.utils.translation import gettext as _

from core.errors import ApiError
from engagement.services import notify
from inventory import services as stock
from orders.services import transition
from payments.models import Payment, Refund
from shipping.models import Return, ReturnItem, ShipmentItem


def _status(ret: Return, *allowed: str) -> None:
    if ret.return_status not in allowed:
        raise ApiError(
            "invalid_return_step",
            _("This return is %(status)s, so that isn't possible now.") % {"status": ret.return_status},
            409,
        )


def _locked(ret: Return, *allowed: str) -> None:
    """Re-read under a lock (call inside a transaction): pressed twice at once, or approved and rejected together, one
    wins and the other finds the new state (one message to the shopper)."""
    ret.refresh_from_db(from_queryset=Return.objects.select_for_update(of=("self",)))
    _status(ret, *allowed)


@transaction.atomic
def approve(ret: Return, collect_on: date | None = None) -> None:
    _locked(ret, "requested")
    ret.return_status, ret.collect_on = "approved", collect_on
    ret.save(update_fields=["return_status", "collect_on"])
    transaction.on_commit(lambda: notify(ret.order, "return.approved"))


@transaction.atomic
def collect_on(ret: Return, day: date | None) -> None:
    """The day staff collect the boxes (or not known yet): the shopper sees it on the order page."""
    _locked(ret, "approved")
    ret.collect_on = day
    ret.save(update_fields=["collect_on"])


@transaction.atomic
def reject(ret: Return) -> None:
    _locked(ret, "requested")
    ret.return_status, ret.resolved_at = "rejected", timezone.now()
    ret.save(update_fields=["return_status", "resolved_at"])
    transaction.on_commit(lambda: notify(ret.order, "return.rejected"))


def receive(ret: Return, conditions: dict[int, str], by=None) -> None:
    """The boxes are back: record each line's condition, restock the unopened ones, move the order on."""
    _status(ret, "approved")
    items = list(ret.items.select_related("order_item__lab_job"))
    if set(conditions) != {i.pk for i in items}:
        raise ApiError("conditions_missing", _("Record the condition of every returned line."))
    with transaction.atomic():
        # Saved twice at once: the second waits here, then finds the return received (boxes restocked once).
        ret.refresh_from_db(from_queryset=Return.objects.select_for_update(of=("self",)))
        _status(ret, "approved")
        for item in items:
            item.item_condition = conditions[item.pk]
            item.save(update_fields=["item_condition"])
            if item.item_condition != "unopened" or hasattr(item.order_item, "lab_job"):
                continue  # a frame cut for one person's prescription never goes back on the shelf
            left, lots = item.quantity, []
            for shipped in (
                ShipmentItem.objects.filter(order_item=item.order_item).exclude(inventory_lot=None).order_by("pk")
            ):
                if shipped.inventory_lot is None:
                    continue
                take = min(left, shipped.quantity)
                lots.append((shipped.inventory_lot, take))
                left -= take
                if not left:
                    break
            stock.restock(ret.order, lots, by, f"return {ret.return_number}")
        ret.return_status = "received"
        ret.save(update_fields=["return_status"])
        order = ret.order
        returned = ReturnItem.objects.filter(
            order_item__order=order, return_request__return_status__in=["received", "refunded", "closed"]
        ).aggregate(n=Sum("quantity"))["n"]
        everything = order.items.aggregate(n=Sum("quantity"))["n"]
        target = "returned" if returned >= everything else "partially_returned"
        if order.order_status != target:
            transition(order, target, by=by, note=f"return {ret.return_number}")


@transaction.atomic
def refund(ret: Return, by=None) -> list[Refund]:
    """Money back for the returned boxes (what was paid for them, discounts included; delivery isn't refunded).
    Back to the card or cash first; whatever a gift card paid goes back onto the gift card.

    Two people refunding at once (the same return, or two returns of one order) take turns: the return and the
    order's payments are locked, always in the same order, so what's left on each payment is read after the other
    refund is saved and nothing is ever given back twice."""
    # Only the return's own row: locking the order too would deadlock with a refund being issued for it.
    ret = Return.objects.select_for_update(of=("self",)).select_related("order").get(pk=ret.pk)
    _status(ret, "received")
    if ret.refunds.exclude(refund_status="failed").exists():
        raise ApiError("refund_exists", _("A refund for this return already exists."), 409)
    paid = sorted(
        Payment.objects.select_for_update()
        .filter(order=ret.order, payment_status__in=["captured", "partially_refunded"])
        .order_by("pk"),
        key=lambda p: (p.payment_method in ("gift_card", "wallet"), p.pk),
    )
    if not paid:
        raise ApiError("nothing_paid", _("This order has no captured payment to refund."), 409)
    # Each line's share is rounded on what's been refunded of it so far (cards are refunded in whole dirhams), so a
    # line returned one box at a time adds up to exactly what it cost, never a dirham more.
    refunded = ReturnItem.objects.filter(
        return_request__refunds__in=Refund.objects.exclude(refund_status="failed")
    ).exclude(return_request=ret)
    left = Decimal(0)
    for i in ret.items.select_related("order_item"):
        line = i.order_item
        before = refunded.filter(order_item=line).aggregate(n=Sum("quantity"))["n"] or 0
        upto = (line.line_total_amount * (before + i.quantity) / line.quantity).quantize(Decimal("0.01"))
        left += upto - (line.line_total_amount * before / line.quantity).quantize(Decimal("0.01"))
    made = []
    for payment in paid:
        back = (
            payment.refunds.exclude(refund_status="failed")
            .filter(paid_back_from__isnull=True)  # wallet credit paid back isn't a second refund
            .aggregate(n=Sum("refund_amount"))["n"]
            or 0
        )
        take = min(left, payment.amount - back)
        if take > 0:
            made.append(
                Refund.objects.create(
                    payment=payment,
                    order=ret.order,
                    return_request=ret,
                    # card or cash: as the shopper chose; gift card and wallet money goes back where it came from
                    refund_to="original" if payment.payment_method in ("gift_card", "wallet") else ret.refund_to,
                    refund_amount=take,
                    refund_reason=f"return {ret.return_number}",
                    requested_by_user=by,
                )
            )
            left -= take
    return made
