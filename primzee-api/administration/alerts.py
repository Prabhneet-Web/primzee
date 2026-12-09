"""PRIMZEE Admin: Dashboard > Act on these. Specific problems, what they put at risk, and the one action that fixes
each, most urgent first. Each alert needs the permission of the screen it opens, and is worked out only for those
who have it (the stock ones read the reorder plan and the expiry radar, so they cost a few queries)."""

from datetime import timedelta
from decimal import Decimal

from django.core.cache import cache
from django.db.models import Count, Sum
from django.utils import timezone
from django.utils.translation import gettext as _
from drf_spectacular.utils import extend_schema
from rest_framework import serializers
from rest_framework.response import Response

from administration.staff import StaffView, permission_codes
from core.i18n import localized

LEVELS = {"critical": 0, "warning": 1}


class AlertSerializer(serializers.Serializer):
    code = serializers.CharField()
    level = serializers.ChoiceField(choices=list(LEVELS))
    title = serializers.CharField()
    detail = serializers.CharField()
    href = serializers.CharField(help_text="The admin screen that fixes it")
    action = serializers.CharField(help_text="The button's words")
    count = serializers.IntegerField(allow_null=True)
    amount = serializers.DecimalField(max_digits=14, decimal_places=3, allow_null=True)


def _item(sku) -> str:
    return f"{localized(sku.variant.product, 'product_name')} · {localized(sku.variant, 'variant_name')}"


