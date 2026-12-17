"""Prescription glasses, end to end: the owner's glasses document (2026-12-16) and the categories plan, phase 5.
A frame is sold with lenses made for one person: the optician checks the prescription, the lab makes them, the pair
is checked again, and only then can the order be packed."""

from datetime import timedelta
from decimal import Decimal

import pytest
from django.utils import timezone
from rest_framework.test import APIClient

from administration.models import AuditLog, StoreSetting
from administration.tests.test_admin_orders import client_for, staff
from catalog.models import ProductAttributeValue
from catalog.tests.test_categories import make, switch
from engagement.models import Notification
from identity.models import Prescription, User
from optical.models import JobStatus, LabJob, Laboratory, LensExtra, LensPackage
from orders.models import Order
from orders.tests.test_orders import place
from shipping.models import ShippingMethod

pytestmark = pytest.mark.django_db
STORE, ADMIN = "/api/v1/store", "/api/v1/admin"
FRAME = "FR-DOH-BLACK-52-18-145"
LENSES = f"{STORE}/products/doha-round/lenses"
PNG = b"\x89PNG\r\n\x1a\n" + b"\x00" * 64


@pytest.fixture
def owner():
    return staff("super_admin", "owner@example.com")


@pytest.fixture
def frame(owner):
    """A live frame that takes single vision lenses up to ±8.00 (not bifocal or progressive), 5 in stock."""
    switch(owner, "glasses", True)
    details: dict[str, object] = {"glasses_type": "optical", "frame_shape": "round", "rim_type": "full"}
    details |= {"rx_ready": True, "rx_max_power": 8}
    sizes = [{"frame_lens_width": 52, "frame_bridge": 18, "frame_temple": 145, "frame_lens_height": 40}]
    return make(owner, "glasses", details, "FR-DOH-BLACK", sizes)


@pytest.fixture
def lab():
    return Laboratory.objects.create(lab_name="Doha Optical Lab")


@pytest.fixture
def lenses(lab):
    """Clear 1.50 (anti-reflective included; blue light, photochromic or polarised for more), Thin 1.67, a
    progressive."""
    ar = LensExtra.objects.create(extra_name="Anti-reflective", extra_name_ar="مضاد للانعكاس")
    blue = LensExtra.objects.create(extra_name="Blue light", price_amount=50)
    photo = LensExtra.objects.create(extra_name="Photochromic", extra_group="tint", price_amount=150)
    polar = LensExtra.objects.create(extra_name="Polarised", extra_group="tint", price_amount=120)
    clear = LensPackage.objects.create(
        package_name="Clear", lens_index="1.50", price_amount=150, cost_amount=60, laboratory=lab, days_to_make=4
    )
    clear.included.set([ar])
    clear.extras.set([blue, photo, polar])
    thin = LensPackage.objects.create(
        package_name="Thin",
        lens_index="1.67",
        price_amount=350,
        sphere_min=-10,
        sphere_max=6,
        cylinder_max=4,
        suggest_from=4,
    )
    thin.included.set([ar])
    LensPackage.objects.create(
        package_name="Progressive", vision_type="progressive", lens_index="1.60", price_amount=600
    )
    return {"clear": clear, "thin": thin, "ar": ar, "blue": blue, "photo": photo, "polar": polar}


def shopper(phone="+97455551234") -> tuple[User, APIClient]:
    user = User.objects.create_user(phone_number=phone, phone_verified_at=timezone.now(), first_name="Noor")
    return user, client_for(user)


RX = {
    "profile_name": "Mine",
    "right_sphere": "-2.50",
    "left_sphere": "-2.00",
    "right_cylinder": "-0.75",
    "right_axis": 180,
    "pd": "63",
    "consent": True,
}


def saved(client, **values) -> dict:
    made = client.post(f"{STORE}/me/prescriptions", {**RX, **values}, format="json")
    assert made.status_code == 201, made.json()
    return made.json()


