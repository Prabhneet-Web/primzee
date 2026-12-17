"""Store settings: code defaults, overridden by store_settings rows that admins edit. A fresh database just works.

FIELDS describes each setting for PRIMZEE Admin (label, help, kind) and is what validate() checks edits against.
"""

import re
from datetime import date
from decimal import Decimal, InvalidOperation
from typing import Any, NamedTuple

from django.core.exceptions import ValidationError
from django.core.validators import validate_email
from django.utils.functional import Promise
from django.utils.translation import gettext as _
from django.utils.translation import gettext_lazy

from administration.models import StoreSetting

PAYMENT_METHODS = ["card", "apple_pay", "google_pay", "cash_on_delivery"]
# The home page's building blocks, in their default order. Their words and images are in Website text.
HOME_SECTIONS = ["hero", "ticker", "categories", "families", "spotlights", "bestsellers", "tryon", "offer", "recent"]
WEEKDAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"]  # date.weekday() order

DEFAULTS: dict[str, Any] = {
    "reservation_minutes": 15,  # unpaid card orders hold stock this long
    "return_window_days": 14,  # unopened boxes only
    "min_expiry_days": 180,  # never sell a lot expiring sooner than this
    "same_day_cutoff": "11:00",  # Doha same-day delivery, local time
    "delivery_days_ahead": 7,  # how many days of delivery windows checkout offers
    "slot_lead_minutes": 120,  # today's windows close this long before they start
    "delivery_closed_days": [],  # weekdays without own deliveries, e.g. ["fri"]
    "delivery_holidays": [],  # dates nobody delivers (National Day, the Eids): "2026-12-18"
    "same_day_areas": [],  # cities same-day reaches ([] = anywhere): {"value", "en", "ar"}
    "payment_methods": PAYMENT_METHODS,  # offered at checkout (web and app)
    "cod_max_order_amount": 1000,
    "verify_phone_for_orders": True,  # every order needs its mobile confirmed by a WhatsApp code (COD always does)
    "refill_message_en": "Hi {name}, it's PRIMZEE. Your {items} should be running low about now. Reply here and we'll "
    "send you a new box.",
    "refill_message_ar": "مرحبًا {name}، معكِ PRIMZEE. يُفترض أن عدساتكِ {items} قاربت على النفاد الآن. ردّي هنا "
    "ونرسل لكِ علبة جديدة.",
    "cod_max_refusals": 2,  # cash deliveries a phone refused before COD stops being offered to it (0: never)
    "cod_fee_amount": 0,
    "cod_prescription_glasses": False,  # made for one person, so a refused parcel can't be sold again
    "prescription_valid_months": 24,  # since the eye test, when no expiry date is given (0: any age)
    "prescription_keep_months": 36,  # prescription photos are deleted after this long (0: kept)
    "support_whatsapp": "",
    "support_email": "care@primzee.com",
    "licence_number": "",  # MoCI e-commerce licence, shown in the footer
    # The seller, as Qatar's e-commerce rules ask every shop to show: footer and the app's Help.
    "company_name": "",
    "company_cr": "",
    "company_address": "",
    "company_phone": "",
    "vto_client_code": "primzee",
    "rewards_enabled": True,
    "points_per_qar": 1,  # points per QAR spent (net of discounts), before the tier multiplier
    "point_value": 0.02,  # QAR a point is worth at checkout (2% back at 1 point per QAR)
    "points_min_redeem": 250,
    "points_max_percent": 30,  # of the order (after other discounts) payable with points
    "points_expiry_months": 12,  # all points expire after this long without a delivered order (0: never)
    "referral_points": 500,  # for the shopper whose code a new customer used, once that order is final
    "gift_card_amounts": [100, 200, 300, 500],  # QAR values offered on the gift card page
    "gift_card_expiry_months": 12,
    "staff_two_step_required": False,  # every staff member signs in with a code from an authenticator app
    "second_approval_from": 500,  # QAR: staff wallet credit and refunds this big need a second person (0: never)
    "wallet_enabled": True,
    "wallet_top_ups_enabled": False,  # stored value: off until legal / Qatar Central Bank confirm
    "wallet_top_up_amounts": [100, 200, 500],
    "wallet_top_up_min": 50,
    "wallet_top_up_max": 1000,
    "wallet_max_balance": 5000,
    "wallet_top_up_daily_limit": 1000,
    "wallet_top_up_monthly_limit": 3000,
    "wallet_promo_expiry_days": 30,
    "wallet_step_up_amount": 500,  # wallet spends above this need a fresh WhatsApp code
    "wallet_min_use": 0,  # a wallet holding less can't pay at checkout yet; 0: any balance
    "wallet_bonus_percent": 0,  # top-ups kept wallet_bonus_days earn this much as credit; 0: no bonus
    "wallet_bonus_days": 30,
    "min_app_versions": {"ios": "1.0.0", "android": "1.0.0"},
    # Website: which home page sections show, in what order, and the menu links. Paths are without /en or /ar.
    "home_sections": [{"key": k, "on": True} for k in HOME_SECTIONS],
    "home_offer_code": "",  # the coupon the home page's offer shows; empty hides the offer
    # The top menu, in order; the website puts Try on in the middle of these (and any header_links_end).
    "header_links": [
        {"en": "All shades", "ar": "كل الألوان", "href": "/shop"},
        {"en": "Bestsellers", "ar": "الأكثر مبيعاً", "href": "/shop/bestsellers"},
        {"en": "Offers", "ar": "العروض", "href": "/shop/offers"},
        {"en": "Gift cards", "ar": "بطاقات الهدايا", "href": "/gift-cards"},
        {"en": "About", "ar": "من نحن", "href": "/about"},
    ],
    "header_links_end": [],
    "footer_links": [
        {"en": "About us", "ar": "من نحن", "href": "/about"},
        {"en": "Offers", "ar": "العروض", "href": "/shop/offers"},
        {"en": "Gift cards", "ar": "بطاقات الهدايا", "href": "/gift-cards"},
    ],
    # Lists staff can change: what customers and staff pick from.
    "contact_topics": [
        {"value": "order", "en": "An order", "ar": "طلب"},
        {"value": "product", "en": "A product", "ar": "منتج"},
        {"value": "delivery", "en": "Delivery", "ar": "التوصيل"},
        {"value": "return", "en": "A return", "ar": "إرجاع"},
        {"value": "complaint", "en": "A complaint", "ar": "شكوى"},
        {"value": "other", "en": "Something else", "ar": "أمر آخر"},
    ],
    "stock_adjust_reasons": [
        {"value": "count_correction", "en": "Count correction", "ar": "تصحيح العدّ"},
        {"value": "damaged", "en": "Damaged", "ar": "تالف"},
        {"value": "expired", "en": "Expired", "ar": "منتهي الصلاحية"},
        {"value": "sample", "en": "Given as a sample", "ar": "أُعطي كعينة"},
        {"value": "found", "en": "Found", "ar": "تم العثور عليه"},
    ],
    "reorder_intervals": [30, 60, 90],  # subscribe & reorder, days
    "reminder_intervals": [1, 14, 30, 90],  # "time for fresh lenses" reminders, days
    "weekly_summary": True,  # Sunday email of last week's figures to finance staff
}


