"""Buying stock: what to order, supplier prices, and purchase orders received in one or more deliveries.

What to order, per item (shade x power): the last 90 days' pace, against the boxes that will still sell before their
sell-by date (first-expiring first) and the boxes already on order, to last the supplier's delivery time plus the
chosen number of days. Shipping and customs on a delivery are spread over its boxes by value (landed cost)."""

from collections import defaultdict
from datetime import date, timedelta
from decimal import ROUND_CEILING, ROUND_HALF_UP, Decimal
from typing import Any

from django.db import transaction
from django.db.models import F, Sum
from django.utils import timezone
from django.utils.translation import gettext as _

from core.errors import ApiError
from inventory import services as stock
from inventory.expiry import sells_in_time, shelf_life
from inventory.models import OPEN_ORDER, InventoryItem, InventoryLot, PurchaseOrder, PurchaseOrderLine, SupplierPrice

PACE_DAYS = 90


def best_prices(product_ids) -> dict[int, SupplierPrice]:
    """product id -> the supplier to buy it from: the cheapest, then the quickest."""
    best: dict[int, SupplierPrice] = {}
    rows = SupplierPrice.objects.filter(product_id__in=product_ids, supplier__is_active=True).select_related("supplier")
    for p in rows.order_by("unit_cost", "lead_time_days", "pk"):
        best.setdefault(p.product_id, p)
    return best


def on_order(sku_ids) -> dict[int, int]:
    """sku id -> boxes ordered and not yet delivered (drafts too, so a second plan doesn't order them again)."""
    rows = (
        PurchaseOrderLine.objects.filter(sku_id__in=sku_ids, purchase_order__po_status__in=OPEN_ORDER)
        .values("sku_id")
        .annotate(n=Sum(F("quantity") - F("received_quantity")))
    )
    return {r["sku_id"]: max(0, r["n"]) for r in rows}


def reorder(cover: int) -> list[dict[str, Any]]:
    """Items to order so they last the supplier's delivery time plus `cover` days, most urgent first."""
    from administration.dashboard import SOLD
    from catalog.models import Sku
    from orders.models import OrderItem

    today = timezone.localdate()
    since = timezone.now() - timedelta(days=PACE_DAYS)
    sold = dict(
        OrderItem.objects.filter(order__order_status__in=SOLD, order__placed_at__gte=since)
        .values_list("sku")
        .annotate(n=Sum("quantity"))
    )
    lots: dict[int, list[InventoryLot]] = defaultdict(list)
    sellable = InventoryLot.objects.filter(
        inventory_item__sku__in=list(sold),
        quantity_on_hand__gt=0,
        expiry_date__gte=stock.sellable_from(),
        recalled_at__isnull=True,
    )
    for lot in sellable.select_related("inventory_item").order_by("expiry_date", "pk"):
        lots[lot.inventory_item.sku_id].append(lot)
    held = dict(
        InventoryItem.objects.filter(sku__in=list(sold)).values_list("sku").annotate(n=Sum("quantity_reserved"))
    )
    coming = on_order(list(sold))
    margin = shelf_life()
    skus = {s.pk: s for s in Sku.objects.filter(pk__in=list(sold)).select_related("variant__product")}
    prices = best_prices({s.variant.product_id for s in skus.values()})
    rows = []
    for sku_id, n in sold.items():
        sku = skus.get(sku_id)
        if sku is None:
            continue
        per_day = Decimal(n) / PACE_DAYS
        in_time = sells_in_time(lots[sku_id], per_day, today, margin)
        usable = max(0, sum(in_time) - held.get(sku_id, 0))
        price = prices.get(sku.variant.product_id)
        lead = price.lead_time_days if price else 0
        need = int((per_day * (lead + cover) - usable - coming.get(sku_id, 0)).to_integral_value(ROUND_CEILING))
        if need <= 0:
            continue
        rows.append(
            {
                "sku": sku,
                "sold": n,
                "available": usable,
                "wont_sell": sum(lot.quantity_on_hand for lot in lots[sku_id]) - sum(in_time),
                "on_order": coming.get(sku_id, 0),
                "days_left": int(usable / per_day),
                "order": max(need, price.min_boxes if price else 1),
                "price": price,
                "lead_time_days": lead,
            }
        )
    rows.sort(key=lambda r: (r["days_left"] - r["lead_time_days"], -r["sold"]))
    return rows[:300]