def with_lenses(client, rx_id: int, package: LensPackage, extras=(), use="distance", quantity=1):
    lenses = {"use": use, "package_id": package.pk, "extra_ids": [e.pk for e in extras], "prescription_id": rx_id}
    return client.post(
        f"{STORE}/cart/items",
        {"items": [{"sku_code": FRAME, "quantity": quantity, "lenses": lenses}]},
        format="json",
    )


# ------------------------------------------------------------------ Admin: what the shop offers


def test_the_owner_sets_up_labs_extras_and_lenses_and_every_change_is_logged(owner, frame):
    lab = owner.post(f"{ADMIN}/lenses/laboratories", {"lab_name": "Doha Optical Lab"}, format="json").json()
    ar = owner.post(f"{ADMIN}/lenses/extras", {"extra_name": "Anti-reflective"}, format="json").json()
    tint = {"extra_group": "tint", "price_amount": "150.000"}
    photo = owner.post(f"{ADMIN}/lenses/extras", {"extra_name": "Photochromic", **tint}, format="json").json()
    polar = owner.post(f"{ADMIN}/lenses/extras", {"extra_name": "Polarised", **tint}, format="json").json()
    body = {
        "package_name": "Clear",
        "package_name_ar": "شفافة",
        "lens_index": "1.50",
        "price_amount": "150",
        "laboratory": lab["id"],
        "included": [ar["id"]],
        "extras": [photo["id"]],
    }
    made = owner.post(f"{ADMIN}/lenses/packages", body, format="json")
    assert made.status_code == 201, made.json()
    package = made.json()
    assert (package["sphere_min"], package["sphere_max"], package["in_bags"]) == ("-6.00", "4.00", 0)

    def refused(change: dict) -> dict:
        response = owner.patch(f"{ADMIN}/lenses/packages/{package['id']}", change, format="json")
        assert response.status_code == 400, response.json()
        return response.json()["error"]["field_messages"]

    assert "extras" in refused({"included": [ar["id"], photo["id"]]})  # included and for a price at once
    assert "included" in refused({"included": [photo["id"], polar["id"]], "extras": []})  # two tints
    assert "sphere_max" in refused({"sphere_min": "2.00", "sphere_max": "-2.00"})
    assert "cylinder_max" in refused({"cylinder_max": "2.10"})  # quarter steps

    optician = staff("optician")
    assert optician.get(f"{ADMIN}/lenses").status_code == 200  # reads them to check a job
    assert optician.post(f"{ADMIN}/lenses/extras", {"extra_name": "x"}, format="json").status_code == 403
    setup = owner.get(f"{ADMIN}/lenses").json()
    assert [p["package_name"] for p in setup["packages"]] == ["Clear"] and len(setup["extras"]) == 3
    assert owner.delete(f"{ADMIN}/lenses/packages/{package['id']}").status_code == 204
    assert set(AuditLog.objects.filter(action_code__startswith="lenses.").values_list("action_code", flat=True)) == {
        "lenses.lab_add",
        "lenses.extra_add",
        "lenses.package_add",
        "lenses.package_delete",
    }


# ------------------------------------------------------------------ the shopper's lens picker


