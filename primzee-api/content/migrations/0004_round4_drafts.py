"""Round 4 (R4-PM-03, -08, -18): draft sections for the lawyer, added to Terms and Privacy, and the Help answer on
paying at the door now quotes the fee and limit from Settings. Additive only: a section already there (by heading)
is left alone, and the Help answer changes only if it is still the launch wording. Staff edit all of it in Admin."""

from django.db import migrations

TERMS = [
    {
        "heading": "Your PRIMZEE wallet",
        "heading_ar": "محفظتكِ في PRIMZEE",
        "body": "The wallet holds credit to spend on PRIMZEE orders. It isn't a bank account and earns no interest. "
        "Credit from a promotion expires after the time shown with it ({promo_days} days unless the promotion says "
        "otherwise). Refunds you chose to receive in the wallet, and money you added by card, never expire, and we "
        "pay them back to you whenever you ask. The smallest balance that can pay at checkout is {wallet_min}. "
        "Credit is used in this order: promotions, goodwill, bonus, gift cards, refunds, then money you added.",
        "body_ar": "تحتفظ المحفظة برصيد تنفقينه على طلبات PRIMZEE. وهي ليست حساباً مصرفياً ولا تدرّ أي فائدة. "
        "ينتهي رصيد العروض بعد المدة الموضّحة معه ({promo_days} يوماً ما لم يذكر العرض غير ذلك). أما المبالغ "
        "المستردّة التي اخترتِ استلامها في المحفظة والمال الذي أضفتِه بالبطاقة فلا تنتهي، ونعيدها إليكِ متى طلبتِ. "
        "أقل رصيد يمكنه الدفع عند إتمام الطلب هو {wallet_min}. ويُستخدم الرصيد بهذا الترتيب: العروض، ثم رصيد "
        "المجاملة، ثم المكافأة، ثم بطاقات الهدايا، ثم المبالغ المستردّة، ثم المال الذي أضفتِه.",
        "anchor": "wallet",
    },
    {
        "heading": "Wallet bonus",
        "heading_ar": "مكافأة المحفظة",
        "body": "When PRIMZEE offers a wallet bonus, its rate and period are shown where you add money. A bonus is "
        "credit PRIMZEE gives: it can't be paid out in cash, earns no bonus itself, and may be taken back if the "
        "money it was earned on is paid back to you.",
        "body_ar": "عندما تقدّم PRIMZEE مكافأة على المحفظة، تظهر نسبتها ومدتها حيث تضيفين المال. والمكافأة رصيد "
        "تمنحه PRIMZEE: لا يُصرف نقداً، ولا يدرّ مكافأة بدوره، وقد يُسترجع إذا أُعيد إليكِ المال الذي اكتُسب عليه.",
        "anchor": "wallet-bonus",
    },
    {
        "heading": "Gift cards",
        "heading_ar": "بطاقات الهدايا",
        "body": "A gift card is valid for {gift_card_months} months from purchase and can be spent on any PRIMZEE "
        "order. It can't be exchanged for cash. Signed in, a gift card code moves into your wallet and keeps its "
        "expiry date.",
        "body_ar": "بطاقة الهدية صالحة لمدة {gift_card_months} شهراً من تاريخ الشراء، وتُستخدم في أي طلب من PRIMZEE. "
        "ولا يمكن استبدالها نقداً. وعند تسجيل الدخول، ينتقل رمز البطاقة إلى محفظتكِ ويحتفظ بتاريخ انتهائه.",
        "anchor": "gift-cards",
    },
    {
        "heading": "Reward points",
        "heading_ar": "نقاط المكافآت",
        "body": "You earn points on what you keep from a delivered order, added once it can no longer be returned. "
        "Each point is worth {point_value} at checkout. Points expire after {points_expiry_months} months without a "
        "delivered order, and we remind you before they do.",
        "body_ar": "تكسبين نقاطاً على ما تحتفظين به من الطلب المُسلَّم، وتُضاف عندما لا يعود الطلب قابلاً للإرجاع. "
        "قيمة كل نقطة {point_value} عند إتمام الطلب. وتنتهي النقاط بعد {points_expiry_months} شهراً دون طلب مُسلَّم، "
        "ونذكّركِ قبل انتهائها.",
        "anchor": "points",
    },
]

PRIVACY = [
    {
        "heading": "Location, WhatsApp and prescriptions",
        "heading_ar": "الموقع وواتساب والوصفات الطبية",
        "body": "If you tap Use my location at checkout, we keep that pin with your order so the driver can find "
        "you, and we look up the street on OpenStreetMap's servers, outside Qatar, which receive only the "
        "coordinates. Sign-in codes and order messages are sent by WhatsApp (Meta) and, if you gave one, by email. "
        "Prescriptions you upload are health data: we use them only for your orders, and you can delete them in "
        "your account. Order records are kept for our accounts as the law requires.",
        "body_ar": "إذا ضغطتِ \"استخدام موقعي\" عند إتمام الطلب، نحتفظ بهذا الموقع مع طلبكِ ليجدكِ المندوب، ونبحث عن "
        "الشارع عبر خوادم OpenStreetMap خارج قطر، ولا تصلها إلا الإحداثيات. وتُرسل رموز الدخول ورسائل الطلب عبر "
        "واتساب (Meta)، وبالبريد الإلكتروني إن أعطيتِنا بريداً. والوصفات الطبية التي ترفعينها بيانات صحية: نستخدمها "
        "لطلباتكِ فقط، ويمكنكِ حذفها من حسابكِ. ونحتفظ بسجلات الطلبات في حساباتنا كما يقتضي القانون.",
        "anchor": "location",
    },
]

COD_OLD = "Yes, after verifying your mobile number by WhatsApp, for orders under the cash-on-delivery limit."
COD_NEW = (
    "Yes, after confirming your mobile number by WhatsApp, for orders up to {cod_limit}. "
    "The cash-on-delivery fee is {cod_fee}."
)
COD_NEW_AR = "نعم، بعد تأكيد رقم جوالكِ عبر واتساب، للطلبات حتى {cod_limit}. ورسوم الدفع عند الاستلام {cod_fee}."


def add(apps, schema_editor):
    Page = apps.get_model("content", "Page")
    for slug, sections in (("terms", TERMS), ("privacy", PRIVACY)):
        page = Page.objects.filter(slug=slug).first()
        if not page:
            continue
        there = {s.get("heading") for s in page.sections}
        page.sections = [*page.sections, *(s for s in sections if s["heading"] not in there)]
        page.save(update_fields=["sections"])
    help_page = Page.objects.filter(slug="help").first()
    if help_page:
        for s in help_page.sections:
            if s.get("body") == COD_OLD:
                s["body"], s["body_ar"] = COD_NEW, COD_NEW_AR
        help_page.save(update_fields=["sections"])


class Migration(migrations.Migration):
    dependencies = [("content", "0003_page_layout")]
    operations = [migrations.RunPython(add, migrations.RunPython.noop)]
