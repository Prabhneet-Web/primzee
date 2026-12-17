"""Order rules: placement in one transaction, the status machine, cancellation, expiry and returns."""

import secrets
import uuid
from datetime import timedelta
from decimal import Decimal

from django.core import signing
from django.db import transaction
from django.utils import timezone
from django.utils.translation import gettext as _

from administration import store_settings
from core.errors import ApiError
from core.i18n import localized
from engagement.services import notify
from inventory import services as stock
from optical.models import MAKING
from optical.services import close_jobs, line_problem, open_job
from orders.models import CouponRedemption, Order, OrderAddress, OrderItem, OrderStatusHistory
from payments.models import Payment
from shopping.models import Cart, Coupon
from shopping.pricing import quote
from shopping.serializers import cart_items

# from -> allowed next states (design doc §6.2). Anything else is refused.
ALLOWED: dict[str, set[str]] = {
    "pending_payment": {"paid", "payment_failed", "cancelled"},
    "paid": {"processing", "cancelled"},
    "processing": {"packed", "cancelled"},
    "packed": {"shipped", "cancelled"},
    "shipped": {"delivered", "cancelled"},  # cancelled: refused / returned to sender
    "delivered": {"returned", "partially_returned"},
    "partially_returned": {"returned"},
}
CANCELLABLE = {"pending_payment", "paid", "processing"}  # by the shopper: before packing


def shopper_can_cancel(order: Order) -> bool:
    """Before packing, and before any prescription lenses on it are being made."""
    return order.order_status in CANCELLABLE and not any(
        item.lab_job.job_status in MAKING for item in order.items.all() if hasattr(item, "lab_job")
    )


def not_cancellable(order: Order) -> ApiError:
    """Why a shopper can't cancel, in words that fit where the order is."""
    status = order.order_status
    if status in CANCELLABLE:
        message = _("The lenses for this order are already being made. Contact us to change it.")
    elif status in ("cancelled", "payment_failed"):
        message = _("This order is already cancelled.")
    elif status == "shipped":
        message = _("This order is already on its way. Contact us to change it.")
    elif status in ("delivered", "partially_returned", "returned"):
        message = _("This order has been delivered. Contact us if something isn't right.")
    else:
        message = _("This order is already being packed. Contact us to change it.")
    return ApiError("not_cancellable", message, 409)


FAULTY = ("damaged", "wrong_item")  # the only reasons made-to-order glasses come back for

_ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ"  # no 0/O/1/I: read over the phone


def new_order_number() -> str:
    # Random, so order numbers can't be guessed or counted; unique index + retry covers the rare collision.
    while True:
        number = f"PRZ-{timezone.now():%y}-" + "".join(secrets.choice(_ALPHABET) for _ in range(6))
        if not Order.objects.filter(order_number=number).exists():
            return number


def order_token(order: Order) -> str:
    """Lets a guest open their own order (confirmation page, tracking) without an account."""
    return signing.dumps(order.order_number, salt="order-access")


def order_from_token(token: str) -> str | None:
    try:
        return signing.loads(token, salt="order-access", max_age=timedelta(days=90))
    except signing.BadSignature:
        return None


def transition(order: Order, to: str, by=None, note: str = "") -> None:
    if to == order.order_status:  # two people pressed the same step: the first already did it (round 4)
        raise ApiError(
            "already_done", _("This was already done, maybe by someone else. Refresh to see the order now."), 409
        )
    if to not in ALLOWED.get(order.order_status, set()):
        raise ApiError(
            "invalid_transition",
            _("This order can't be moved from %(from)s to %(to)s.") % {"from": order.order_status, "to": to},
            409,
        )
    OrderStatusHistory.objects.create(
        order=order, from_status=order.order_status, to_status=to, changed_by_user=by, note=note
    )
    order.order_status = to
    fields = ["order_status", "updated_at"]
    if to == "cancelled":
        order.cancelled_at = timezone.now()
        order.cancellation_reason = note[:255]
        fields += ["cancelled_at", "cancellation_reason"]
    order.save(update_fields=fields)
    if to in ("cancelled", "payment_failed"):  # every way an order ends unsold gives back what it held
        from payments.giftcards import restore as refund_gift_card
        from shopping.rewards import restore
        from wallet.services import restore as refund_wallet

        restore(order)
        refund_gift_card(order)
        refund_wallet(order)
        close_jobs(order)


