"""Carts: a guest cart is found by its token (X-Cart-Token) and merged into the user's cart at sign-in."""

import uuid
from decimal import Decimal

from django.db import transaction
from django.db.models import Q, Sum
from django.utils.translation import gettext as _

from catalog.models import Sku
from core.errors import ApiError
from identity.services import latin_digits
from inventory import services as stock
from shopping.models import Cart, CartItem, Coupon

MAX_PER_LINE = 20  # cart_items CHECK


def _token(raw: str | None) -> uuid.UUID | None:
    try:
        return uuid.UUID(raw) if raw else None
    except ValueError:
        return None


def find_cart(user, token: str | None, *, create: bool = False) -> Cart | None:
    guest_token = _token(token)
    guests = (
        Cart.objects.filter(cart_token=guest_token, cart_status="active", user__isnull=True)
        if guest_token
        else Cart.objects.none()
    )
    if user is None or not user.is_authenticated:
        return guests.first() or (Cart.objects.create() if create else None)
    with transaction.atomic():
        # Locked: of several requests right after sign-in, only the first still finds a guest bag to take over.
        guest = guests.select_for_update().first()
        mine = Cart.objects.select_for_update().filter(user=user, cart_status="active").first()
        if guest and mine is None:
            guest.user = user  # adopt the guest cart
            guest.save(update_fields=["user", "updated_at"])
            return guest
        if guest and mine:
            _merge(guest, into=mine)
        if mine is None and create:
            mine = Cart.objects.create(user=user)
        return mine


def _merge(guest: Cart, into: Cart) -> None:
    for item in guest.items.filter(lens_package=None):  # lenses need an account, so a guest bag has none
        line, made = CartItem.objects.get_or_create(
            cart=into,
            sku=item.sku,
            lens_package=None,
            defaults={"quantity": item.quantity, "reorder_every_days": item.reorder_every_days},
        )
        if not made:
            line.quantity = min(MAX_PER_LINE, line.quantity + item.quantity)
            line.reorder_every_days = line.reorder_every_days or item.reorder_every_days
            line.save(update_fields=["quantity", "reorder_every_days", "updated_at"])
    if guest.coupon_id and not into.coupon_id:
        into.coupon_id = guest.coupon_id
        into.save(update_fields=["coupon", "updated_at"])
    guest.cart_status = "abandoned"
    guest.save(update_fields=["cart_status", "updated_at"])


def sellable_skus():
    return Sku.objects.filter(
        sku_status="active",
        variant__variant_status="active",
        variant__product__product_status="active",
        variant__product__deleted_at__isnull=True,
        variant__product__category__is_active=True,
    )


def sellable(sku: Sku) -> bool:
    """The same rule as sellable_skus(), on a row already loaded with its variant, product and category."""
    product = sku.variant.product
    return (
        sku.sku_status == "active"
        and sku.variant.variant_status == "active"
        and product.product_status == "active"
        and product.deleted_at is None
        and product.category.is_active
    )


def _sku(code: str) -> Sku:
    sku = sellable_skus().select_related("variant__product__category").filter(sku_code=code).first()
    if sku is None:
        raise ApiError(
            "sku_unavailable", _("This item is no longer available."), 404, fields={"sku_code": ["unavailable"]}
        )
    return sku


def _check_stock(sku: Sku, quantity: int, cart: Cart, line: CartItem | None = None) -> None:
    """`quantity` on this line, plus what the bag's other lines hold of the same item (a frame with two pairs of
    lenses is two lines)."""
    others = cart.items.filter(sku=sku)
    if line is not None:
        others = others.exclude(pk=line.pk)
    left = max(0, stock.available(sku) - (others.aggregate(n=Sum("quantity"))["n"] or 0))
    if quantity > left:
        raise stock.insufficient(sku, left)


def _line(cart: Cart, key: str) -> CartItem | None:
    """A bag line by CartItem.line_key. A plain SKU code also finds glasses with lenses (apps from before them)."""
    code, _sep, pk = key.partition("~")
    lines = CartItem.objects.select_for_update(of=("self",)).filter(cart=cart, sku__sku_code=code)
    if pk:
        return lines.filter(pk=int(pk) if pk.isdigit() else 0).first()
    return lines.order_by("-lens_package_id").first()  # PostgreSQL sorts "no lenses" first when descending


