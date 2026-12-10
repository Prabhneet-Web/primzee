"""Dev/staging demo data mirroring the approved mockup: 10 PuraLenses products x 3 shades x 24 powers, stocked in Doha.

Arabic strings are drafts for RTL testing; native review is an open item. The real catalogue replaces all of this.
"""

from datetime import date
from decimal import Decimal

from django.conf import settings
from django.core.management import call_command
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction
from django.utils import timezone

from administration.models import StoreSetting
from catalog.editing import power_code
from catalog.models import (
    Attribute,
    AttributeOption,
    Brand,
    Category,
    CategoryAttribute,
    Product,
    ProductAttributeValue,
    ProductMedia,
    ProductVariant,
    Sku,
    SkuAttributeValue,
    VariantAttributeValue,
)
from engagement.models import Banner
from identity.models import Role, User
from inventory.models import InventoryItem, InventoryLot, InventoryMovement, Shelf, Warehouse
from shipping.models import ShippingMethod
from shopping.models import Coupon, Promotion
from tryon.models import VtoAsset

# code, name, name_ar, data_type, scope, unit, filterable
ATTRIBUTES = [
    ("lens_color", "Colour", "اللون", "option", "variant", "", True),
    ("color_family", "Colour family", "عائلة اللون", "option", "variant", "", True),
    ("replacement_schedule", "Replacement", "مدة الاستخدام", "option", "product", "", True),
    ("effect_intensity", "Effect", "التأثير", "option", "product", "", True),
    ("suits_dark_eyes", "Suits dark eyes", "مناسبة للعيون الداكنة", "boolean", "product", "", True),
    ("merch_badge", "Badge", "الشارة", "option", "product", "", False),
    ("lens_material", "Material", "المادة", "option", "product", "", False),
    ("water_content", "Water content", "نسبة الماء", "number", "product", "%", False),
    ("graphic_diameter", "Graphic diameter", "القطر الملوّن", "number", "product", "mm", False),
    ("base_curve", "Base curve", "الانحناء القاعدي", "number", "sku", "mm", False),
    ("lens_diameter", "Diameter", "القطر", "number", "sku", "mm", False),
    ("lens_power", "Power (SPH)", "القوة (SPH)", "number", "sku", "D", True),
    ("pack_quantity", "Lenses per box", "عدد العدسات في العلبة", "number", "sku", "", True),
]
REQUIRED = {"lens_color", "color_family", "replacement_schedule", "lens_power", "pack_quantity"}
VARIANT_AXES = {"lens_color", "lens_power", "pack_quantity"}

# family code -> (label, label_ar, [(shade code, label, label_ar, hex, VTO texture)])
FAMILIES = {
    "brown": (
        "Brown",
        "بني",
        [
            ("cocoa_brown", "Cocoa Brown", "بني كاكاو", "#765139", "prz-cl-12"),
            ("honey_brown", "Honey Brown", "بني عسلي", "#B58A63", "prz-cl-07"),
            ("mocha_brown", "Mocha Brown", "بني موكا", "#8D6B57", "prz-cl-29"),
        ],
    ),
    "gray": (
        "Gray",
        "رمادي",
        [
            ("silver_gray", "Silver Gray", "رمادي فضي", "#839298", "prz-cl-16"),
            ("pearl_gray", "Pearl Gray", "رمادي لؤلؤي", "#AEB9BD", "prz-cl-02"),
            ("graphite_gray", "Graphite Gray", "رمادي جرافيتي", "#626E79", "prz-cl-15"),
        ],
    ),
    "green": (
        "Green",
        "أخضر",
        [
            ("olive_green", "Olive Green", "أخضر زيتوني", "#6D865F", "prz-cl-03"),
            ("sage_green", "Sage Green", "أخضر مريمي", "#A3B29A", "prz-cl-04"),
            ("forest_green", "Forest Green", "أخضر غابي", "#46654D", "prz-cl-10"),
        ],
    ),
    "blue": (
        "Blue",
        "أزرق",
        [
            ("sky_blue", "Sky Blue", "أزرق سماوي", "#7EB6D7", "prz-cl-27"),
            ("ocean_blue", "Ocean Blue", "أزرق محيطي", "#628EAC", "prz-cl-06"),
            ("steel_blue", "Steel Blue", "أزرق فولاذي", "#687D92", "prz-cl-28"),
        ],
    ),
    "hazel": (
        "Hazel",
        "عسلي",
        [
            ("golden_hazel", "Golden Hazel", "عسلي ذهبي", "#B99A62", "prz-cl-23"),
            ("amber_hazel", "Amber Hazel", "عسلي كهرماني", "#AE7C4D", "prz-cl-30"),
            ("soft_hazel", "Soft Hazel", "عسلي ناعم", "#8F8068", "prz-cl-05"),
        ],
    ),
}