def _line_cost(sku, supplier_id: int) -> Decimal:
    price = SupplierPrice.objects.filter(supplier_id=supplier_id, product_id=sku.variant.product_id).first()
    if price is None:
        raise ApiError(
            "no_supplier_price",
            _(
                "%(product)s has no price from this supplier. "
                "Add it on the Supplier prices tab of Purchase orders first."
            )
            % {"product": sku.variant.product.product_name},
            fields={sku.sku_code: ["no_price"]},
        )
    return price.unit_cost


def expected(supplier_id: int, product_ids) -> date | None:
    """When an order placed today should arrive: the supplier's longest delivery time for these products."""
    lead = max(
        SupplierPrice.objects.filter(supplier_id=supplier_id, product_id__in=product_ids).values_list(
            "lead_time_days", flat=True
        ),
        default=0,
    )
    return timezone.localdate() + timedelta(days=lead) if lead else None


PEGGED = {"QAR": Decimal(1), "USD": Decimal("3.64")}  # the riyal is pegged to the dollar


def default_rate(currency: str) -> Decimal | None:
    """QAR for one unit: fixed for QAR and USD, else the last rate used for that currency (None if never)."""
    if currency in PEGGED:
        return PEGGED[currency]
    return (
        PurchaseOrder.objects.filter(currency_code=currency, exchange_rate__isnull=False)
        .order_by("-pk")
        .values_list("exchange_rate", flat=True)
        .first()
    )


def draft(supplier_id: int, lines: list[tuple[Any, int]], by=None) -> PurchaseOrder:
    """A draft order for (sku, boxes) lines at the supplier's prices, in their currency. Expected after their
    delivery time."""
    from accounting.models import Supplier

    currency = Supplier.objects.values_list("currency_code", flat=True).get(pk=supplier_id)
    with transaction.atomic():
        when = expected(supplier_id, {sku.variant.product_id for sku, _n in lines})
        po = PurchaseOrder.objects.create(
            supplier_id=supplier_id,
            created_by=by,
            expected_on=when,
            currency_code=currency,
            exchange_rate=default_rate(currency),
        )
        for sku, boxes in lines:
            PurchaseOrderLine.objects.create(
                purchase_order=po, sku=sku, quantity=boxes, unit_cost=_line_cost(sku, supplier_id)
            )
    return po


def from_reorder(picks: dict[int, int], by=None) -> list[PurchaseOrder]:
    """sku id -> boxes, from the plan: one draft per supplier. Items with no supplier price are refused."""
    from catalog.models import Sku

    skus = list(Sku.objects.filter(pk__in=picks).select_related("variant__product"))
    prices = best_prices({s.variant.product_id for s in skus})
    missing = [s for s in skus if s.variant.product_id not in prices]
    if missing:
        raise ApiError(
            "no_supplier_price",
            _("No supplier has a price for %(items)s. Add one under Supplier prices, or leave them out.")
            % {"items": ", ".join(s.sku_code for s in missing)},
            fields={s.sku_code: ["no_price"] for s in missing},
        )
    by_supplier: dict[int, list[tuple[Any, int]]] = defaultdict(list)
    for sku in skus:
        by_supplier[prices[sku.variant.product_id].supplier_id].append((sku, picks[sku.pk]))
    with transaction.atomic():
        return [draft(supplier_id, lines, by) for supplier_id, lines in sorted(by_supplier.items())]