@transaction.atomic
def add_items(
    cart: Cart, lines: list[tuple[str, int]], reorder_every_days: int | None = None, from_tryon: bool = False
) -> None:
    """Adds boxes; `reorder_every_days` marks these lines "subscribe & reorder" (a later add without it keeps it),
    and `from_tryon` marks them as chosen in the virtual try-on (kept, too)."""
    from engagement.services import count

    for code, quantity in lines:
        sku = _sku(code)
        every = reorder_every_days if sku.variant.product.category.can_reorder else None  # a frame isn't used up
        line = CartItem.objects.select_for_update().filter(cart=cart, sku=sku, lens_package=None).first()
        wanted = min(MAX_PER_LINE, (line.quantity if line else 0) + quantity)
        _check_stock(sku, wanted, cart, line)
        if line:
            line.quantity = wanted
            line.reorder_every_days = every or line.reorder_every_days
            line.from_tryon = line.from_tryon or from_tryon
            line.save(update_fields=["quantity", "reorder_every_days", "from_tryon", "updated_at"])
        else:
            CartItem.objects.create(
                cart=cart, sku=sku, quantity=wanted, reorder_every_days=every, from_tryon=from_tryon
            )
        count("bag_add", sku.variant.product_id)  # only once the boxes are in the bag (stock checked)
        if from_tryon:
            count("tryon_add", sku.variant.product_id)


@transaction.atomic
def add_glasses(cart: Cart, user, code: str, quantity: int, lenses: dict, from_tryon: bool = False) -> None:
    """A frame made up with prescription lenses: always a line of its own (`lenses`: optical.services.set_lenses)."""
    from engagement.services import count
    from optical.services import set_lenses

    sku = _sku(code)
    _check_stock(sku, quantity, cart)
    set_lenses(CartItem(cart=cart, sku=sku, quantity=quantity, from_tryon=from_tryon), user, **lenses)
    count("bag_add", sku.variant.product_id)
    if from_tryon:
        count("tryon_add", sku.variant.product_id)


@transaction.atomic
def update_item(
    cart: Cart, key: str, quantity: int, replace_with: str | None = None, lenses: dict | None = None, user=None
) -> CartItem:
    """Sets a line's quantity; replace_with swaps the SKU (e.g. a different power), merging if already in the bag;
    `lenses` changes a frame's prescription lenses."""
    from optical.services import set_lenses

    line = _line(cart, key)
    if line is None:
        raise ApiError("not_in_cart", _("That item isn't in your bag any more."), 404)
    if replace_with and replace_with != line.sku.sku_code:
        target = _sku(replace_with)
        existing = (
            None if line.lens_package_id else CartItem.objects.filter(cart=cart, sku=target, lens_package=None).first()
        )
        wanted = min(MAX_PER_LINE, quantity + (existing.quantity if existing else 0))
        _check_stock(target, wanted, cart, existing)
        if existing:
            existing.quantity = wanted
            existing.save(update_fields=["quantity", "updated_at"])
            line.delete()
            return existing
        line.sku, line.quantity = target, wanted
        line.save(update_fields=["sku", "quantity", "updated_at"])
        return line
    _check_stock(line.sku, quantity, cart, line)
    line.quantity = quantity
    line.save(update_fields=["quantity", "updated_at"])
    if lenses:
        set_lenses(line, user, **lenses)
    return line


def set_reorder(line: CartItem, days: int | None) -> None:
    """Turns "subscribe & reorder" on (every `days`) or off (None) for one bag line."""
    line.reorder_every_days = days
    line.save(update_fields=["reorder_every_days", "updated_at"])


@transaction.atomic
def remove_item(cart: Cart, key: str) -> None:
    if line := _line(cart, key):
        line.delete()


def set_coupon(cart: Cart, code: str | None, user=None) -> None:
    """Attaches a code; None removes it. A code that can't apply to this shopper (expired, first order only, used
    up, a wallet-credit code) is refused and never kept, so it can't sit on the bag blocking the order. A code that
    needs a bigger bag is kept: the quote says how much more to add."""
    from shopping.pricing import coupon_problem

    if code is None:
        cart.coupon = None
    else:
        coupon = (
            Coupon.objects.select_related("promotion").filter(Q(coupon_code=latin_digits(code).strip().upper())).first()
        )
        if coupon is None:
            raise ApiError(
                "invalid_coupon",
                _("That code isn't valid. Check the spelling and try again."),
                fields={"coupon_code": ["invalid"]},
            )
        if coupon.promotion.promotion_type == "wallet_credit":
            problem = _("This code adds credit to your wallet: add it in your account, under Wallet.")
        else:
            rows = cart.items.select_related("sku", "lens_package")
            subtotal = sum((i.unit_price * i.quantity for i in rows), Decimal(0))
            minimum = coupon.promotion.minimum_order_amount
            problem = coupon_problem(coupon, subtotal, user, user.phone_number if user else "")
            if minimum and subtotal < minimum:
                problem = ""  # kept: the quote asks for the rest
        if problem:
            raise ApiError("invalid_coupon", problem, fields={"coupon_code": ["invalid"]})
        cart.coupon = coupon
    cart.save(update_fields=["coupon", "updated_at"])