OPTIONS = {
    "replacement_schedule": [("daily", "Daily", "يومية"), ("monthly", "Monthly", "شهرية")],
    "effect_intensity": [("natural", "Natural", "طبيعي"), ("enhancing", "Enhancing", "مُبرز"), ("bold", "Bold", "جريء")],
    "lens_material": [
        ("hydrogel", "Hydrogel", "هيدروجيل"),
        ("silicone_hydrogel", "Silicone hydrogel", "سيليكون هيدروجيل"),
    ],
    "merch_badge": [
        ("bestseller", "Bestseller", "الأكثر مبيعاً"),
        ("new_arrival", "New arrival", "وصل حديثاً"),
        ("most_loved", "Most loved", "الأكثر حباً"),
        ("editors_pick", "Editor's pick", "اختيار المحرر"),
        ("new", "New", "جديد"),
        ("limited", "Limited", "إصدار محدود"),
        ("trending", "Trending", "رائج"),
        ("popular", "Popular", "شائع"),
        ("new_shade", "New shade", "لون جديد"),
        ("curated", "Curated", "مختار بعناية"),
    ],
}

# From the mockup PRODUCTS list:
# code, name, name_ar, family, default shade, price, was, badge, wear, effect, desc, desc_ar
PRODUCTS = [
    (
        "DSM",
        "Diamond Silver Mist",
        "ضباب الفضة الماسي",
        "gray",
        0,
        129,
        149,
        "bestseller",
        "daily",
        "bold",
        "A cool silver-gray shade with a soft natural finish.",
        "درجة رمادية فضية باردة بلمسة طبيعية ناعمة.",
    ),
    (
        "ODC",
        "One Day Colour",
        "لون اليوم الواحد",
        "blue",
        1,
        119,
        None,
        "new_arrival",
        "daily",
        "enhancing",
        "A luminous blue shade made for a confident look.",
        "درجة زرقاء مضيئة لإطلالة واثقة.",
    ),
    (
        "ASB",
        "Ash Brown",
        "بني رمادي",
        "brown",
        2,
        119,
        139,
        "most_loved",
        "daily",
        "natural",
        "Warm brown tones with delicate, dimensional colour.",
        "درجات بنية دافئة بلون رقيق متعدد الأبعاد.",
    ),
    (
        "ALB",
        "Almond Brown",
        "بني لوزي",
        "hazel",
        1,
        129,
        None,
        "editors_pick",
        "daily",
        "natural",
        "A subtle almond-hazel shade for everyday elegance.",
        "درجة عسلية لوزية هادئة لأناقة كل يوم.",
    ),
    (
        "VLC",
        "Velvet Cocoa",
        "كاكاو مخملي",
        "brown",
        0,
        139,
        159,
        "new",
        "monthly",
        "natural",
        "A rich chocolate shade that adds warmth and definition.",
        "درجة شوكولاتة غنية تضيف دفئاً ووضوحاً.",
    ),
    (
        "IRH",
        "Iris Haze",
        "ضباب القزحية",
        "gray",
        2,
        135,
        None,
        "limited",
        "monthly",
        "enhancing",
        "Smoky gray with an elegant translucent finish.",
        "رمادي دخاني بلمسة شفافة أنيقة.",
    ),
    (
        "SKB",
        "Skyline Blue",
        "أزرق الأفق",
        "blue",
        0,
        145,
        169,
        "trending",
        "monthly",
        "bold",
        "A light blue edit with a fresh expressive finish.",
        "درجة زرقاء فاتحة بلمسة منعشة ومعبّرة.",
    ),
    (
        "GDH",
        "Golden Hazel",
        "عسلي ذهبي",
        "hazel",
        0,
        129,
        None,
        "popular",
        "monthly",
        "enhancing",
        "Golden hazel hues with gentle depth.",
        "درجات عسلية ذهبية بعمق لطيف.",
    ),
    (
        "OLS",
        "Olive Story",
        "حكاية الزيتون",
        "green",
        0,
        135,
        155,
        "new_shade",
        "monthly",
        "enhancing",
        "Soft olive green for distinctive styling.",
        "أخضر زيتوني ناعم لإطلالة مميزة.",
    ),
    (
        "FRM",
        "Forest Muse",
        "إلهام الغابة",
        "green",
        2,
        149,
        None,
        "curated",
        "monthly",
        "bold",
        "Earthy green tones for a beautifully bold look.",
        "درجات خضراء ترابية لإطلالة جريئة وجميلة.",
    ),
]
PACKSHOTS = {"DSM": "gray", "ODC": "blue", "ASB": "brown", "ALB": "almond"}  # the mockup has 4 real packshots
POWERS = [Decimal("0.00")] + [Decimal(-50 - 25 * i) / 100 for i in range(23)]  # 0.00, -0.50 ... -6.00