def test_the_picker_offers_only_lenses_that_fit_the_frame_and_the_prescription(frame, lenses):
    options = APIClient().get(LENSES).json()
    # The frame isn't deep enough for progressive lenses, so only single vision uses are offered.
    assert options["prescription_ready"] and not options["progressive_ready"]
    assert options["uses"] == ["distance", "reading", "computer"]
    assert [p["package_name"] for p in options["packages"]] == ["Clear", "Thin"]

    _user, client = shopper()
    strong = saved(client, right_sphere="-7.00", left_sphere="-6.50")
    options = client.get(LENSES, {"prescription_id": strong["id"], "use": "distance"}).json()
    clear, thin = options["packages"]
    assert "−6.00 to +4.00" in clear["problem"] and not clear["suggested"]
    assert thin["problem"] == "" and thin["suggested"]  # strong: the thin ones are pointed at
    too_strong = saved(client, right_sphere="-9.00")
    thin = client.get(LENSES, {"prescription_id": too_strong["id"]}).json()["packages"][1]
    assert "This frame takes powers up to ±8.00" in thin["problem"]
    # Reading glasses add the ADD to the distance power: -2.50 + 2.00 is made as -0.50.
    reading = saved(client, right_add="2.00", left_add="2.00")
    assert (
        client.get(LENSES, {"prescription_id": reading["id"], "use": "reading"}).json()["packages"][0]["problem"] == ""
    )

    # A frame that can't take prescription lenses offers none.
    ProductAttributeValue.objects.filter(attribute__attribute_code="rx_ready").update(value_boolean=False)
    options = client.get(LENSES).json()
    assert not options["prescription_ready"] and options["packages"] == [] and options["uses"] == []


# ------------------------------------------------------------------ the bag


def test_glasses_with_lenses_are_a_line_of_their_own_priced_frame_plus_lenses(frame, lenses):
    guest = with_lenses(APIClient(), 1, lenses["clear"])
    assert guest.status_code == 401 and guest.json()["error"]["code"] == "sign_in_required"

    _user, client = shopper()
    rx = saved(client)
    client.post(f"{STORE}/cart/items", {"items": [{"sku_code": FRAME, "quantity": 1}]}, format="json")
    added = with_lenses(client, rx["id"], lenses["clear"], [lenses["blue"]])
    assert added.status_code == 201, added.json()
    plain, glasses = added.json()["lines"]
    assert plain["lenses"] is None and plain["unit_price"] == "250.000"
    assert glasses["unit_price"] == "450.000"  # 250 frame + 150 lenses + 50 blue light
    assert glasses["lenses"]["extras"] == ["Anti-reflective", "Blue light"] and glasses["lenses"]["problem"] == ""
    assert glasses["line_key"].startswith(f"{FRAME}~") and added.json()["making_days"] == 4
    for option in added.json()["shipping_options"]:  # the days shown count the making days (QA r2 WEB2-04)
        method = ShippingMethod.objects.get(method_code=option["method_code"])
        assert option["estimated_days_max"] == method.estimated_days_max + 4
    assert added.json()["subtotal"] == "700.000"

    two_tints = with_lenses(client, rx["id"], lenses["clear"], [lenses["photo"], lenses["polar"]])
    assert two_tints.status_code == 400 and two_tints.json()["error"]["code"] == "one_tint"
    # Five frames in stock: the plain one and the made-up one count together.
    too_many = with_lenses(client, rx["id"], lenses["thin"], quantity=4)
    assert too_many.status_code == 409

    lenses_now = {"use": "distance", "package_id": lenses["thin"].pk, "extra_ids": [], "prescription_id": rx["id"]}
    changed = client.patch(
        f"{STORE}/cart/items/{glasses['line_key']}", {"quantity": 1, "lenses": lenses_now}, format="json"
    )
    assert changed.json()["lines"][1]["unit_price"] == "600.000"  # 250 + 350

    quote = client.post(f"{STORE}/checkout/quote", {}, format="json").json()
    assert not quote["cod_available"] and "paid for online" in quote["cod_unavailable_reason"]
    StoreSetting.objects.create(setting_key="cod_prescription_glasses", setting_value=True)
    assert client.post(f"{STORE}/checkout/quote", {}, format="json").json()["cod_available"]


def test_an_expired_prescription_stops_checkout_with_the_reason(frame, lenses):
    _user, client = shopper()
    rx = saved(client)
    token = with_lenses(client, rx["id"], lenses["clear"]).json()["cart_token"]
    Prescription.objects.filter(pk=rx["id"]).update(expires_on=timezone.localdate() - timedelta(days=1))
    line = client.get(f"{STORE}/cart").json()["lines"][0]
    assert "expired" in line["lenses"]["problem"]
    refused = place(client, token)
    assert refused.status_code == 409 and refused.json()["error"]["code"] == "lenses_unavailable"
    assert Order.objects.count() == 0