def place_order(
    cart: Cart,
    *,
    user,
    phone: str,
    email: str,
    address: dict,
    method_code: str,
    payment_method: str,
    customer_note: str = "",
    marketing_opt_in: bool = False,
    pickup_point_id: int | None = None,
    delivery_date=None,
    delivery_slot_id: int | None = None,
    use_points: int = 0,
    gift_card: str = "",
    use_wallet: Decimal = Decimal(0),
    channel: str = "",
    utm: tuple[str, str, str] = ("", "", ""),
    expected_amount_due: Decimal | None = None,
    expected_total: Decimal | None = None,
) -> Order:
    from identity.services import order_phones
    from shopping.pricing import money
    from shopping.services import sellable

    with transaction.atomic():
        # Two "Place order" at once (two tabs, a double tap): the second waits here, then finds the bag already
        # ordered rather than placing it again.
        locked = Cart.objects.select_for_update().filter(pk=cart.pk, cart_status="active").first()
        if locked is None:
            raise ApiError("empty_cart", _("Your bag is empty. Add something to continue."))
        cart = locked
        if cart.coupon_id:  # two bags using a code at once take turns, so its limits are counted one after the other
            Coupon.objects.select_for_update().filter(pk=cart.coupon_id).first()
        items = list(cart_items(cart))
        if not items:
            raise ApiError("empty_cart", _("Your bag is empty. Add something to continue."))
        gone = next((i for i in items if not sellable(i.sku)), None)
        if gone:  # switched off or archived by staff since it went in the bag
            name = (
                f"{localized(gone.sku.variant.product, 'product_name')} {localized(gone.sku.variant, 'variant_name')}"
            )
            raise ApiError(
                "sku_unavailable",
                _("%(name)s is no longer available. Remove it from your bag to continue.") % {"name": name},
                409,
                fields={"sku_code": ["unavailable"]},
            )
        for i in items:
            if problem := line_problem(i):  # expired, or the shop stopped offering them, since it went in the bag
                raise ApiError(
                    "lenses_unavailable",
                    f"{localized(i.sku.variant.product, 'product_name')}: {problem}",
                    409,
                    fields={"sku_code": ["lenses"]},
                )
        if use_points and user:  # one order at a time spends this shopper's points
            type(user).objects.select_for_update().filter(pk=user.pk).first()
        priced = quote(
            cart,
            method_code=method_code,
            payment_method=payment_method,
            user=user,
            phone=phone,
            items=items,
            points=use_points if user else 0,
            gift_card=gift_card,
            use_wallet=use_wallet,
        )
        if use_wallet and priced.wallet_error:
            raise ApiError("wallet_unavailable", priced.wallet_error, fields={"use_wallet": ["unavailable"]})
        if gift_card.strip() and priced.gift_card_error:
            raise ApiError("gift_card_unavailable", priced.gift_card_error, fields={"gift_card_code": ["unavailable"]})
        if use_points and priced.points_error:
            raise ApiError("points_unavailable", priced.points_error, fields={"use_points": ["unavailable"]})
        if not priced.method or priced.method.method_code != method_code:
            asked = next((o for o in priced.options if o.method.method_code == method_code), None)
            raise ApiError(
                "shipping_unavailable",
                (asked and asked.note) or _("That delivery option isn't available. Choose another."),
                fields={"shipping_method_code": ["unavailable"]},
            )
        if payment_method not in priced.payment_methods:
            raise ApiError(
                "payment_method_unavailable",
                _("That payment method isn't available right now. Choose another."),
                fields={"payment_method": ["unavailable"]},
            )
        stored = priced.gift_card_amount + priced.wallet_amount  # paid from a gift card and/or the wallet
        due = priced.total - stored  # what's left for the card or cash
        covered = due == 0  # nothing else to pay: a gift card, the wallet or a 100% code paid it all
        # Both what's left to pay and the total: with the wallet or a gift card paying it all, "0 to pay" hid a
        # changed price or a dropped code (round 4).
        same = lambda a, b: money(a, priced.currency) == money(b, priced.currency)  # noqa: E731
        as_shown = (
            expected_amount_due is not None
            and same(due, expected_amount_due)
            and (expected_total is None or same(priced.total, expected_total))
        )
        # A code on the bag that doesn't apply: refused with its reason when the shopper was counting on it, but left
        # out when the total they saw already had no discount for it (it can't block every order).
        if cart.coupon_id and priced.coupon_error and not as_shown:
            raise ApiError("coupon_invalid", priced.coupon_error, fields={"coupon_code": ["invalid"]})
        if expected_amount_due is not None and not as_shown:
            # The bag changed in another tab or on another device, or a price changed, since the total was shown.
            raise ApiError(
                "total_changed",
                _("Your bag or its prices changed. Check the new total, then place your order."),
                409,
            )
        cod = payment_method == "cash_on_delivery" and due > 0
        if cod and not priced.cod_available:
            raise ApiError(
                "cod_unavailable",
                priced.cod_unavailable_reason
                or _("Cash on delivery isn't available for this order. Pay by card instead."),
            )
        # A mistyped number can't place an order: its mobile is confirmed by a WhatsApp code first (always for cash on
        # delivery; for every order while the store setting is on).
        if (cod or store_settings.get("verify_phone_for_orders")) and not (
            user and ((user.phone_number == phone and user.phone_verified_at) or phone in order_phones(user))
        ):
            raise ApiError(
                "phone_not_verified",
                _("Verify your mobile number by WhatsApp to pay on delivery.")
                if cod
                else _("Confirm your mobile number with the WhatsApp code we send, then place your order."),
                403,
                fields={"phone_number": ["not_verified"]},
            )
        point, slot, address = _where(
            priced.method, address, pickup_point_id, delivery_date, delivery_slot_id, priced.making_days
        )
        from shipping.delivery import arrives_by, same_day_reaches

        if priced.method and priced.method.estimated_days_max == 0 and not same_day_reaches(address.get("city", "")):
            areas = ", ".join(a["en"] for a in store_settings.get("same_day_areas"))
            raise ApiError(
                "same_day_area",
                _("Same-day delivery reaches %(areas)s. Choose another delivery option, or check the city.")
                % {"areas": areas},
                fields={"city": ["outside_area"]},
            )

        order = Order.objects.create(
            order_number=new_order_number(),
            user=user,
            customer_email=email,
            customer_phone=phone,
            promised_by=arrives_by(priced.method, timezone.now(), delivery_date if slot else None, priced.making_days),
            order_status="processing" if cod else "pending_payment",
            payment_status="unpaid",
            currency_code=priced.currency,
            subtotal_amount=priced.subtotal,
            discount_amount=priced.discount,
            shipping_amount=priced.shipping,
            cod_fee_amount=priced.cod_fee,
            tax_amount=Decimal("0"),
            total_amount=priced.total,
            coupon=priced.coupon,
            points_redeemed=priced.points_used,
            points_discount_amount=priced.points_discount,
            shipping_method=priced.method,
            customer_note=customer_note[:500],
            pickup_point=point,
            delivery_date=delivery_date if slot else None,
            delivery_slot=slot,
            channel=channel,
            utm_source=utm[0],
            utm_medium=utm[1],
            utm_campaign=utm[2],
        )
        OrderAddress.objects.create(order=order, address_type="shipping", **address)
        expires = timezone.now() + timedelta(minutes=int(store_settings.get("reservation_minutes")))
        for line in priced.lines:
            sku = line.item.sku
            item = OrderItem.objects.create(
                order=order,
                sku=sku,
                product_name=sku.variant.product.product_name,
                variant_name=sku.variant.variant_name,
                sku_code=sku.sku_code,
                unit_price_amount=line.unit_price,
                quantity=line.quantity,
                discount_amount=line.discount,
                line_total_amount=line.total,
                from_tryon=line.item.from_tryon,
                prescription=line.item.prescription,
            )
            if line.item.lens_package_id:
                open_job(item, line.item)
            stock.reserve(order, sku, line.quantity, expires)  # any shortfall raises 409 and rolls everything back
        if priced.gift_card_amount:
            from payments.giftcards import spend

            spend(order, priced.gift_card_code, priced.gift_card_amount)
        if priced.wallet_amount:
            from wallet.services import spend as pay_from_wallet

            pay_from_wallet(order, user, priced.wallet_amount)
        if priced.points_used:
            from shopping.rewards import redeem

            redeem(order, priced.points_used)
        if user:  # lines marked "subscribe & reorder" become plans (guests have no account to remind)
            from shopping.reorders import plans_from_order

            plans_from_order(order, priced.lines)
        if priced.coupon:
            CouponRedemption.objects.create(
                coupon=priced.coupon, order=order, user=user, discount_amount=priced.discount
            )
        OrderStatusHistory.objects.create(order=order, to_status=order.order_status, changed_by_user=user)
        if cod:
            stock.commit(order)
            Payment.objects.create(
                order=order,
                payment_provider="cod",
                payment_method="cash_on_delivery",
                amount=due,
                currency_code=order.currency_code,
                idempotency_key=uuid.uuid4(),
            )
        if user and marketing_opt_in and not user.marketing_opt_in_at:
            user.marketing_opt_in_at = timezone.now()
            user.save(update_fields=["marketing_opt_in_at", "updated_at"])
        if covered:  # no payment page: the order goes straight to packing
            mark_paid(order)
        cart.cart_status = "converted"
        cart.save(update_fields=["cart_status", "updated_at"])
        transaction.on_commit(lambda: notify(order, "order.placed"))
    return order