class Field(NamedTuple):
    group: str
    label: str | Promise  # translated for the admin's language
    help: str | Promise
    # integer | money | percent | time | text | email | phone | methods | versions | weekdays | boolean | amounts
    # | options (a list staff name: value + English + Arabic) | links (menu: English + Arabic + path) | sections
    kind: str
    minimum: int = 0
    maximum: int = 100_000


FIELDS: dict[str, Field] = {
    "support_email": Field(
        "contact",
        gettext_lazy("Support email"),
        gettext_lazy("Customers reply to this; contact-form messages go here."),
        "email",
    ),
    "support_whatsapp": Field(
        "contact",
        gettext_lazy("Support WhatsApp number"),
        gettext_lazy("With country code, e.g. +974 5555 1234. Empty hides the button."),
        "phone",
    ),
    "licence_number": Field(
        "contact", gettext_lazy("E-commerce licence number"), gettext_lazy("Shown in the footer (MoCI)."), "text"
    ),
    "company_name": Field(
        "contact",
        gettext_lazy("Company name"),
        gettext_lazy("The legal name, as on the commercial registration. Shown in the footer and the app's Help."),
        "text",
    ),
    "company_cr": Field("contact", gettext_lazy("Commercial registration (CR) number"), "", "text"),
    "company_address": Field("contact", gettext_lazy("Company address"), "", "text"),
    "company_phone": Field("contact", gettext_lazy("Company phone"), "", "phone"),
    "weekly_summary": Field(
        "reports",
        gettext_lazy("Weekly summary email"),
        gettext_lazy(
            "Every Sunday at 8 am, last week's sales, profit, orders, deliveries, returns and what needs attention go "
            "to everyone who can see the money, in their own language."
        ),
        "boolean",
    ),
    "payment_methods": Field(
        "payments",
        gettext_lazy("Payment methods at checkout"),
        gettext_lazy("Turn a method off to hide it everywhere."),
        "methods",
    ),
    "verify_phone_for_orders": Field(
        "payments",
        gettext_lazy("Confirm the mobile number by WhatsApp before every order"),
        gettext_lazy(
            "The shopper types the code we send to their WhatsApp, so a mistyped number can't place an order. Signs a "
            "guest in with their number. Turn off only while WhatsApp sending is down; cash on delivery always asks."
        ),
        "boolean",
    ),
    "cod_max_order_amount": Field(
        "payments",
        gettext_lazy("Cash on delivery: order limit (QAR)"),
        gettext_lazy("Larger orders must pay online. The cash on delivery fee counts towards it."),
        "money",
        0,
        100_000,
    ),
    "refill_message_en": Field(
        "orders",
        gettext_lazy("Refill message (English)"),
        gettext_lazy("Opens in WhatsApp from Refills due. {name}: their first name; {items}: the lenses they bought."),
        "text",
    ),
    "refill_message_ar": Field(
        "orders",
        gettext_lazy("Refill message (Arabic)"),
        gettext_lazy("The same message for customers who use the shop in Arabic."),
        "text",
    ),
    "cod_max_refusals": Field(
        "payments",
        gettext_lazy("Cash on delivery: refusals allowed"),
        gettext_lazy(
            "A phone number that refused this many cash deliveries (sent back unpaid) pays online from then on. "
            "0: never stop offering it."
        ),
        "integer",
        0,
        20,
    ),
    "cod_fee_amount": Field(
        "payments",
        gettext_lazy("Cash on delivery: fee (QAR)"),
        gettext_lazy("Added to delivery. 0 for none."),
        "money",
        0,
        1000,
    ),
    "cod_prescription_glasses": Field(
        "payments",
        gettext_lazy("Cash on delivery for prescription glasses"),
        gettext_lazy("Off: glasses made for one person are paid for online, as they can't be sold again if refused."),
        "boolean",
    ),
    "same_day_cutoff": Field(
        "delivery",
        gettext_lazy("Same-day delivery cutoff"),
        gettext_lazy("Doha time, 24-hour clock, e.g. 11:00."),
        "time",
    ),
    "delivery_days_ahead": Field(
        "delivery",
        gettext_lazy("Delivery windows: days offered"),
        gettext_lazy("How many days ahead customers can book a window."),
        "integer",
        1,
        30,
    ),
    "slot_lead_minutes": Field(
        "delivery",
        gettext_lazy("Delivery windows: booking closes (minutes before)"),
        gettext_lazy("A window today can be booked until this long before it starts."),
        "integer",
        0,
        1440,
    ),
    "delivery_closed_days": Field(
        "delivery",
        gettext_lazy("Delivery windows: closed days"),
        gettext_lazy(
            "Days PRIMZEE's drivers don't deliver: no windows or same-day then, and the day an order should arrive "
            "skips them."
        ),
        "weekdays",
    ),
    "delivery_holidays": Field(
        "delivery",
        gettext_lazy("Holidays: no deliveries"),
        gettext_lazy(
            "Same-day isn't offered on these days, and the date an order should arrive skips them, e.g. National Day "
            "(18 December) and the Eid days."
        ),
        "dates",
    ),
    "same_day_areas": Field(
        "delivery",
        gettext_lazy("Same-day: areas it reaches"),
        gettext_lazy(
            "The cities same-day delivery reaches, as shoppers type them (e.g. Doha, Lusail, Al Wakrah). Empty: "
            "anywhere in Qatar."
        ),
        "areas",
    ),
    "return_window_days": Field(
        "orders",
        gettext_lazy("Return window (days)"),
        gettext_lazy("Days after delivery a customer can return unopened boxes."),
        "integer",
        0,
        365,
    ),
    "prescription_valid_months": Field(
        "orders",
        gettext_lazy("Prescriptions are valid for (months)"),
        gettext_lazy("Counted from the eye test, for prescriptions with no expiry date. 0: any age."),
        "integer",
        0,
        120,
    ),
    "prescription_keep_months": Field(
        "orders",
        gettext_lazy("Keep prescription photos for (months)"),
        gettext_lazy("Uploaded photos and PDFs are deleted after this long. 0: keep them."),
        "integer",
        0,
        120,
    ),
    "reservation_minutes": Field(
        "orders",
        gettext_lazy("Payment hold (minutes)"),
        gettext_lazy("How long an unpaid card order keeps its stock."),
        "integer",
        5,
        120,
    ),
    "min_expiry_days": Field(
        "orders",
        gettext_lazy("Minimum shelf life (days)"),
        gettext_lazy("Batches expiring sooner are never packed."),
        "integer",
        30,
        1095,
    ),
    "rewards_enabled": Field(
        "rewards",
        gettext_lazy("Rewards points"),
        gettext_lazy("Earn on delivered orders and spend at checkout."),
        "boolean",
    ),
    "points_per_qar": Field(
        "rewards",
        gettext_lazy("Points per QAR spent"),
        gettext_lazy(
            "Before the tier multiplier; delivery doesn't earn. Added once an order can no longer be returned."
        ),
        "integer",
        0,
        100,
    ),
    "point_value": Field(
        "rewards",
        gettext_lazy("Value of one point (QAR)"),
        gettext_lazy("E.g. 0.02: 500 points = QAR 10."),
        "money",
        0,
        10,
    ),
    "points_min_redeem": Field(
        "rewards",
        gettext_lazy("Fewest points usable at once"),
        gettext_lazy("Customers need at least this many to spend them."),
        "integer",
        0,
        100_000,
    ),
    "points_max_percent": Field(
        "rewards",
        gettext_lazy("Most of an order payable with points (%)"),
        gettext_lazy("After other discounts."),
        "integer",
        1,
        100,
    ),
    "points_expiry_months": Field(
        "rewards",
        gettext_lazy("Points expire after (months without an order)"),
        gettext_lazy(
            "All of a customer's points expire this long after their last delivered order; any new order restarts "
            "the clock. They get a reminder 30 days before. 0: points never expire."
        ),
        "integer",
        0,
        60,
    ),
    "referral_points": Field(
        "rewards",
        gettext_lazy("Referral reward (points)"),
        gettext_lazy(
            "For the customer whose code a new customer used, once that first order can no longer be returned."
        ),
        "integer",
        0,
        100_000,
    ),
    "gift_card_amounts": Field(
        "rewards",
        gettext_lazy("Gift card values (QAR)"),
        gettext_lazy("The amounts customers can buy, e.g. 100, 200, 300, 500."),
        "amounts",
        10,
        10_000,
    ),
    "gift_card_expiry_months": Field(
        "rewards",
        gettext_lazy("Gift cards stay valid for (months)"),
        gettext_lazy("Counted from the day the card is paid for."),
        "integer",
        1,
        60,
    ),
    "second_approval_from": Field(
        "security",
        gettext_lazy("Second person needed from (QAR)"),
        gettext_lazy(
            "Wallet credit staff add, and refunds, of this amount or more need someone else to approve or send them. "
            "0: never."
        ),
        "money",
        0,
        100_000,
    ),
    "staff_two_step_required": Field(
        "security",
        gettext_lazy("Two-step sign-in for all staff"),
        gettext_lazy(
            "Everyone signs in with their password and a code from an authenticator app on their phone. Staff without "
            "it set up are asked to set it up at their next sign-in."
        ),
        "boolean",
    ),
    "wallet_enabled": Field(
        "wallet", gettext_lazy("Wallet"), gettext_lazy("Customers see their wallet and can pay with it."), "boolean"
    ),
    "wallet_top_ups_enabled": Field(
        "wallet",
        gettext_lazy("Card top-ups"),
        gettext_lazy("Customers add money by card. Stored value: switch on only after legal / QCB approval."),
        "boolean",
    ),
    "wallet_top_up_amounts": Field(
        "wallet",
        gettext_lazy("Top-up amounts offered (QAR)"),
        gettext_lazy("Quick choices, e.g. 100, 200, 500."),
        "amounts",
        10,
        10_000,
    ),
    "wallet_top_up_min": Field("wallet", gettext_lazy("Smallest top-up (QAR)"), "", "money", 1, 10_000),
    "wallet_top_up_max": Field("wallet", gettext_lazy("Largest top-up (QAR)"), "", "money", 1, 10_000),
    "wallet_max_balance": Field(
        "wallet",
        gettext_lazy("Most a wallet can hold (QAR)"),
        gettext_lazy("Top-ups above this are refused."),
        "money",
        1,
        100_000,
    ),
    "wallet_top_up_daily_limit": Field(
        "wallet", gettext_lazy("Top-ups per day (QAR)"), gettext_lazy("Per customer."), "money", 1, 100_000
    ),
    "wallet_top_up_monthly_limit": Field(
        "wallet", gettext_lazy("Top-ups per 30 days (QAR)"), gettext_lazy("Per customer."), "money", 1, 1_000_000
    ),
    "wallet_promo_expiry_days": Field(
        "wallet",
        gettext_lazy("Promo credit lasts (days)"),
        gettext_lazy("Unless the promotion sets its own."),
        "integer",
        1,
        3650,
    ),
    "wallet_step_up_amount": Field(
        "wallet",
        gettext_lazy("Ask for a WhatsApp code above (QAR)"),
        gettext_lazy("Wallet payments over this need a code from the last 10 minutes. 0 never asks."),
        "money",
        0,
        100_000,
    ),
    "wallet_min_use": Field(
        "wallet",
        gettext_lazy("Smallest balance that can pay (QAR)"),
        gettext_lazy(
            "The minimum balance: a wallet holding less can't pay at checkout until it reaches this. 0: any balance."
        ),
        "money",
        0,
        10_000,
    ),
    "wallet_bonus_percent": Field(
        "wallet",
        gettext_lazy("Wallet bonus (%)"),
        gettext_lazy(
            "Money customers add by card and keep in their wallet for the days below earns this share of what's "
            "still there, added as credit, and again for every further period. 0: no bonus. Check with your "
            "lawyer before switching it on."
        ),
        "percent",
        0,
        20,
    ),
    "wallet_bonus_days": Field(
        "wallet",
        gettext_lazy("Wallet bonus after (days)"),
        gettext_lazy("How long added money must stay in the wallet to earn the bonus. At least 30 days."),
        "integer",
        30,
        365,
    ),
    "min_app_versions": Field(
        "apps",
        gettext_lazy("Minimum app versions"),
        gettext_lazy("Older apps are asked to update, e.g. 1.2.0."),
        "versions",
    ),
    "home_sections": Field(
        "website",
        gettext_lazy("Home page sections"),
        gettext_lazy("Switch sections off or move them up and down. Their words and pictures are in Website text."),
        "sections",
    ),
    "home_offer_code": Field(
        "website",
        gettext_lazy("Home page offer code"),
        gettext_lazy(
            "A coupon code customers can use, e.g. PRIMZEE10. The home page shows it with its discount. "
            "Leave empty to hide the offer."
        ),
        "text",
    ),
    "header_links": Field(
        "website",
        gettext_lazy("Top menu links"),
        gettext_lazy("In order; Try on sits in the middle. A path like /shop/bestsellers, /gift-cards or /about."),
        "links",
    ),
    "header_links_end": Field(
        "website", gettext_lazy("More top menu links"), gettext_lazy("Added after the links above."), "links"
    ),
    "footer_links": Field(
        "website", gettext_lazy("Footer “PRIMZEE” links"), gettext_lazy("The column next to Help."), "links"
    ),
    "contact_topics": Field(
        "lists",
        gettext_lazy("Contact form topics"),
        gettext_lazy("What customers can pick when they write to you."),
        "options",
    ),
    "stock_adjust_reasons": Field(
        "lists",
        gettext_lazy("Reasons for changing stock"),
        gettext_lazy("Staff pick one when they add or remove boxes by hand."),
        "options",
    ),
    "reorder_intervals": Field(
        "lists",
        gettext_lazy("Subscribe & reorder choices (days)"),
        gettext_lazy("How often customers can ask for a reorder reminder, e.g. 30, 60, 90."),
        "amounts",
        7,
        365,
    ),
    "reminder_intervals": Field(
        "lists",
        gettext_lazy("Lens reminder choices (days)"),
        gettext_lazy("“Time for fresh lenses” reminders, e.g. 1, 14, 30, 90."),
        "amounts",
        1,
        365,
    ),
    "vto_client_code": Field(
        "apps",
        gettext_lazy("Try-on client code"),
        gettext_lazy("The VTO account the website loads (its allowed websites are set there)."),
        "text",
    ),
}