SECTION_COPY = {
    ("color_family", "brown"): (
        "Warm, grounded and quietly radiant.",
        "دافئة، هادئة، ومشرقة بلطف.",
        "/demo/eye-brown.webp",
    ),
    ("color_family", "gray"): ("Cool silver with a luminous edge.", "فضة باردة بلمعة مضيئة.", "/demo/eye-gray.webp"),
    ("color_family", "green"): (
        "Olive and sage. Rare, earthy, distinctive.",
        "زيتوني ومريمي. نادر، ترابي، ومميز.",
        "/demo/eye-green.webp",
    ),
    ("color_family", "blue"): (
        "Clear blues with a sense of depth.",
        "زرقة صافية بإحساس بالعمق.",
        "/demo/eye-blue.webp",
    ),
    ("color_family", "hazel"): (
        "Golden amber and soft honey light.",
        "كهرمان ذهبي وضوء عسلي ناعم.",
        "/demo/eye-hazel.webp",
    ),
    ("replacement_schedule", "daily"): (
        "One fresh pair every morning, nothing to clean or store.",
        "زوج جديد كل صباح، دون تنظيف أو تخزين.",
        "",
    ),
    ("replacement_schedule", "monthly"): (
        "Reusable lenses for up to a month, with a simple care routine.",
        "عدسات قابلة لإعادة الاستخدام حتى شهر، بروتين عناية بسيط.",
        "",
    ),
}
DEV_STAFF_PASSWORD = "primzee-dev-admin"  # noqa: S105 (local demo data; seed_demo refuses to run outside DEBUG)