def _where(method, address: dict, pickup_point_id, delivery_date, delivery_slot_id, making_days: int = 0):
    """The pickup point or delivery window the method needs, checked (inside the order's transaction)."""
    from shipping import delivery
    from shipping.models import DeliverySlot

    if delivery.is_pickup(method):
        point = delivery.pickup_points().filter(pk=pickup_point_id).first() if pickup_point_id else None
        if point is None:
            raise ApiError(
                "pickup_point_required",
                _("Choose where you'll collect your order."),
                fields={"pickup_point_id": ["required"]},
            )
        empty = dict.fromkeys(("zone_number", "street_number", "building_number", "unit_number"), "")
        snapshot = {**empty, "city": point.city, "address_line": f"{point.point_name}, {point.address_text}"[:255]}
        return point, None, {**address, **snapshot, "latitude": None, "longitude": None}
    if not address.get("city"):
        raise ApiError("validation_failed", _("Enter your city."), fields={"city": ["required"]})
    if not delivery.delivery_days(method, making_days=making_days):
        return None, None, address
    # Lock the window's row: two shoppers can't both take its last place.
    slot = DeliverySlot.objects.select_for_update().filter(pk=delivery_slot_id, is_active=True).first()
    if slot is None or delivery_date is None:
        raise ApiError(
            "delivery_window_required",
            _("Choose a delivery day and time."),
            fields={"delivery_slot_id": ["required"]},
        )
    if not delivery.window_open(method, delivery_date, slot, making_days):
        raise ApiError(
            "delivery_window_full",
            _("That delivery time has just filled up. Choose another."),
            409,
            fields={"delivery_slot_id": ["unavailable"]},
        )
    return None, slot, address


