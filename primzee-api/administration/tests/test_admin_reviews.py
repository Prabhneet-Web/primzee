import pytest

from administration.tests.test_admin_orders import client_for, cod_order, staff
from administration.tests.test_admin_returns import delivered

pytestmark = pytest.mark.django_db


def test_only_delivered_buyers_review_and_only_approved_reviews_show(api):
    order = cod_order()
    shopper = client_for(order.user)
    item = order.items.get()
    url = f"/api/v1/store/orders/{order.order_number}/reviews"
    review = {
        "sku_code": item.sku_code,
        "rating": 5,
        "review_title": "Natural",
        "review_body": "Looks like my own eyes.",
    }
    early = shopper.post(url, review, format="json")
    assert early.status_code == 409 and early.json()["error"]["code"] == "not_reviewable"

    delivered(order)
    reviewed = lambda: shopper.get(f"/api/v1/store/orders/{order.order_number}").json()["items"][0]["reviewed"]  # noqa: E731
    assert reviewed() is False
    assert api.post(url, review, format="json").status_code == 401  # needs the account, not just the order
    assert shopper.post(url, review, format="json").json() == {"review_status": "pending"}
    assert reviewed() is True  # the order page shows "Reviewed" instead of a form that would be refused
    again = shopper.post(url, review, format="json")
    assert again.status_code == 409 and again.json()["error"]["code"] == "already_reviewed"

    slug = item.sku.variant.product.product_slug
    public = lambda: api.get(f"/api/v1/store/products/{slug}/reviews").json()["results"]  # noqa: E731
    assert public() == []  # not until a moderator approves it
    assert staff("inventory_manager").get("/api/v1/admin/reviews").status_code == 403
    moderator = staff("customer_support")
    (pending,) = moderator.get("/api/v1/admin/reviews").json()["results"]
    assert pending["verified"] is True and pending["rating"] == 5
    moderator.put(f"/api/v1/admin/reviews/{pending['id']}", {"review_status": "approved"}, format="json")
    assert [r["review_title"] for r in public()] == ["Natural"]
    assert api.get(f"/api/v1/store/products/{slug}").json()["rating"] == {"average": "5.00", "count": 1}


def test_questions_show_once_answered_and_the_asker_is_emailed(api, mailoutbox, django_capture_on_commit_callbacks):
    from catalog.models import Product
    from identity.models import User

    slug = Product.objects.filter(product_status="active").values_list("product_slug", flat=True)[0]
    asker = User.objects.create_user(email="huda@example.com", first_name="Huda", last_name="Saleh")
    shopper = client_for(asker)
    ask = {"product_slug": slug, "question_text": "Do these suit very dark brown eyes?"}
    assert api.post("/api/v1/store/questions", ask, format="json").status_code == 401  # signed-in shoppers only
    assert shopper.post("/api/v1/store/questions", {**ask, "question_text": "Hi?"}, format="json").status_code == 400
    assert shopper.post("/api/v1/store/questions", ask, format="json").status_code == 201

    public = lambda: api.get(f"/api/v1/store/products/{slug}/questions").json()["results"]  # noqa: E731
    assert public() == []  # not until staff answer it
    moderator = staff("customer_support")
    (pending,) = moderator.get("/api/v1/admin/questions").json()["results"]
    url = f"/api/v1/admin/questions/{pending['id']}"
    blank = moderator.put(url, {"question_status": "published"}, format="json")
    assert blank.status_code == 400 and blank.json()["error"]["code"] == "answer_required"
    answer = {"question_status": "published", "answer_text": "Yes: the Bold effect shows best on dark eyes."}
    with django_capture_on_commit_callbacks(execute=True):
        assert moderator.put(url, answer, format="json").status_code == 200
    (shown,) = public()
    assert shown["asker_name"] == "Huda S" and shown["answer_text"].startswith("Yes")
    assert len(mailoutbox) == 1 and "Bold effect" in mailoutbox[0].body
    with django_capture_on_commit_callbacks(execute=True):
        moderator.put(url, {**answer, "answer_text": "Yes, especially the Bold effect."}, format="json")
    assert len(mailoutbox) == 1  # an edit isn't emailed again
