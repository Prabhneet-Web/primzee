import pytest

from administration.tests.test_admin_orders import cod_order, staff
from catalog.models import Product

pytestmark = pytest.mark.django_db


def search(client, q, **headers):
    r = client.get("/api/v1/admin/search", {"q": q}, **headers)
    assert r.status_code == 200, r.json()
    return [(h["kind"], h["key"], h["title"]) for h in r.json()]


def test_one_search_finds_orders_products_and_settings_lists_for_the_roles_allowed(api):
    order = cod_order()
    admin, support, keeper = staff("super_admin"), staff("customer_support"), staff("inventory_manager")

    by_number = search(admin, order.order_number[-6:])
    assert ("order", order.order_number, order.order_number) in by_number
    assert ("order", order.order_number, order.order_number) in search(admin, "55551234")  # by phone

    product = Product.objects.filter(product_status="active").order_by("pk")[0]
    assert ("product", str(product.pk), product.product_name) in search(admin, product.product_name[:5])
    assert any(k == "delivery" for k, _key, _title in search(admin, "standard"))  # a delivery option

    # Each role sees only what it can open: support finds the order, not delivery settings; stock staff no orders.
    assert ("order", order.order_number, order.order_number) in search(support, order.order_number)
    assert not any(k == "delivery" for k, _key, _title in search(support, "standard"))
    assert not any(k == "order" for k, _key, _title in search(keeper, order.order_number))

    assert search(admin, "x") == []  # too short to search
    assert staff("customer_support", "no-dash@example.com").get("/api/v1/admin/search?q=ab").status_code == 200