def mark_paid(order: Order) -> None:
    """Called by the payment webhook only: the app or website can never mark an order paid."""
    transition(order, "paid")
    order.payment_status, order.paid_at = "paid", timezone.now()
    order.save(update_fields=["payment_status", "paid_at", "updated_at"])
    stock.commit(order)
    transition(order, "processing")
    transaction.on_commit(lambda: notify(order, "order.paid"))


def mark_payment_failed(order: Order) -> None:
    stock.release(order)
    transition(order, "payment_failed", note="payment failed at the gateway")


def cancel(order: Order, *, by=None, reason: str = "", refund_to: str = "original") -> None:
    """Shoppers cancel before packing; staff any time before delivery. Stock goes back; a paid order gets a refund."""
    from payments.models import Refund

    with transaction.atomic():
        # Two taps at once: the second waits here, then finds the order already cancelled (one refund, not two).
        order.refresh_from_db(from_queryset=Order.objects.select_for_update())
        if by is not None and not by.is_staff and not shopper_can_cancel(order):
            raise not_cancellable(order)
        stock.release(order)
        if order.order_status in ("packed", "shipped"):  # staff only: refused or returned to sender
            from shipping.services import unpack  # fulfilment builds on orders; imported here to avoid the cycle

            unpack(order, by, reason or "cancelled after packing")
        was_paid = order.payment_status == "paid"
        transition(order, "cancelled", by=by, note=reason or "cancelled")
        Payment.objects.filter(order=order, payment_status="initiated").update(payment_status="cancelled")
        if was_paid:
            # The gift card part went back onto the card (transition); the rest goes back to how it was paid.
            payment = (
                order.payments.filter(payment_status="captured")
                .exclude(payment_method__in=["gift_card", "wallet"])
                .first()
            )
            if payment:  # finance completes it through the gateway, unless the shopper chose wallet credit
                refund = Refund.objects.create(
                    payment=payment,
                    order=order,
                    refund_to="wallet" if refund_to == "wallet" and order.user_id else "original",
                    refund_amount=payment.amount,
                    refund_reason=reason or "order cancelled",
                    requested_by_user=by,
                )
                if refund.refund_to == "wallet":
                    from payments.services import issue_refund

                    issue_refund(refund)
        transaction.on_commit(lambda: notify(order, "order.cancelled"))


