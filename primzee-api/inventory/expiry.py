"""Selling boxes before their sell-by date (expiry minus the minimum shelf life, when they stop being sold): which
batches won't sell in time at the current pace, and temporary markdowns that move them.

Picking is first-expiring-first (services.pickable_lots), so a markdown on an item sells its oldest batch first."""

from datetime import date, timedelta
from decimal import ROUND_HALF_UP, Decimal
from typing import Any

from django.db import transaction
from django.db.models import Sum
from django.utils import timezone
from django.utils.translation import gettext as _

from administration import store_settings
from catalog.models import Sku
from core.errors import ApiError
from inventory.models import InventoryLot, InventoryMovement, PriceMarkdown
from inventory.services import sellable_from

PACE_DAYS = 60  # recent sales that set the pace


def shelf_life() -> timedelta:
    """The minimum shelf life a box must have left to be sold (Settings > Stock). Read it once per request and pass
    it down: it's a database read."""
    return timedelta(days=int(store_settings.get("min_expiry_days")))


def sell_by(lot: InventoryLot, margin: timedelta | None = None) -> date:
    """The last day a box from this batch is sold."""
    return lot.expiry_date - (margin if margin is not None else shelf_life())


def pace(sku_ids: set[int]) -> dict[int, Decimal]:
    """Boxes a day each item sold over the last PACE_DAYS days (shipped, net of nothing: returns come back later)."""
    since = timezone.now() - timedelta(days=PACE_DAYS)
    shipped = (
        InventoryMovement.objects.filter(
            movement_type="shipment", created_at__gte=since, inventory_item__sku_id__in=sku_ids
        )
        .values("inventory_item__sku_id")
        .annotate(n=Sum("quantity_delta"))
    )
    return {r["inventory_item__sku_id"]: Decimal(-r["n"]) / PACE_DAYS for r in shipped}


def sells_in_time(
    lots: list[InventoryLot], per_day: Decimal, today: date, margin: timedelta | None = None
) -> list[int]:
    """Per lot (first-expiring first): how many boxes sell before its sell-by date at `per_day`. A lot's leftovers
    stop selling at its sell-by date, so the next lot starts then: only boxes actually sold count as "before"."""
    margin = margin if margin is not None else shelf_life()
    sold: list[int] = []
    for lot in lots:
        days = max(0, (sell_by(lot, margin) - today).days)
        sold.append(min(lot.quantity_on_hand, int(max(Decimal(0), per_day * days - sum(sold)))))
    return sold


def radar(within_days: int) -> list[dict[str, Any]]:
    """Batches whose sell-by date falls in the next `within_days` days, with how many boxes will still be on the
    shelf then at today's pace. Earlier batches of the same item sell first (first-expiring-first)."""
    today = timezone.localdate()
    sellable = InventoryLot.objects.filter(
        quantity_on_hand__gt=0, recalled_at__isnull=True, expiry_date__gte=sellable_from()
    ).select_related("inventory_item__sku__variant__product")
    margin = shelf_life()
    soon = [lot for lot in sellable if sell_by(lot, margin) <= today + timedelta(days=within_days)]
    if not soon:
        return []
    skus = {lot.inventory_item.sku_id for lot in soon}
    per_sku: dict[int, list[InventoryLot]] = {}
    for lot in sellable.filter(inventory_item__sku_id__in=skus).order_by("expiry_date", "pk"):
        per_sku.setdefault(lot.inventory_item.sku_id, []).append(lot)
    daily = pace(skus)
    live = {m.sku_id: m for m in PriceMarkdown.objects.filter(sku_id__in=skus, ended_at__isnull=True)}
    rows: list[dict[str, Any]] = []
    in_time: dict[int, list[int]] = {}
    for lot in soon:
        sku = lot.inventory_item.sku
        queue = per_sku[sku.pk]
        days_left = max(0, (sell_by(lot, margin) - today).days)
        per_day = daily.get(sku.pk, Decimal(0))
        if sku.pk not in in_time:  # once per item, not once per batch
            in_time[sku.pk] = sells_in_time(queue, per_day, today, margin)
        will_sell = in_time[sku.pk][queue.index(lot)]
        at_risk = lot.quantity_on_hand - will_sell
        markdown = live.get(sku.pk)
        rows.append(
            {
                "lot": lot,
                "sku": sku,
                "sell_by": sell_by(lot, margin),
                "days_left": days_left,
                "per_day": per_day.quantize(Decimal("0.01")),
                "will_sell": will_sell,
                "at_risk": at_risk,
                "at_risk_cost": (lot.unit_cost * at_risk) if lot.unit_cost is not None else None,
                "markdown": markdown,
            }
        )
    rows.sort(key=lambda r: (-(r["at_risk_cost"] or 0), -r["at_risk"], r["sell_by"]))
    return rows