# ------------------------------------------------------------------ the optician, the lab, the quality check


def test_buy_again_puts_the_same_pair_back_lenses_and_all(frame, lenses):
    """BUG-WEB-03: Buy again (and Pay on delivery instead) put the frame back alone: the order gave no lens ids."""
    _user, client = shopper()
    rx = saved(client)
    token = with_lenses(client, rx["id"], lenses["clear"], [lenses["blue"]]).json()["cart_token"]
    (item,) = place(client, token).json()["items"]
    ordered = item["lenses"]
    again = {k: ordered[k] for k in ("use", "package_id", "extra_ids", "prescription_id")}
    bag = client.post(
        f"{STORE}/cart/items",
        {"items": [{"sku_code": item["sku_code"], "quantity": 1, "lenses": again}]},
        format="json",
    )
    assert bag.status_code == 201, bag.json()
    (line,) = bag.json()["lines"]
    assert line["unit_price"] == item["unit_price"] and line["lenses"]["extras"] == ordered["extras"]


def test_checked_made_inspected_then_packed_shipped_and_only_faulty_ones_come_back(
    owner, frame, lenses, lab, django_capture_on_commit_callbacks
):
    StoreSetting.objects.create(setting_key="cod_prescription_glasses", setting_value=True)
    _user, client = shopper()
    rx = saved(client, pd=None)  # no PD yet: the optician will ask
    token = with_lenses(client, rx["id"], lenses["clear"], [lenses["blue"]]).json()["cart_token"]
    placed = place(client, token, payment_method="cash_on_delivery")
    assert placed.status_code == 201, placed.json()
    order = placed.json()
    (item,) = order["items"]
    assert (item["unit_price"], order["subtotal"]) == ("450.000", "450.000")
    assert item["lenses"]["status"] == "check" and item["lenses"]["extras"] == ["Anti-reflective", "Blue light"]
    assert item["lenses"]["prescription_id"] == rx["id"]  # the one to correct if the optician asks
    job = LabJob.objects.get()
    assert (job.right_sphere, job.right_axis, job.laboratory, job.lens_price_amount) == (
        Decimal("-2.50"),
        180,
        lab,
        Decimal("200.000"),
    )
    number, url = order["order_number"], f"{ADMIN}/lab-jobs/{job.pk}"

    # Packing waits for the glasses.
    detail = owner.get(f"{ADMIN}/orders/{number}").json()
    assert "pack" not in detail["actions"]
    line = detail["items"][0]
    pick = {"order_item_id": line["id"], "lot_id": line["pickable_lots"][0]["id"], "quantity": 1}
    pack = owner.post(f"{ADMIN}/orders/{number}/pack", {"picks": [pick]}, format="json")
    assert pack.status_code == 409 and pack.json()["error"]["code"] == "lenses_not_ready"

    # Only staff who check prescriptions open them, and each look is logged.
    assert staff("order_manager").get(url).status_code == 403
    optician = staff("optician")
    assert optician.get(f"{ADMIN}/lab-jobs").json()["counts"]["check"] == 1
    opened = optician.get(url).json()
    assert "pd" in opened["problems"] and opened["frame"]["frame_lens_width"] == "52 mm"
    assert AuditLog.objects.filter(action_code="prescription.opened", entity_id=job.pk).exists()
    incomplete = optician.post(f"{url}/approve")
    assert incomplete.status_code == 409 and incomplete.json()["error"]["code"] == "check_incomplete"

    # The optician asks; the shopper is told, corrects the prescription and answers.
    with django_capture_on_commit_callbacks(execute=True):
        asked = optician.post(f"{url}/ask", {"question": "What's your PD?"}, format="json").json()
    assert asked["job_status"] == "question"
    note = Notification.objects.get(template_code="glasses.question")
    assert note.payload["question"] == "What's your PD?" and number in note.payload["url"]
    mine = client.get(f"{STORE}/orders/{number}").json()["items"][0]["lenses"]
    assert (mine["status"], mine["question"]) == ("question", "What's your PD?")
    assert client.patch(f"{STORE}/me/prescriptions/{rx['id']}", {"pd": "63"}, format="json").status_code == 200
    answered = client.post(
        f"{STORE}/orders/{number}/glasses/{job.pk}/answer", {"prescription_id": rx["id"]}, format="json"
    )
    assert answered.status_code == 204, answered.json()

    assert optician.post(f"{url}/approve").json()["job_status"] == "approved"
    assert Prescription.objects.get(pk=rx["id"]).verification_status == "verified"
    sent = optician.post(f"{url}/send", {"laboratory_id": lab.pk, "lab_reference": "DOL-881"}, format="json")
    assert sent.json()["job_status"] == "at_lab"
    # Being made: the shopper can't cancel any more.
    detail = client.get(f"{STORE}/orders/{number}").json()
    assert not detail["can_cancel"]
    assert client.post(f"{STORE}/orders/{number}/cancel", {}, format="json").status_code == 409
    # Back from the lab, failed the quality check: remade.
    optician.post(f"{url}/arrived")
    vague = optician.post(f"{url}/inspect", {"passed": False}, format="json")
    assert vague.status_code == 400
    failed = optician.post(f"{url}/inspect", {"passed": False, "reason": "Axis off by 10°"}, format="json").json()
    assert (failed["job_status"], failed["remakes"]) == ("at_lab", 1)
    optician.post(f"{url}/arrived")
    assert optician.post(f"{url}/inspect", {"passed": True}, format="json").json()["job_status"] == "ready"

    # Now it packs, ships and arrives like any order.
    assert "pack" in owner.get(f"{ADMIN}/orders/{number}").json()["actions"]
    assert owner.post(f"{ADMIN}/orders/{number}/pack", {"picks": [pick]}, format="json").status_code == 200
    owner.post(f"{ADMIN}/orders/{number}/ship", {"tracking_number": "AWB1"}, format="json")
    assert owner.post(f"{ADMIN}/orders/{number}/deliver").json()["order_status"] == "delivered"

    def ask_return(reason: str):
        body = {"items": [{"sku_code": item["line_key"], "quantity": 1}], "reason_code": reason, "unopened": True}
        body["refund_to"] = "wallet"
        return client.post(f"{STORE}/orders/{number}/returns", body, format="json")

    changed_mind = ask_return("changed_mind")
    assert changed_mind.status_code == 400 and changed_mind.json()["error"]["code"] == "made_to_order", (
        changed_mind.json()
    )
    assert ask_return("damaged").status_code == 201