def many(*keys: str) -> list[Any]:
    """Several settings in one query, in the order asked."""
    saved = dict(StoreSetting.objects.filter(setting_key__in=keys).values_list("setting_key", "setting_value"))
    return [saved.get(k, DEFAULTS[k]) for k in keys]


def get(key: str) -> Any:
    row = StoreSetting.objects.filter(setting_key=key).values_list("setting_value", flat=True).first()
    value = DEFAULTS[key] if row is None else row
    if key == "home_sections":  # saved before sections were added or retired: keep its order and switches
        value = [s for s in value if s.get("key") in HOME_SECTIONS]
        known = {s["key"] for s in value}
        for place, k in enumerate(HOME_SECTIONS):  # a new one joins where it stands by default, not at the very end
            if k not in known:
                value.insert(place, {"key": k, "on": True})
    return value


_VERSION = re.compile(r"^\d+\.\d+\.\d+$")
_PHONE = re.compile(r"^\+?[\d ]{8,20}$")


_SLUG = re.compile(r"^[a-z0-9_]{1,30}$")
_HREF = re.compile(r"^(/(?!/)[\w\-./#?=&%]*|https://\S+)$")  # no //host: that leaves the shop


def _label(item: dict, *, required: bool) -> tuple[str, str]:
    en, ar = (str(item.get(k) or "").strip() for k in ("en", "ar"))
    if (required and not en) or len(en) > 60 or len(ar) > 60:
        raise ValueError(_("Give each line an English name (Arabic optional), up to 60 characters."))
    return en, ar


