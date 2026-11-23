"""The database itself refuses bad money and stock states (schema.sql CHECKs), whatever the Python code does."""

from decimal import Decimal

import pytest
from django.db import IntegrityError, connection, transaction

from catalog.models import ProductAttributeValue, Sku
from identity.models import Role
from inventory.models import InventoryItem, InventoryLot

pytestmark = pytest.mark.django_db


@pytest.fixture
def seeded():
    """The session seed (conftest) already loaded the demo catalogue."""


def _rejected(sql: str, *params) -> bool:
    try:
        with transaction.atomic(), connection.cursor() as cursor:
            cursor.execute(sql, params)
    except IntegrityError:
        return True
    return False


def test_stock_can_never_be_oversold(seeded):
    item = InventoryItem.objects.filter(quantity_on_hand=25)[0]
    assert _rejected("UPDATE inventory_items SET quantity_reserved = 26 WHERE id = %s", item.pk)
    assert not _rejected("UPDATE inventory_items SET quantity_reserved = 25 WHERE id = %s", item.pk)


def test_order_totals_must_add_up(seeded):
    with connection.cursor() as cursor:
        cursor.execute("SELECT id FROM shipping_methods LIMIT 1")
        method = cursor.fetchone()[0]
    insert = (
        "INSERT INTO orders (order_number, customer_phone, subtotal_amount, discount_amount, shipping_amount,"
        " tax_amount, total_amount, shipping_method_id) VALUES (%s, '+97455550101', 100, 10, 25, 0, %s, %s)"
    )
    assert _rejected(insert, "PRZ-T-1", 100, method)  # 100 - 10 + 25 = 115, not 100
    assert not _rejected(insert, "PRZ-T-2", 115, method)


def test_attribute_values_hold_exactly_one_value(seeded):
    value = ProductAttributeValue.objects.filter(option__isnull=False)[0]
    assert _rejected("UPDATE product_attribute_values SET value_text = 'x' WHERE id = %s", value.pk)
    assert _rejected("UPDATE product_attribute_values SET option_id = NULL WHERE id = %s", value.pk)


def test_compare_at_price_must_be_above_price(seeded):
    sku = Sku.objects.filter(compare_at_amount__isnull=False)[0]
    assert _rejected("UPDATE skus SET compare_at_amount = price_amount WHERE id = %s", sku.pk)


def test_seed_keeps_lots_in_step_with_stock_and_links_every_shade_to_try_on(seeded):
    for item in InventoryItem.objects.all():
        assert item.quantity_on_hand == sum(
            lot.quantity_on_hand for lot in InventoryLot.objects.filter(inventory_item=item)
        )
    assert Sku.objects.count() == 720
    assert all(hasattr(sku.variant, "vto_asset") for sku in Sku.objects.select_related("variant__vto_asset")[:30])
    assert Sku.objects.filter(price_amount=Decimal("129")).exists()


def test_roles_are_synced_from_code():
    assert Role.objects.get(role_code="super_admin").permissions.count() > 20
    assert (
        not Role.objects.get(role_code="customer_support").permissions.filter(permission_code="orders.refund").exists()
    )