# ------------------------------------------------------------------ privacy


def test_prescription_files_stay_private_and_every_look_is_logged(frame, lenses):
    _user, client = shopper()
    upload = client.post(f"{STORE}/me/prescription-files", {"file": _file(PNG, "rx.png")}, format="multipart")
    assert upload.status_code == 201 and upload.json()["content_type"] == "image/png"
    file_id = upload.json()["id"]
    text = client.post(f"{STORE}/me/prescription-files", {"file": _file(b"hello", "rx.txt")}, format="multipart")
    assert text.status_code == 400 and text.json()["error"]["code"] == "unsupported_file"

    _other, stranger = shopper("+97455550000")
    assert stranger.get(f"{STORE}/me/prescription-files/{file_id}").status_code == 404
    taken = stranger.post(f"{STORE}/me/prescriptions", {"profile_name": "Theirs", "file_id": file_id}, format="json")
    assert taken.status_code == 400  # someone else's upload can't be attached
    mine = client.get(f"{STORE}/me/prescription-files/{file_id}")
    assert mine.content == PNG and mine["Cache-Control"] == "private, no-store"

    # A photo alone is enough: the optician types the values from it before the lab gets them.
    only_photo = saved(
        client, right_sphere=None, left_sphere=None, right_cylinder=None, right_axis=None, file_id=file_id
    )
    assert only_photo["glasses_problem"] == ""
    StoreSetting.objects.create(setting_key="cod_prescription_glasses", setting_value=True)
    token = with_lenses(client, only_photo["id"], lenses["clear"]).json()["cart_token"]
    assert place(client, token, payment_method="cash_on_delivery").status_code == 201
    job = LabJob.objects.get()
    optician = staff("optician")
    seen = optician.get(f"{ADMIN}/lab-jobs/{job.pk}/file")
    assert seen.content == PNG and AuditLog.objects.filter(action_code="prescription.file_viewed").exists()
    typed = optician.patch(
        f"{ADMIN}/lab-jobs/{job.pk}", {"right_sphere": "-1.25", "left_sphere": "-1.00"}, format="json"
    )
    assert typed.status_code == 200 and typed.json()["problems"] == {}
    assert optician.post(f"{ADMIN}/lab-jobs/{job.pk}/approve").status_code == 200
    # The photo-only prescription now carries what the optician read from it.
    assert Prescription.objects.get(pk=only_photo["id"]).right_sphere == Decimal("-1.25")