def expire_unpaid() -> int:
    """Celery beat (every minute): unpaid card orders past their hold give their stock back."""
    expired = 0
    stale = Order.objects.filter(
        order_status="pending_payment",
        reservations__reservation_status="active",
        reservations__expires_at__lt=timezone.now(),
    ).distinct()
    for order_id in stale.values_list("pk", flat=True):
        with transaction.atomic():
            order = Order.objects.select_for_update().get(pk=order_id)
            if order.order_status != "pending_payment":
                continue  # paid in the meantime
            stock.release(order, "expired")
            transition(order, "cancelled", note="payment not completed in time")
            Payment.objects.filter(order=order, payment_status="initiated").update(payment_status="cancelled")
            expired += 1
    return expired


def request_return(
    order: Order,
    lines: list[tuple[str, int]],
    reason: str,
    user=None,
    refund_to: str = "original",
    reason_code: str = "other",
    bank: tuple[str, str] = ("", ""),
):
    """A return request for unopened boxes; staff approve and receive it, finance refunds (PRIMZEE Admin). `bank`:
    the account name and IBAN a cash order's refund goes to."""
    from django.db.models import Sum

    from shipping.models import Return, ReturnItem

    items: dict[str, OrderItem] = {}
    for row in order.items.select_related("lab_job"):
        items.setdefault(row.sku_code, row)  # apps from before prescription glasses send the SKU code alone
        items[row.line_key] = row
    made = [items[code] for code, _n in lines if code in items and hasattr(items[code], "lab_job")]
    if made and reason_code not in FAULTY:
        raise ApiError(
            "made_to_order",
            _("Glasses made with your prescription can only come back if something is wrong with them."),
            fields={"reason_code": ["made_to_order"]},
        )
    with transaction.atomic():
        Order.objects.select_for_update().filter(pk=order.pk).first()  # a double tap waits, then counts this one
        ret = Return.objects.create(
            return_number="RET-" + new_order_number()[4:],
            order=order,
            user=user,
            reason_code=reason_code,
            return_reason=reason[:255],
            refund_to="wallet" if refund_to == "wallet" and order.user_id else "original",
            refund_account_name=bank[0][:120],
            refund_iban=bank[1],
        )
        for code, quantity in lines:
            item = items.get(code)
            already = (
                ReturnItem.objects.filter(
                    order_item=item,
                    return_request__return_status__in=["requested", "approved", "received", "refunded", "closed"],
                ).aggregate(n=Sum("quantity"))["n"]
                or 0
                if item
                else 0
            )
            if item is None or quantity > item.quantity - already:
                raise ApiError(
                    "invalid_return_item",
                    _("Some of these are already on a return. You can return up to %(left)s more.")
                    % {"left": item.quantity - already}
                    if item and already
                    else _("You can't return more than you ordered."),
                    fields={code: ["too_many"]},
                )
            ReturnItem.objects.create(return_request=ret, order_item=item, quantity=quantity, item_condition="unopened")
    return ret