def _sale_price(regular: Decimal, percent: int) -> Decimal:
    """`percent` off, to the nearest riyal (shelf prices are whole riyals), and always below the regular price."""
    sale = (regular * (100 - percent) / 100).quantize(Decimal("1"), ROUND_HALF_UP)
    return min(sale, regular - 1) if regular >= 2 else (regular * (100 - percent) / 100).quantize(Decimal("0.001"))


def mark_down(sku_ids: list[int], percent: int, ends_on: date, by=None) -> list[PriceMarkdown]:
    """Lowers these items' prices by `percent` until `ends_on` (the regular price shows as the was-price). An item
    already marked down gets the new percentage from its regular price; the regular price is never lost."""
    today = timezone.localdate()
    if not 1 <= percent <= 90:
        raise ApiError(
            "percent_out_of_range", _("Take between 1% and 90% off."), fields={"percent_off": ["out_of_range"]}
        )
    if not today < ends_on <= today + timedelta(days=365):
        raise ApiError(
            "end_date_out_of_range",
            _("End it after today and within a year."),
            fields={"ends_on": ["out_of_range"]},
        )
    made = []
    with transaction.atomic():
        for sku in Sku.objects.select_for_update().filter(pk__in=sku_ids).order_by("pk"):
            live = sku.markdowns.filter(ended_at__isnull=True).first()
            regular = live.regular_price if live else sku.price_amount
            compare = live.regular_compare_at if live else sku.compare_at_amount
            sale = _sale_price(regular, percent)
            if live:
                live.sale_price, live.percent_off, live.ends_on = sale, percent, ends_on
                live.save(update_fields=["sale_price", "percent_off", "ends_on"])
            else:
                live = PriceMarkdown.objects.create(
                    sku=sku,
                    regular_price=regular,
                    regular_compare_at=compare,
                    sale_price=sale,
                    percent_off=percent,
                    ends_on=ends_on,
                    created_by=by,
                )
            sku.price_amount = sale
            sku.compare_at_amount = max(compare or regular, regular)  # the shop shows it as the was-price
            sku.save(update_fields=["price_amount", "compare_at_amount", "updated_at"])
            made.append(live)
    if len(made) != len(set(sku_ids)):
        raise ApiError("unknown_items", _("Some of those items don't exist any more. Reload and try again."), 404)
    return made


def end_markdown(markdown: PriceMarkdown) -> None:
    """The regular price comes back, unless staff changed the price since (theirs is kept)."""
    with transaction.atomic():
        markdown = PriceMarkdown.objects.select_for_update().select_related("sku").get(pk=markdown.pk)
        if markdown.ended_at:
            return
        sku = markdown.sku
        if sku.price_amount == markdown.sale_price:
            sku.price_amount, sku.compare_at_amount = markdown.regular_price, markdown.regular_compare_at
            sku.save(update_fields=["price_amount", "compare_at_amount", "updated_at"])
        markdown.ended_at = timezone.now()
        markdown.save(update_fields=["ended_at"])


def end_due_markdowns() -> int:
    """Nightly: markdowns past their end date stop."""
    due = list(PriceMarkdown.objects.filter(ended_at__isnull=True, ends_on__lt=timezone.localdate()))
    for markdown in due:
        end_markdown(markdown)
    return len(due)