def alerts(perms: set[str], user=None) -> list[dict]:
    from accounting.ledger import NIGHTLY_KEY
    from engagement.models import ContactMessage
    from inventory.expiry import radar
    from inventory.models import InventoryLot, PurchaseOrder, StockTransfer
    from inventory.purchasing import reorder
    from orders.models import Order
    from payments.models import Refund
    from shipping.models import Return

    now = timezone.now()
    out: list[dict] = []

    def add(level, code, title, detail, href, action, count=None, amount=None):
        out.append(
            {
                "code": code,
                "level": level,
                "title": title,
                "detail": detail,
                "href": href,
                "action": action,
                "count": count,
                "amount": amount,
            }
        )

    if "orders.view" in perms:
        slow = Order.objects.filter(order_status="processing", placed_at__lt=now - timedelta(hours=24))
        if oldest := slow.order_by("placed_at").first():
            n = slow.count()
            add(
                "critical",
                "orders_waiting",
                _("%(n)s orders placed over a day ago aren't packed") % {"n": n},
                _("The oldest, %(order)s, was placed %(days)s days ago. Customers expect them by now.")
                % {"order": oldest.order_number, "days": (now - oldest.placed_at).days},
                "/orders?status=processing&ordering=placed_at",
                _("Pack them"),
                count=n,
            )
    if "settings.update" in perms:
        # WhatsApp is the one way to sign in and (with the setting on) to order: a sudden drop in codes confirmed
        # usually means its sending is down, and shoppers are stuck at the code step.
        from engagement.models import DailyCount

        today = dict(
            DailyCount.objects.filter(day=timezone.localdate(), event__in=("otp_sent", "otp_verified"))
            .values_list("event")
            .annotate(n=Sum("count"))
        )
        sent, confirmed = today.get("otp_sent", 0), today.get("otp_verified", 0)
        if sent >= 10 and confirmed < sent / 2:
            add(
                "critical",
                "whatsapp_codes",
                _("Only %(confirmed)s of %(sent)s WhatsApp codes were confirmed today")
                % {"confirmed": confirmed, "sent": sent},
                _(
                    "WhatsApp sending may be down, so shoppers can't sign in or order. Until it's back, switch off "
                    '"Confirm the mobile number by WhatsApp before every order" in Settings, under Payments: card '
                    "orders go through, cash on delivery still asks for the code."
                ),
                "/settings?section=payments",
                _("Open Settings"),
                count=sent - confirmed,
            )
    if "orders.refund" in perms:
        owed = Refund.objects.filter(refund_status__in=["requested", "processing"], created_at__lt=now - timedelta(2))
        if n := owed.count():
            add(
                "critical",
                "refunds_waiting",
                _("%(n)s refunds have waited over 2 days") % {"n": n},
                _("Customers are waiting for this money back."),
                "/refunds",
                _("Pay them"),
                count=n,
                amount=owed.aggregate(s=Sum("refund_amount"))["s"],
            )
    if "inventory.view" in perms:
        recalled = (
            InventoryLot.objects.filter(recalled_at__gte=now - timedelta(days=30))
            .annotate(orders=Count("shipment_items__shipment__order", distinct=True))
            .filter(orders__gt=0)
            .order_by("-recalled_at")
        )
        seen: set[tuple[int, str]] = set()
        for lot in recalled[:12]:
            if (lot.inventory_item_id, lot.lot_number) in seen or len(seen) == 3:  # one per batch, not per shelf
                continue
            seen.add((lot.inventory_item_id, lot.lot_number))
            add(
                "critical",
                "recall_customers",
                _("Batch %(lot)s is recalled and reached %(n)s orders") % {"lot": lot.lot_number, "n": lot.orders},
                _("Tell those customers to stop wearing the lenses; the batch page has their numbers and a message."),
                f"/inventory/batches/{lot.pk}",
                _("Contact them"),
                count=lot.orders,
            )
        rows = [r for r in reorder(14) if r["on_order"] == 0 and r["days_left"] <= r["lead_time_days"] + 7]
        if rows:
            out_now = [r for r in rows if r["available"] == 0]
            add(
                "critical" if out_now else "warning",
                "running_out",
                _("%(n)s items run out before a new delivery could arrive") % {"n": len(rows)},
                (
                    _("%(n)s are sold out already, including %(item)s.")
                    % {"n": len(out_now), "item": _item(out_now[0]["sku"])}
                    if out_now
                    else _("The first is %(item)s, in %(days)s days.")
                    % {"item": _item(rows[0]["sku"]), "days": rows[0]["days_left"]}
                ),
                "/purchase-orders?tab=plan",
                _("Order them"),
                count=len(rows),
            )
        late = PurchaseOrder.objects.filter(
            po_status__in=("sent", "partly_received"), expected_on__lt=timezone.localdate()
        ).select_related("supplier")
        if (first := late.order_by("expected_on").first()) and first.expected_on:
            n = late.count()
            add(
                "warning",
                "deliveries_late",
                _("%(n)s deliveries are late") % {"n": n},
                _("%(po)s from %(supplier)s was due %(days)s days ago.")
                % {
                    "po": first.number,
                    "supplier": first.supplier.name,
                    "days": (timezone.localdate() - first.expected_on).days,
                },
                "/purchase-orders?status=late",
                _("Chase them"),
                count=n,
            )
        travelling = StockTransfer.objects.filter(transfer_status="on_the_way", sent_at__lt=now - timedelta(days=2))
        if first_transfer := travelling.select_related("to_warehouse").order_by("sent_at").first():
            n = travelling.count()
            add(
                "warning",
                "transfers_waiting",
                _("%(n)s transfers have been on the way over 2 days") % {"n": n},
                _("%(number)s to %(warehouse)s: receive it there, or find out what happened to the boxes.")
                % {"number": first_transfer.number, "warehouse": first_transfer.to_warehouse.warehouse_name},
                "/inventory/transfers?status=on_the_way",
                _("Check them"),
                count=n,
            )
        unshelved = InventoryLot.objects.filter(quantity_on_hand__gt=0, shelf__isnull=True)
        if boxes := unshelved.aggregate(n=Sum("quantity_on_hand"))["n"]:
            add(
                "warning",
                "boxes_without_shelf",
                _("%(n)s boxes have no shelf yet") % {"n": boxes},
                _("Put them on a shelf, so anyone can find them when packing."),
                "/inventory/warehouses",
                _("Put them away"),
                count=boxes,
            )
        at_risk = [r for r in radar(30) if r["at_risk"] and not r["markdown"]]
        if at_risk:
            boxes = sum(r["at_risk"] for r in at_risk)
            add(
                "warning",
                "wont_sell_in_time",
                _("%(n)s boxes won't sell before their sell-by date") % {"n": boxes},
                _("At today's pace, within 30 days. A markdown moves them; after that date they can't be sold."),
                "/inventory?tab=radar",
                _("Mark them down"),
                count=boxes,
                amount=sum((r["at_risk_cost"] or Decimal(0) for r in at_risk), Decimal(0)),
            )
    if "inventory.view" in perms or "reports.finance" in perms:
        from administration.purchasing import _mismatched, _orders

        if n := _mismatched(_orders()).count():
            add(
                "warning",
                "invoices_differ",
                _("%(n)s supplier invoices don't match what arrived") % {"n": n},
                _("Check them before paying: the supplier may have billed boxes that never came."),
                "/purchase-orders?status=mismatch",
                _("Check them"),
                count=n,
            )
    if "wallet.adjust" in perms:
        from wallet.models import CreditRequest

        credits = CreditRequest.objects.filter(decided_at__isnull=True)
        if user is not None:
            credits = credits.exclude(requested_by=user)  # theirs is for someone else to approve
        if n := credits.count():
            add(
                "warning",
                "credit_waiting",
                _("%(n)s wallet credits wait for your approval") % {"n": n},
                _("A colleague added credit large enough to need a second person."),
                "/wallets?tab=approvals",
                _("Review them"),
                count=n,
                amount=credits.aggregate(s=Sum("amount"))["s"],
            )
    if user is not None:
        from django.db.models import Q

        from administration.models import RecordNote

        overdue = RecordNote.objects.filter(done_at__isnull=True, due_on__lt=timezone.localdate()).filter(
            Q(assigned_to=user) | Q(assigned_to__isnull=True, author=user)
        )
        if n := overdue.count():
            add(
                "warning",
                "follow_ups_late",
                _("%(n)s of your follow-ups are overdue") % {"n": n},
                _("Things you or a colleague said would be done by now."),
                "/follow-ups?state=due",
                _("Do them"),
                count=n,
            )
    if "messages.handle" in perms:
        waiting = ContactMessage.objects.filter(message_status__in=["new", "open"], created_at__lt=now - timedelta(1))
        if n := waiting.count():
            add(
                "warning",
                "messages_waiting",
                _("%(n)s customer messages are over a day old") % {"n": n},
                _("They haven't been marked done."),
                "/messages?status=all",
                _("Answer them"),
                count=n,
            )
    if "returns.view" in perms:
        asked = Return.objects.filter(return_status="requested", requested_at__lt=now - timedelta(days=3))
        if n := asked.count():
            add(
                "warning",
                "returns_waiting",
                _("%(n)s returns have waited over 3 days for a decision") % {"n": n},
                _("Approve or reject them so the customers know what to do."),
                "/returns",
                _("Decide"),
                count=n,
                amount=None,
            )
    if "reports.finance" in perms and (night := cache.get(NIGHTLY_KEY)):
        if night.get("drift"):
            add(
                "critical",
                "closed_changed",
                _("Closed months have changed since they were closed"),
                _("The accountant's figures no longer match. Month end shows what changed."),
                "/reports?tab=monthend",
                _("Check"),
            )
        if unsettled := night.get("unsettled"):
            add(
                "warning",
                "orders_unsettled",
                _("%(n)s delivered orders were paid more or less than their total") % {"n": len(unsettled)},
                ", ".join(u["order_number"] for u in unsettled[:5]),
                "/reports?tab=monthend",
                _("Check"),
                count=len(unsettled),
            )
    out.sort(key=lambda a: (LEVELS[a["level"]], -(a["count"] or 0)))
    return out


class AlertsView(StaffView):
    """Problems to act on now, for what this person can see."""

    permissions = {"GET": "dashboard.view"}

    @extend_schema(tags=["admin"], responses=AlertSerializer(many=True))
    def get(self, request):
        return Response(AlertSerializer(alerts(set(permission_codes(request.user)), request.user), many=True).data)