def _options(value: Any, least: int = 1) -> list[dict]:
    if not isinstance(value, list) or not least <= len(value) <= 20 or not all(isinstance(v, dict) for v in value):
        raise ValueError(_("Keep 1 to 20 choices.") if least else _("Keep up to 20."))
    clean, seen = [], set()
    for item in value:
        code = str(item.get("value") or "").strip()
        if not _SLUG.match(code) or code in seen:
            raise ValueError(_("Each choice needs its own short code: lowercase letters, numbers or _."))
        seen.add(code)
        en, ar = _label(item, required=True)
        clean.append({"value": code, "en": en, "ar": ar})
    return clean


def _links(value: Any) -> list[dict]:
    if not isinstance(value, list) or len(value) > 12 or not all(isinstance(v, dict) for v in value):
        raise ValueError(_("Keep up to 12 links."))
    clean = []
    for item in value:
        en, ar = _label(item, required=True)
        href = str(item.get("href") or "").strip()
        if not _HREF.match(href):
            raise ValueError(_("Each link needs a path on the site, like /shop/green, or a full https:// address."))
        clean.append({"en": en, "ar": ar, "href": href})
    return clean


def validate(key: str, value: Any) -> Any:
    """The cleaned value, or ValueError with a message staff can act on."""
    f = FIELDS[key]
    if f.kind in ("integer", "money", "percent"):
        try:
            number = Decimal(str(value))
        except InvalidOperation:
            raise ValueError(_("Enter a number.")) from None
        if not number.is_finite():  # "NaN" and "Infinity" are numbers to Decimal
            raise ValueError(_("Enter a number."))
        if f.kind == "integer" and (not f.minimum <= number <= f.maximum or number != int(number)):
            raise ValueError(_("Enter a whole number from %(a)s to %(b)s.") % {"a": f.minimum, "b": f.maximum})
        if not f.minimum <= number <= f.maximum:
            raise ValueError(_("Enter a number from %(a)s to %(b)s.") % {"a": f.minimum, "b": f.maximum})
        if (key == "wallet_top_up_min" and number > Decimal(str(get("wallet_top_up_max")))) or (
            key == "wallet_top_up_max" and number < Decimal(str(get("wallet_top_up_min")))
        ):
            raise ValueError(_("The smallest top-up can't be more than the largest."))
        return int(number) if f.kind == "integer" else float(number)
    if f.kind == "time":
        if not isinstance(value, str) or not re.fullmatch(r"([01]\d|2[0-3]):[0-5]\d", value):
            raise ValueError(_("Use the 24-hour clock, e.g. 11:00."))
        return value
    if f.kind == "methods":
        if not isinstance(value, list) or not value or any(m not in PAYMENT_METHODS for m in value):
            raise ValueError(_("Keep at least one payment method on."))
        return [m for m in PAYMENT_METHODS if m in value]  # canonical order
    if f.kind == "amounts":
        if (
            not isinstance(value, list)
            or not 1 <= len(value) <= 8
            or not all(isinstance(v, int) and f.minimum <= v <= f.maximum for v in value)
        ):
            raise ValueError(
                _("Give 1 to 8 whole numbers from %(a)s to %(b)s.") % {"a": f"{f.minimum:,}", "b": f"{f.maximum:,}"}
            )
        return sorted(set(value))
    if f.kind == "options":
        return _options(value)
    if f.kind == "areas":
        return _options(value, least=0)
    if f.kind == "dates":
        try:
            days = sorted({date.fromisoformat(str(v)) for v in value}) if isinstance(value, list) else None
        except ValueError:
            days = None
        if days is None or len(days) > 60:
            raise ValueError(_("Pick up to 60 dates."))
        return [d.isoformat() for d in days]
    if f.kind == "links":
        return _links(value)
    if f.kind == "sections":
        if (
            not isinstance(value, list)
            or not all(isinstance(v, dict) and isinstance(v.get("on"), bool) for v in value)
            or sorted(v.get("key", "") for v in value) != sorted(HOME_SECTIONS)
        ):
            raise ValueError(_("List every home page section once, each on or off."))
        return [{"key": v["key"], "on": v["on"]} for v in value]
    if f.kind == "boolean":
        if not isinstance(value, bool):
            raise ValueError(_("Choose on or off."))
        return value
    if f.kind == "weekdays":
        if not isinstance(value, list) or any(d not in WEEKDAYS for d in value) or len(value) == len(WEEKDAYS):
            raise ValueError(_("Pick the closed days; keep at least one day open."))
        return [d for d in WEEKDAYS if d in value]
    if f.kind == "versions":
        if (
            not isinstance(value, dict)
            or set(value) != {"ios", "android"}
            or not all(isinstance(v, str) and _VERSION.match(v) for v in value.values())
        ):
            raise ValueError(_("Give iOS and Android versions like 1.2.0."))
        return value
    if key == "home_offer_code":
        return _home_offer_code(value)
    if not isinstance(value, str) or len(value) > 200:
        raise ValueError(_("Enter up to 200 characters."))
    value = value.strip()
    if f.kind == "email":
        try:
            validate_email(value)
        except ValidationError:
            raise ValueError(_("Enter a valid email, e.g. care@primzee.com.")) from None
    if f.kind == "phone" and value and not _PHONE.match(value):
        raise ValueError(_("Enter the number with country code, e.g. +974 5555 1234."))
    return value