class Command(BaseCommand):
    help = "Load demo catalogue, stock, shipping, PRIMZEE10 and a demo shopper (DEBUG only)."

    def handle(self, *args, **options):
        if not settings.DEBUG:
            raise CommandError(
                "seed_demo only runs with DJANGO_DEBUG=1. Production data comes from the real catalogue."
            )
        if Category.objects.filter(category_slug="contact-lenses").exists():
            self.stdout.write("Catalogue already seeded.")
        else:
            with transaction.atomic():
                self._seed()
            self.stdout.write(
                self.style.SUCCESS(f"Seeded {Product.objects.count()} products, {Sku.objects.count()} SKUs.")
            )
        self._staff()
        self._section_copy()
        # The demo's pictures live in the image library, not in the website (Admin > Images).
        call_command("move_demo_media", stdout=self.stdout)
        if not StoreSetting.objects.filter(setting_key="home_offer_code").exists():
            StoreSetting.objects.create(setting_key="home_offer_code", setting_value="PRIMZEE10")

    def _section_copy(self) -> None:
        """Shop-section copy and photos for the demo families and wear types (staff edit them in the admin)."""
        for (attribute, code), (en, ar, image) in SECTION_COPY.items():
            AttributeOption.objects.filter(
                attribute__attribute_code=attribute, option_code=code, description=""
            ).update(description=en, description_ar=ar, image_url=image)

    def _staff(self) -> None:
        """PRIMZEE Admin sign-ins for local testing: one with every permission, one read-mostly support role."""
        for email, role_code in (("admin@example.com", "super_admin"), ("support@example.com", "customer_support")):
            if User.objects.filter(email=email).exists():
                continue
            user = User.objects.create_user(email=email, password=DEV_STAFF_PASSWORD, is_staff=True)
            user.roles.add(Role.objects.get(role_code=role_code))
            self.stdout.write(f"Staff sign-in: {email} / {DEV_STAFF_PASSWORD} ({role_code})")

    def _seed(self) -> None:
        now = timezone.now()
        root = Category.objects.create(
            category_name="Contact Lenses", category_name_ar="العدسات اللاصقة", category_slug="contact-lenses"
        )
        coloured = Category.objects.create(
            parent_category=root,
            category_name="Coloured Lenses",
            category_name_ar="العدسات الملوّنة",
            category_slug="coloured-lenses",
            description="Colour contact lenses in daily and monthly wear, layered like a real iris.",
            description_ar="عدسات لاصقة ملوّنة يومية وشهرية، بطبقات تشبه القزحية الطبيعية.",
        )
        brand = Brand.objects.create(brand_name="PuraLenses", brand_slug="puralenses")

        attrs = {
            code: Attribute.objects.create(
                attribute_code=code,
                attribute_name=name,
                attribute_name_ar=name_ar,
                data_type=dtype,
                attribute_scope=scope,
                unit_code=unit,
                is_filterable=filterable,
                sort_order=order * 10,
            )
            for order, (code, name, name_ar, dtype, scope, unit, filterable) in enumerate(ATTRIBUTES)
        }
        CategoryAttribute.objects.bulk_create(
            CategoryAttribute(
                category=coloured, attribute=a, is_required=c in REQUIRED, is_variant_axis=c in VARIANT_AXES
            )
            for c, a in attrs.items()
        )
        opt: dict[tuple[str, str], AttributeOption] = {}
        for attr_code, rows in OPTIONS.items():
            for i, (code, label, label_ar) in enumerate(rows):
                opt[attr_code, code] = AttributeOption.objects.create(
                    attribute=attrs[attr_code],
                    option_code=code,
                    option_label=label,
                    option_label_ar=label_ar,
                    sort_order=i,
                )
        for i, (family, (label, label_ar, shades)) in enumerate(FAMILIES.items()):
            opt["color_family", family] = AttributeOption.objects.create(
                attribute=attrs["color_family"],
                option_code=family,
                option_label=label,
                option_label_ar=label_ar,
                color_hex=shades[0][3],
                sort_order=i,
            )
            for j, (code, s_label, s_label_ar, hex_, _texture) in enumerate(shades):
                opt["lens_color", code] = AttributeOption.objects.create(
                    attribute=attrs["lens_color"],
                    option_code=code,
                    option_label=s_label,
                    option_label_ar=s_label_ar,
                    color_hex=hex_,
                    sort_order=i * 10 + j,
                )

        warehouse = Warehouse.objects.create(
            warehouse_code="DOH-01",
            warehouse_name="Doha main warehouse",
            city="Doha",
            address="Street 24, Industrial Area",
        )
        # Aisles A-C, racks 1-6, shelves 1-4; each product has a rack, each shade a shelf on it.
        Shelf.objects.bulk_create(
            Shelf(warehouse=warehouse, aisle=a, rack=r, level=lv)
            for a in "ABC"
            for r in range(1, 7)
            for lv in range(1, 5)
        )
        shelves = {(s.aisle, s.rack, s.level): s for s in warehouse.shelves.all()}
        wakrah = Warehouse.objects.create(
            warehouse_code="WAK-01", warehouse_name="Al Wakrah warehouse", city="Al Wakrah"
        )
        Shelf.objects.bulk_create(
            Shelf(warehouse=wakrah, aisle="A", rack=r, level=lv) for r in range(1, 5) for lv in range(1, 4)
        )
        sku_values, items, barcode = [], [], 0
        for p_order, (
            code,
            name,
            name_ar,
            family,
            default,
            price,
            was,
            badge,
            wear,
            effect,
            desc,
            desc_ar,
        ) in enumerate(PRODUCTS):
            product = Product.objects.create(
                category=coloured,
                brand=brand,
                product_name=name,
                product_name_ar=name_ar,
                product_slug=f"puralenses-{name.lower().replace(' ', '-')}",
                short_description=desc,
                short_description_ar=desc_ar,
                product_status="active",
                published_at=now,
            )
            ProductAttributeValue.objects.bulk_create(
                [
                    ProductAttributeValue(
                        product=product,
                        attribute=attrs["replacement_schedule"],
                        option=opt["replacement_schedule", wear],
                    ),
                    ProductAttributeValue(
                        product=product, attribute=attrs["effect_intensity"], option=opt["effect_intensity", effect]
                    ),
                    ProductAttributeValue(
                        product=product, attribute=attrs["merch_badge"], option=opt["merch_badge", badge]
                    ),
                    ProductAttributeValue(
                        product=product, attribute=attrs["suits_dark_eyes"], value_boolean=code != "ODC"
                    ),
                    ProductAttributeValue(
                        product=product, attribute=attrs["lens_material"], option=opt["lens_material", "hydrogel"]
                    ),
                    ProductAttributeValue(
                        product=product,
                        attribute=attrs["water_content"],
                        value_number=Decimal(38 if wear == "daily" else 42),
                    ),
                    ProductAttributeValue(
                        product=product, attribute=attrs["graphic_diameter"], value_number=Decimal("13.4")
                    ),
                ]
            )
            fam_label = FAMILIES[family][0].lower()
            ProductMedia.objects.bulk_create(
                [
                    ProductMedia(
                        product=product,
                        media_type="image",
                        media_role="eye_closeup",
                        media_url=f"/demo/eye-{fam_label}.webp",
                        alt_text=f"{name} worn on the eye",
                        sort_order=1,
                    ),
                    ProductMedia(
                        product=product,
                        media_type="image",
                        media_role="model",
                        media_url=f"/demo/face-{fam_label}.webp",
                        alt_text=f"Model wearing {FAMILIES[family][0]} lenses",
                        sort_order=2,
                    ),
                    *(
                        [
                            ProductMedia(
                                product=product,
                                media_type="image",
                                media_role="packshot",
                                is_primary=True,
                                media_url=f"/demo/pack-{PACKSHOTS[code]}.jpg",
                                alt_text=f"{name} box",
                                sort_order=0,
                            )
                        ]
                        if code in PACKSHOTS
                        else []
                    ),
                ]
            )
            pack = 10 if wear == "daily" else 2
            shades = FAMILIES[family][2]
            ordered = [shades[default]] + [s for i, s in enumerate(shades) if i != default]  # default shade first
            for v_order, (shade, s_label, s_label_ar, _hex, texture) in enumerate(ordered):
                variant = ProductVariant.objects.create(
                    product=product,
                    variant_code=f"PRZ-{code}-{shade.upper().replace('_', '')[:8]}",
                    variant_name=s_label,
                    variant_name_ar=s_label_ar,
                    sort_order=v_order,
                )
                VariantAttributeValue.objects.bulk_create(
                    [
                        VariantAttributeValue(
                            variant=variant, attribute=attrs["lens_color"], option=opt["lens_color", shade]
                        ),
                        VariantAttributeValue(
                            variant=variant, attribute=attrs["color_family"], option=opt["color_family", family]
                        ),
                    ]
                )
                VtoAsset.objects.create(variant=variant, texture_url=f"/contacts/primzee/{texture}/v1.webp")
                for power in POWERS:
                    barcode += 1
                    sku = Sku.objects.create(
                        variant=variant,
                        sku_code=f"{variant.variant_code}-{power_code(power)}-{pack}",
                        barcode=f"62900{barcode:08d}",
                        price_amount=Decimal(price),
                        compare_at_amount=Decimal(was) if was else None,
                    )
                    sku_values += [
                        SkuAttributeValue(sku=sku, attribute=attrs["lens_power"], value_number=power),
                        SkuAttributeValue(sku=sku, attribute=attrs["pack_quantity"], value_number=Decimal(pack)),
                        SkuAttributeValue(sku=sku, attribute=attrs["base_curve"], value_number=Decimal("8.6")),
                        SkuAttributeValue(sku=sku, attribute=attrs["lens_diameter"], value_number=Decimal("14.2")),
                    ]
                    sold_out = p_order % 4 == 0 and power <= Decimal("-5.75")  # some high powers out of stock
                    items.append((sku, 0 if sold_out else 25))
        SkuAttributeValue.objects.bulk_create(sku_values)

        inventory = InventoryItem.objects.bulk_create(
            InventoryItem(sku=sku, warehouse=warehouse, quantity_on_hand=qty, reorder_level=5) for sku, qty in items
        )
        racks = {pid: i for i, pid in enumerate(dict.fromkeys(item.sku.variant.product_id for item in inventory))}

        def place(item) -> Shelf:
            i = racks[item.sku.variant.product_id]
            return shelves["ABC"[i // 6], i % 6 + 1, item.sku.variant.sort_order % 4 + 1]

        lots = InventoryLot.objects.bulk_create(
            InventoryLot(
                inventory_item=item,
                lot_number=f"L2611{item.pk:05d}",
                shelf=place(item),
                expiry_date=date(2028, 6, 30),
                quantity_on_hand=item.quantity_on_hand,
            )
            for item in inventory
            if item.quantity_on_hand
        )
        InventoryMovement.objects.bulk_create(
            InventoryMovement(
                inventory_item=lot.inventory_item,
                inventory_lot=lot,
                movement_type="receipt",
                quantity_delta=lot.quantity_on_hand,
                note="Demo opening stock",
            )
            for lot in lots
        )

        ShippingMethod.objects.bulk_create(
            [
                ShippingMethod(
                    method_code="standard",
                    method_name="Standard delivery",
                    method_name_ar="توصيل عادي",
                    carrier_code="aramex",
                    base_rate_amount=0,
                    estimated_days_min=3,
                    estimated_days_max=5,
                ),
                ShippingMethod(
                    method_code="express",
                    method_name="Express delivery",
                    method_name_ar="توصيل سريع",
                    carrier_code="aramex",
                    base_rate_amount=25,
                    estimated_days_min=1,
                    estimated_days_max=1,
                ),
                ShippingMethod(
                    method_code="same_day",
                    method_name="Same-day delivery (Doha)",
                    method_name_ar="توصيل في نفس اليوم (الدوحة)",
                    carrier_code="primzee",
                    base_rate_amount=35,
                    estimated_days_min=0,
                    estimated_days_max=0,
                ),
            ]
        )
        welcome = Promotion.objects.create(promotion_name="Welcome 10%", promotion_type="percentage", discount_value=10)
        Coupon.objects.create(promotion=welcome, coupon_code="PRIMZEE10", is_first_order_only=True)
        # Home hero: the image, and the shades its picker cycles (the mockup's HERO list), managed as banners.
        hero = ["skyline-blue", "olive-story", "golden-hazel", "diamond-silver-mist", "velvet-cocoa"]
        Banner.objects.bulk_create(
            Banner(
                banner_title="Close-up beauty portrait of a model with light green-grey eyes" if i == 0 else slug,
                banner_title_ar="صورة قريبة لعارضة بعينين بلون أخضر رمادي فاتح" if i == 0 else "",
                placement_code="home_hero",
                image_url="/demo/hero-model.jpg" if i == 0 else "",
                link_url=f"/p/puralenses-{slug}",
                sort_order=i,
            )
            for i, slug in enumerate(hero)
        )
        Banner.objects.bulk_create(
            [
                Banner(
                    banner_title="Code PRIMZEE10 · 10% off your first order",
                    banner_title_ar="استخدمي الرمز PRIMZEE10 · خصم 10% على طلبكِ الأول",
                    placement_code="home_strip",
                ),
                Banner(
                    banner_title="Complimentary standard delivery",
                    banner_title_ar="توصيل عادي مجاني",
                    placement_code="home_strip",
                    sort_order=1,
                ),
                # The app's first-open slides (staff replace them with their own pictures and words).
                *(
                    Banner(
                        banner_title=title,
                        banner_title_ar=title_ar,
                        placement_code="app_welcome",
                        image_url=f"/demo/face-{family}.webp",
                        sort_order=i,
                    )
                    for i, (family, title, title_ar) in enumerate(
                        [
                            ("hazel", "Colour that looks like you", "لونٌ يشبهكِ"),
                            ("green", "Try a shade on with your camera", "جرّبي اللون بكاميرا هاتفكِ"),
                            (
                                "gray",
                                "Genuine PuraLenses, delivered in Qatar",
                                "عدسات PuraLenses أصلية، توصيل داخل قطر",
                            ),
                        ]
                    )
                ),
            ]
        )
        User.objects.create_user(
            email="alex@example.com",
            phone_number="+97455550101",
            first_name="Alex",
            last_name="Taylor",
            phone_verified_at=now,
        )