def _shares(lines: list[tuple[int, Decimal, int]], extra: Decimal) -> dict[int, Decimal]:
    """(line id, box cost in QAR, boxes) -> one box's share of `extra` (shipping and customs, QAR), spread by value;
    by boxes if nothing has a cost.
    ponytail: rounded to 0.001 a box, so the spread can be a few fils off the bill; that stays in 1250."""
    value = sum((cost * n for _pk, cost, n in lines), Decimal(0))
    boxes = sum(n for _pk, _cost, n in lines)
    return {
        pk: (extra * (cost / value if value else Decimal(1) / boxes)).quantize(Decimal("0.001"), ROUND_HALF_UP)
        for pk, cost, _n in lines
    }


def receive(
    po: PurchaseOrder,
    deliveries: list[dict],
    extra: Decimal = Decimal(0),
    by=None,
    rate: Decimal | None = None,
    warehouse=None,
) -> PurchaseOrder:
    """A delivery against the order, into `warehouse` (default: the first): each {line_id, quantity, lot_number,
    expiry_date, shelf (optional)} lands as stock owed to the
    supplier at the order's price in QAR (at `rate`, the day's exchange rate, else the order's), plus its share of
    `extra` shipping and customs in QAR (from "Stock costs to spread")."""
    with transaction.atomic():
        po = PurchaseOrder.objects.select_for_update().get(pk=po.pk)
        if po.po_status not in ("sent", "partly_received"):
            raise ApiError(
                "order_not_open",
                _("%(po)s isn't waiting for a delivery. Send it first, or open the right order.") % {"po": po.number},
                409,
            )
        if rate is not None and po.currency_code != "QAR":
            po.exchange_rate = rate
            po.save(update_fields=["exchange_rate"])
        if po.rate is None:
            raise ApiError(
                "exchange_rate_needed",
                _("Enter today's exchange rate: QAR for one %(currency)s.") % {"currency": po.currency_code},
                fields={"exchange_rate": ["required"]},
            )
        lines = {line.pk: line for line in po.lines.select_related("sku__variant__product__category")}
        unknown = [d["line_id"] for d in deliveries if d["line_id"] not in lines]
        if unknown:
            raise ApiError("unknown_line", _("Some lines aren't on this order any more. Reload and try again."), 404)
        qar = {pk: (line.unit_cost * po.rate).quantize(Decimal("0.001"), ROUND_HALF_UP) for pk, line in lines.items()}
        shares = _shares([(d["line_id"], qar[d["line_id"]], d["quantity"]) for d in deliveries], extra)
        for d in deliveries:
            line = lines[d["line_id"]]
            stock.receive(
                line.sku,
                d["quantity"],
                d["lot_number"],
                d["expiry_date"],
                by,
                po.number,
                qar[line.pk],
                po.supplier,
                landed=shares[line.pk] if extra else None,
                purchase_order=po,
                warehouse=warehouse,
                shelf=d.get("shelf"),
            )
            PurchaseOrderLine.objects.filter(pk=line.pk).update(
                received_quantity=F("received_quantity") + d["quantity"]
            )
        done = not po.lines.filter(received_quantity__lt=F("quantity")).exists()
        po.po_status = "received" if done else "partly_received"
        po.closed_at = timezone.now() if done else None
        po.save(update_fields=["po_status", "closed_at"])
    return po


def close(po: PurchaseOrder) -> PurchaseOrder:
    """Nothing more is coming: cancelled if nothing arrived, else received as it stands."""
    if po.po_status in ("received", "cancelled"):
        raise ApiError("order_closed", _("%(po)s is already closed.") % {"po": po.number}, 409)
    arrived = po.lines.filter(received_quantity__gt=0).exists()
    po.po_status = "received" if arrived else "cancelled"
    po.closed_at = timezone.now()
    po.save(update_fields=["po_status", "closed_at"])
    return po