def test_values_are_checked_as_on_paper_and_old_apps_still_save_a_power(frame):
    _user, client = shopper()

    def fields(**values) -> set:
        response = client.post(f"{STORE}/me/prescriptions", {**RX, **values}, format="json")
        assert response.status_code == 400, response.json()
        return set(response.json()["error"]["field_messages"])

    assert fields(right_axis=None) == {"right_axis"}  # a CYL needs its AXIS
    assert fields(left_prism="1.00") == {"left_base"}
    assert fields(right_axis=181) == {"right_axis"}
    assert fields(right_add="-1.00") == {"right_add"}
    assert fields(pd=None, right_pd="31") == {"left_pd"}
    assert fields(pd="30") == {"pd"}
    assert fields(issued_on=(timezone.localdate() + timedelta(days=1)).isoformat()) == {"issued_on"}
    old_app = client.post(
        f"{STORE}/me/prescriptions",
        {"profile_name": "Mine", "right_sphere": "-2.50", "left_sphere": "-2.00"},
        format="json",
    )
    assert old_app.status_code == 201 and not old_app.json()["consented"]
    assert "Tick the box" in old_app.json()["glasses_problem"]
    rx_id = old_app.json()["id"]
    Prescription.objects.filter(pk=rx_id).update(verification_status="verified")
    edited = client.patch(f"{STORE}/me/prescriptions/{rx_id}", {"right_sphere": "-2.75"}, format="json").json()
    assert edited["verification_status"] == "pending"  # changed: checked again


def test_closing_the_account_clears_the_prescription_on_glasses_already_made(frame, lenses):
    StoreSetting.objects.create(setting_key="cod_prescription_glasses", setting_value=True)
    user, client = shopper()
    token = with_lenses(client, saved(client)["id"], lenses["clear"]).json()["cart_token"]
    place(client, token, payment_method="cash_on_delivery")
    refused = client.delete(f"{STORE}/me")
    assert refused.status_code == 409 and refused.json()["error"]["code"] == "glasses_being_made"
    Order.objects.update(order_status="cancelled")
    LabJob.objects.update(job_status=JobStatus.CANCELLED)
    assert client.delete(f"{STORE}/me").status_code == 204
    job = LabJob.objects.get()
    assert (job.right_sphere, job.pd, job.wearer_name) == (None, None, "")
    assert not user.prescription_files.exists()


def _file(content: bytes, name: str):
    from django.core.files.uploadedfile import SimpleUploadedFile

    return SimpleUploadedFile(name, content)
