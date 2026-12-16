"""Subscribe & reorder: plans made when an order is placed, a reminder on their date, one tap to refill the bag.

Nothing is charged automatically: the shopper checks out as usual (saved cards wait for the payment gateway).
"""

from collections import defaultdict
from datetime import date, timedelta
from zoneinfo import ZoneInfo

from django.conf import settings
from django.core import signing
from django.utils import timezone

from engagement.services import message
from shopping import services
from shopping.models import Cart, ReorderPlan, ReorderPlanItem

DOHA = ZoneInfo("Asia/Qatar")
SALT = "reorder-plan"


def today() -> date:
    return timezone.now().astimezone(DOHA).date()


def plans_from_order(order, lines) -> None:
    """One plan per interval, from the bag lines marked "reorder every N days" (signed-in shoppers only)."""
    wanted: dict[int, list[tuple[int, int]]] = defaultdict(list)
    for line in lines:
        if line.item.reorder_every_days:
            wanted[line.item.reorder_every_days].append((line.item.sku_id, line.quantity))
    for days, items in wanted.items():
        plan = ReorderPlan.objects.create(
            user=order.user, interval_days=days, next_due_on=today() + timedelta(days=days), source_order=order
        )
        ReorderPlanItem.objects.bulk_create(ReorderPlanItem(plan=plan, sku_id=s, quantity=q) for s, q in items)


def link(plan: ReorderPlan) -> str:
    """A one-tap link for the reminder: it fills whichever bag opens it (no sign-in needed to start)."""
    language = plan.user.preferred_language if plan.user.preferred_language in ("en", "ar") else "en"
    return f"{settings.SITE_URL}/{language}/reorder/{signing.dumps(plan.pk, salt=SALT)}"


def plan_from_token(token: str) -> ReorderPlan | None:
    try:
        plan_id = signing.loads(token, salt=SALT, max_age=timedelta(days=60))
    except signing.BadSignature:
        return None
    return ReorderPlan.objects.filter(pk=plan_id).exclude(plan_status="cancelled").first()


def refill(plan: ReorderPlan, cart: Cart) -> int:
    """Puts the plan's boxes in the bag (skipping anything no longer sold) and starts the next interval."""
    rows = plan.items.filter(sku__in=services.sellable_skus()).select_related("sku")
    services.add_items(cart, [(row.sku.sku_code, row.quantity) for row in rows])
    plan.next_due_on = today() + timedelta(days=plan.interval_days)
    plan.save(update_fields=["next_due_on", "updated_at"])
    return len(rows)


def send_due() -> int:
    """Daily (Celery beat): remind every active plan that's due, then move it to its next date. It names only what's
    still sold; a plan with nothing left to offer stays quiet until its products are back."""
    sent, now = 0, today()
    for plan in ReorderPlan.objects.filter(plan_status="active", next_due_on__lte=now).select_related("user"):
        names = ", ".join(
            dict.fromkeys(
                f"{row.sku.variant.product.product_name} {row.sku.variant.variant_name}"
                for row in plan.items.filter(sku__in=services.sellable_skus()).select_related("sku__variant__product")
            )
        )
        if names:
            message(plan.user, plan.user.email or "", "reorder.due", {"items": names, "url": link(plan)})
            sent += 1
        while plan.next_due_on <= now:
            plan.next_due_on += timedelta(days=plan.interval_days)
        plan.save(update_fields=["next_due_on", "updated_at"])
    return sent