def _home_offer_code(value: Any) -> str:
    from shopping.models import Coupon

    code = str(value or "").strip().upper()
    if code and not Coupon.objects.filter(coupon_code=code, is_active=True, promotion__is_active=True).exists():
        raise ValueError(_("There's no active coupon with that code. Add it under Promotions first."))
    return code


def home_offer() -> dict | None:
    """The coupon the home page offers, if it can be used today: code, type and value."""
    from django.db.models import Q
    from django.utils import timezone

    from shopping.models import Coupon

    code = get("home_offer_code")
    if not code:
        return None
    now = timezone.now()

    def live(prefix: str) -> Q:  # within its dates (either end may be open)
        starts, ends = f"{prefix}starts_at", f"{prefix}ends_at"
        return (Q(**{f"{starts}__isnull": True}) | Q(**{f"{starts}__lte": now})) & (
            Q(**{f"{ends}__isnull": True}) | Q(**{f"{ends}__gt": now})
        )

    coupon = (
        Coupon.objects.filter(coupon_code=code, is_active=True, promotion__is_active=True)
        .filter(live(""), live("promotion__"))
        .select_related("promotion")
        .first()
    )
    if not coupon:
        return None
    return {
        "code": coupon.coupon_code,
        "promotion_type": coupon.promotion.promotion_type,
        "discount_value": str(coupon.promotion.discount_value),  # money stays exact, as everywhere
    }
