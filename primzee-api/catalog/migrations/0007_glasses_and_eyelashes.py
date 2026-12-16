"""Glasses and Eyelashes join Lenses, both switched off (Admin > Categories turns them on).

Every row is found by its code first, so names, words and options staff already edited are kept. The specs come from
the owner's three documents (2026-12-16); no colours or colour lists. The Arabic is a draft for native review.
"""

from django.db import migrations

CATEGORIES = {
    "coloured-lenses": {
        "category_name": "Lenses",
        "category_name_ar": "العدسات",
        "description": "Colour contact lenses in daily and monthly wear, layered like a real iris.",
        "description_ar": "عدسات لاصقة ملوّنة يومية وشهرية، بطبقات تشبه القزحية الطبيعية.",
        "product_kind": "lenses",
        "expiry_rule": "required",
        "can_reorder": True,
        "return_condition": "For hygiene, lenses can only be returned in unopened boxes.",
        "return_condition_ar": "لأسباب صحية، لا تُرجع العدسات إلا في علب غير مفتوحة.",
        "safety_note": "Contact lenses are medical devices. Suitability and prescription should be confirmed by an "
        "eye-care professional.",
        "safety_note_ar": "العدسات اللاصقة أجهزة طبية. يجب أن يؤكد أخصائي العيون مدى ملاءمتها والقوة المناسبة.",
    },
    "glasses": {
        "category_name": "Glasses",
        "category_name_ar": "النظارات",
        "description": "Optical frames and sunglasses, measured so you know they fit.",
        "description_ar": "إطارات طبية ونظارات شمسية بمقاسات واضحة لتناسب وجهك.",
        "sort_order": 1,
        "is_active": False,
        "product_kind": "glasses",
        "expiry_rule": "none",
        "can_reorder": False,
        "return_condition": "Glasses can be returned unworn, with their case and tags.",
        "return_condition_ar": "يمكن إرجاع النظارات غير المستعملة مع علبتها وبطاقاتها.",
    },
    "eyelashes": {
        "category_name": "Eyelashes",
        "category_name_ar": "الرموش",
        "description": "Lash styles from barely there to full volume, with every length and curl listed.",
        "description_ar": "رموش من المظهر الطبيعي إلى الكثافة الكاملة، مع توضيح كل طول وانحناء.",
        "sort_order": 2,
        "is_active": False,
        "product_kind": "lashes",
        "expiry_rule": "optional",
        "can_reorder": True,
        "return_condition": "For hygiene, lashes can only be returned in a sealed pack.",
        "return_condition_ar": "لأسباب صحية، لا تُرجع الرموش إلا في عبوة مختومة.",
        "safety_note": "Lash adhesive can cause an allergic reaction. Try a little on your skin 24 hours before first "
        "use, and stop if your eyes or skin feel irritated.",
        "safety_note_ar": "قد يسبب لاصق الرموش حساسية. جرّبي كمية صغيرة على بشرتك قبل أول استخدام بـ24 ساعة، وتوقفي عن "
        "الاستخدام إذا شعرتِ بتهيّج في العين أو البشرة.",
    },
}

YES_NO = [("yes", "Yes", "نعم"), ("no", "No", "لا")]

# category -> [(code, name, Arabic name, type, scope, unit, rules, options)]. Rules: required, axis (tells two items or
# versions apart), multiple (several options at once), highlight (beside the price), and where the shop filters by it:
# lead, main or more. Options: (code, label, Arabic label[, description, Arabic description]).
ATTRIBUTES = {
    "coloured-lenses": [
        ("lens_color", "Colour", "اللون", "option", "variant", "", "required axis filterable", []),
        ("color_family", "Colour family", "عائلة اللون", "option", "variant", "", "required lead", []),
        (
            "replacement_schedule",
            "Replacement",
            "مدة الاستخدام",
            "option",
            "product",
            "",
            "required main",
            [
                ("daily", "Daily", "يومية"),
                ("biweekly", "2-weekly", "كل أسبوعين"),
                ("monthly", "Monthly", "شهرية"),
                ("quarterly", "3-monthly", "كل 3 أشهر"),
                ("semiannual", "6-monthly", "كل 6 أشهر"),
                ("annual", "Yearly", "سنوية"),
            ],
        ),
        (
            "effect_intensity",
            "Effect",
            "التأثير",
            "option",
            "product",
            "",
            "main",
            [("natural", "Natural", "طبيعي"), ("enhancing", "Enhancing", "مُبرز"), ("bold", "Bold", "جريء")],
        ),
        ("suits_dark_eyes", "Suits dark eyes", "مناسبة للعيون الداكنة", "boolean", "product", "", "main", []),
        ("merch_badge", "Badge", "الشارة", "option", "product", "", "", []),
        (
            "lens_material",
            "Material",
            "المادة",
            "option",
            "product",
            "",
            "",
            [
                ("hydrogel", "Hydrogel", "هيدروجيل"),
                ("silicone_hydrogel", "Silicone hydrogel", "سيليكون هيدروجيل"),
                ("rigid_gas_permeable", "Rigid gas permeable", "صلبة منفذة للغاز"),
            ],
        ),
        ("water_content", "Water content", "نسبة الماء", "number", "product", "%", "", []),
        ("graphic_diameter", "Graphic diameter", "القطر الملوّن", "number", "product", "mm", "", []),
        ("base_curve", "Base curve", "الانحناء القاعدي", "number", "sku", "mm", "", []),
        ("lens_diameter", "Diameter", "القطر", "number", "sku", "mm", "", []),
        ("lens_power", "Power (SPH)", "القوة (SPH)", "number", "sku", "D", "required axis main", []),
        ("pack_quantity", "Lenses per box", "عدد العدسات في العلبة", "number", "sku", "", "required axis filterable", []),
        (
            "lens_look",
            "Look",
            "الإطلالة",
            "option",
            "product",
            "",
            "main",
            [
                ("natural", "Natural", "طبيعية"),
                ("elegant", "Elegant", "أنيقة"),
                ("glamorous", "Glamorous", "فاتنة"),
                ("dramatic", "Dramatic", "درامية"),
            ],
        ),
        (
            "limbal_ring",
            "Limbal ring",
            "الحلقة الخارجية",
            "option",
            "product",
            "",
            "main",
            [("none", "No ring", "بدون حلقة"), ("soft", "Soft ring", "حلقة ناعمة"), ("defined", "Defined ring", "حلقة واضحة")],
        ),
        (
            "color_pattern",
            "Tones",
            "عدد الدرجات",
            "option",
            "product",
            "",
            "",
            [
                ("single", "Single-tone", "درجة واحدة"),
                ("two", "Two-tone", "درجتان"),
                ("three", "Three-tone", "ثلاث درجات"),
                ("multi", "Multi-tone", "متعددة الدرجات"),
            ],
        ),
        (
            "enlargement",
            "Enlargement",
            "تكبير العين",
            "option",
            "product",
            "",
            "",
            [("natural", "Natural", "طبيعي"), ("moderate", "Moderate", "متوسط"), ("enlarged", "Enlarged", "مُكبِّر")],
        ),
        (
            "lens_uv",
            "UV protection",
            "الحماية من الأشعة فوق البنفسجية",
            "option",
            "product",
            "",
            "more",
            [("none", "None", "لا توجد"), ("class_1", "Class 1", "الفئة 1"), ("class_2", "Class 2", "الفئة 2")],
        ),
        ("oxygen_permeability", "Oxygen permeability (Dk)", "نفاذية الأكسجين (Dk)", "number", "product", "", "", []),
        ("oxygen_transmissibility", "Oxygen flow (Dk/t)", "انتقال الأكسجين (Dk/t)", "number", "product", "", "", []),
        ("center_thickness", "Centre thickness", "سماكة المركز", "number", "product", "mm", "", []),
        (
            "lens_design",
            "Lens design",
            "تصميم العدسة",
            "option",
            "product",
            "",
            "",
            [("spherical", "Spherical", "كروي"), ("aspherical", "Aspherical", "لا كروي")],
        ),
        (
            "wearing_schedule",
            "Wearing schedule",
            "جدول الارتداء",
            "option",
            "product",
            "",
            "",
            [("daily_wear", "Daily wear", "ارتداء نهاري"), ("extended_wear", "Extended wear", "ارتداء ممتد")],
        ),
        ("surface_technology", "Surface technology", "تقنية السطح", "text", "product", "", "", []),
        ("moisture_technology", "Moisture technology", "تقنية الترطيب", "text", "product", "", "", []),
    ],
    "glasses": [
        (
            "glasses_type",
            "Type",
            "النوع",
            "option",
            "product",
            "",
            "required main highlight",
            [("optical", "Optical frames", "إطارات طبية"), ("sunglasses", "Sunglasses", "نظارات شمسية")],
        ),
        ("polarised", "Polarised", "مستقطبة", "boolean", "product", "", "main", []),
        (
            "frame_shape",
            "Shape",
            "الشكل",
            "option",
            "product",
            "",
            "required lead highlight",
            [
                ("round", "Round", "دائري"),
                ("oval", "Oval", "بيضاوي"),
                ("square", "Square", "مربع"),
                ("rectangle", "Rectangle", "مستطيل"),
                ("cat_eye", "Cat-eye", "عين القطة"),
                ("aviator", "Aviator", "أفياتور"),
                ("browline", "Browline", "براولاين"),
                ("butterfly", "Butterfly", "فراشة"),
                ("geometric", "Geometric", "هندسي"),
            ],
        ),
        (
            "rim_type",
            "Rim",
            "الحافة",
            "option",
            "product",
            "",
            "main highlight",
            [
                ("full", "Full rim", "حافة كاملة"),
                ("semi", "Semi-rimless", "نصف حافة"),
                ("rimless", "Rimless", "بدون حافة"),
            ],
        ),
        (
            "frame_material",
            "Material",
            "المادة",
            "option",
            "product",
            "",
            "main",
            [
                ("acetate", "Acetate", "أسيتات"),
                ("metal", "Metal", "معدن"),
                ("titanium", "Titanium", "تيتانيوم"),
                ("stainless_steel", "Stainless steel", "ستانلس ستيل"),
                ("tr90", "TR90", "TR90"),
                ("mixed", "Mixed materials", "مواد مختلطة"),
            ],
        ),
        (
            "frame_for",
            "Who it's for",
            "مناسبة لـ",
            "option",
            "product",
            "",
            "main",
            [
                ("women", "Women", "النساء"),
                ("men", "Men", "الرجال"),
                ("unisex", "Unisex", "الجنسين"),
                ("kids", "Kids", "الأطفال"),
            ],
        ),
        (
            "frame_fit",
            "Fit",
            "المقاس العام",
            "option",
            "product",
            "",
            "main highlight",
            [("narrow", "Narrow fit", "ضيق"), ("medium", "Medium fit", "متوسط"), ("wide", "Wide fit", "واسع")],
        ),
        (
            "frame_uv",
            "UV protection",
            "الحماية من الأشعة فوق البنفسجية",
            "option",
            "product",
            "",
            "",
            [("uv400", "UV400", "UV400"), ("uv380", "UV380", "UV380"), ("none", "None", "لا توجد")],
        ),
        (
            "fitted_lens",
            "Lenses fitted",
            "العدسات المركّبة",
            "option",
            "product",
            "",
            "",
            [
                ("demo", "Demo lenses (replace before wear)", "عدسات عرض (تُستبدل قبل الاستخدام)"),
                ("plain", "Plain lenses, no power", "عدسات شفافة بدون قوة"),
                ("tinted", "Tinted lenses, no power", "عدسات ملوّنة بدون قوة"),
            ],
        ),
        ("merch_badge", "Badge", "الشارة", "option", "product", "", "", []),
        ("frame_lens_width", "Lens width", "عرض العدسة", "number", "sku", "mm", "required axis", []),
        ("frame_bridge", "Bridge", "الجسر", "number", "sku", "mm", "required axis", []),
        ("frame_temple", "Temple length", "طول الذراع", "number", "sku", "mm", "required axis", []),
        ("frame_lens_height", "Lens height", "ارتفاع العدسة", "number", "sku", "mm", "", []),
        ("frame_total_width", "Total width", "العرض الكلي", "number", "sku", "mm", "", []),
        ("frame_weight", "Weight", "الوزن", "number", "sku", "g", "", []),
        ("frame_base_curve", "Base curve", "انحناء العدسة", "number", "sku", "", "", []),
    ],
    "eyelashes": [
        (
            "lash_style",
            "Style",
            "الستايل",
            "option",
            "product",
            "",
            "required lead highlight",
            [
                ("classic", "Classic", "كلاسيك"),
                ("wispy", "Wispy", "ويسبي"),
                ("cat_eye", "Cat eye", "عين القطة"),
                ("doll_eye", "Doll eye", "عين الدمية"),
                ("volume", "Volume", "كثيفة"),
                ("dramatic", "Dramatic", "درامية"),
                ("hybrid", "Hybrid", "هايبرد"),
                ("fox_eye", "Fox eye", "عين الثعلب"),
                ("russian_volume", "Russian volume", "الكثافة الروسية"),
                ("mega_volume", "Mega volume", "ميغا فوليوم"),
                ("wet_look", "Wet look", "المظهر الرطب"),
                ("manga", "Manga", "مانغا"),
            ],
        ),
        (
            "lash_density",
            "Density",
            "الكثافة",
            "option",
            "product",
            "",
            "main highlight",
            [
                ("ultra_light", "Ultra light", "خفيفة جداً", "Minimal enhancement", "لمسة بسيطة"),
                ("light", "Light", "خفيفة", "Natural, everyday", "طبيعية ويومية"),
                ("medium", "Medium", "متوسطة", "Balanced fullness", "كثافة متوازنة"),
                ("full", "Full", "كثيفة", "Noticeable volume", "كثافة ملحوظة"),
                ("extra_full", "Extra full", "كثيفة جداً", "Glamorous", "إطلالة فاتنة"),
                ("mega", "Mega volume", "أقصى كثافة", "Maximum fullness", "أعلى كثافة"),
            ],
        ),
        (
            "lash_application",
            "Application",
            "طريقة التركيب",
            "option",
            "product",
            "",
            "required main highlight",
            [
                ("full_strip", "Full strip", "شريط كامل"),
                ("half_strip", "Half strip", "نصف شريط"),
                ("cluster", "Clusters", "مجموعات"),
                ("individual", "Individual lashes", "رموش فردية"),
                ("magnetic", "Magnetic", "مغناطيسية"),
                ("self_adhesive", "Self-adhesive", "ذاتية اللصق"),
            ],
        ),
        (
            "lash_occasion",
            "Occasion",
            "المناسبة",
            "option",
            "product",
            "",
            "main multiple",
            [
                ("everyday", "Everyday", "كل يوم"),
                ("office", "Office", "العمل"),
                ("casual", "Casual", "كاجوال"),
                ("evening", "Evening", "المساء"),
                ("wedding", "Wedding", "الزفاف"),
                ("party", "Party", "الحفلات"),
                ("photoshoot", "Photoshoot", "جلسات التصوير"),
                ("special_event", "Special events", "المناسبات الخاصة"),
                ("no_makeup", "No-makeup look", "بدون مكياج"),
            ],
        ),
        (
            "lash_eye_shape",
            "Eye shape",
            "شكل العين",
            "option",
            "product",
            "",
            "main multiple",
            [
                ("almond", "Almond", "لوزية"),
                ("round", "Round", "دائرية"),
                ("hooded", "Hooded", "مبطّنة"),
                ("monolid", "Monolid", "أحادية الجفن"),
                ("upturned", "Upturned", "مرفوعة للأعلى"),
                ("downturned", "Downturned", "مائلة للأسفل"),
                ("deep_set", "Deep-set", "غائرة"),
                ("prominent", "Prominent", "بارزة"),
                ("close_set", "Close-set", "متقاربة"),
                ("wide_set", "Wide-set", "متباعدة"),
            ],
        ),
        ("merch_badge", "Badge", "الشارة", "option", "product", "", "", []),
        ("lash_inner_length", "Inner corner length", "الطول عند الزاوية الداخلية", "number", "product", "mm", "", []),
        ("lash_center_length", "Centre length", "الطول في الوسط", "number", "product", "mm", "", []),
        ("lash_outer_length", "Outer corner length", "الطول عند الزاوية الخارجية", "number", "product", "mm", "", []),
        (
            "lash_volume",
            "Volume (fans)",
            "الحجم (عدد الشعيرات)",
            "option",
            "product",
            "",
            "",
            [
                *((f"{n}d", f"{n}D", f"{n}D") for n in (1, 2, 3, 4, 5, 6, 8, 10)),
                ("12d", "12D and above", "12D وأكثر"),
            ],
        ),
        (
            "lash_fibre",
            "Fibre thickness",
            "سماكة الشعيرة",
            "option",
            "product",
            "",
            "",
            [
                ("0_03", "0.03 mm, ultra fine", "0.03 مم، فائقة الدقة"),
                ("0_05", "0.05 mm, extra fine", "0.05 مم، دقيقة جداً"),
                ("0_07", "0.07 mm, fine", "0.07 مم، دقيقة"),
                ("0_10", "0.10 mm, light", "0.10 مم، خفيفة"),
                ("0_12", "0.12 mm, medium", "0.12 مم، متوسطة"),
                ("0_15", "0.15 mm, standard", "0.15 مم، قياسية"),
                ("0_18", "0.18 mm, thick", "0.18 مم، سميكة"),
                ("0_20", "0.20 mm, extra thick", "0.20 مم، سميكة جداً"),
                ("0_25", "0.25 mm, ultra thick", "0.25 مم، فائقة السماكة"),
            ],
        ),
        (
            "lash_material",
            "Material",
            "المادة",
            "option",
            "product",
            "",
            "more",
            [
                ("synthetic", "Synthetic", "صناعية"),
                ("pbt", "PBT", "PBT"),
                ("faux_mink", "Faux mink", "فو مينك"),
                ("faux_silk", "Faux silk", "حرير صناعي"),
                ("natural_hair", "Natural hair", "شعر طبيعي"),
            ],
        ),
        (
            "lash_finish",
            "Finish",
            "اللمسة النهائية",
            "option",
            "product",
            "",
            "",
            [("matte", "Matte", "مطفية"), ("semi_matte", "Semi-matte", "نصف مطفية"), ("glossy", "Glossy", "لامعة")],
        ),
        (
            "lash_band",
            "Band",
            "الشريط",
            "option",
            "product",
            "",
            "",
            [
                ("transparent", "Transparent", "شفاف"),
                ("black", "Black", "أسود"),
                ("cotton", "Cotton", "قطني"),
                ("flexible", "Flexible", "مرن"),
                ("bandless", "Bandless", "بدون شريط"),
            ],
        ),
        (
            "lash_band_thickness",
            "Band thickness",
            "سماكة الشريط",
            "option",
            "product",
            "",
            "",
            [("ultra_thin", "Ultra-thin", "رفيع جداً"), ("thin", "Thin", "رفيع"), ("standard", "Standard", "قياسي")],
        ),
        ("lash_band_length", "Band length", "طول الشريط", "number", "product", "mm", "", []),
        (
            "lash_flexibility",
            "Flexibility",
            "المرونة",
            "option",
            "product",
            "",
            "",
            [("soft", "Soft", "ناعمة"), ("medium", "Medium", "متوسطة"), ("firm", "Firm", "متماسكة")],
        ),
        ("lash_weight", "Weight", "الوزن", "number", "product", "g", "", []),
        (
            "lash_adhesive",
            "Adhesive",
            "اللاصق",
            "option",
            "product",
            "",
            "",
            [
                ("glue", "Lash glue", "غراء رموش"),
                ("magnetic", "Magnetic", "مغناطيسي"),
                ("self_adhesive", "Self-adhesive", "ذاتي اللصق"),
                ("bond_seal", "Bond and seal", "بوند وسيل"),
            ],
        ),
        ("lash_reusable", "Reusable", "قابلة لإعادة الاستخدام", "boolean", "product", "", "more", []),
        ("lash_uses", "Number of uses", "عدد مرات الاستخدام", "number", "product", "", "", []),
        (
            "lash_wear_time",
            "Wear time",
            "مدة الارتداء",
            "option",
            "product",
            "",
            "",
            [
                ("one_day", "One day", "يوم واحد"),
                ("up_to_5_days", "Up to 5 days", "حتى 5 أيام"),
                ("up_to_7_days", "Up to 7 days", "حتى 7 أيام"),
                ("2_to_3_weeks", "2 to 3 weeks", "من أسبوعين إلى 3 أسابيع"),
            ],
        ),
        (
            "lash_water",
            "Water resistance",
            "مقاومة الماء",
            "option",
            "product",
            "",
            "",
            [
                ("standard", "Standard", "عادية"),
                ("water_resistant", "Water-resistant", "مقاومة للماء"),
                ("waterproof", "Waterproof", "ضد الماء"),
            ],
        ),
        (
            "lash_difficulty",
            "How easy to apply",
            "سهولة التركيب",
            "option",
            "product",
            "",
            "more",
            [
                ("beginner", "Beginner", "للمبتدئات"),
                ("intermediate", "Intermediate", "متوسطة"),
                ("professional", "Professional", "للمحترفات"),
            ],
        ),
        # Claims: leave blank until there's proof, and the shop says nothing.
        ("lash_latex_free", "Latex-free", "خالية من اللاتكس", "option", "product", "", "", YES_NO),
        ("lash_vegan", "Vegan", "نباتية", "option", "product", "", "", YES_NO),
        (
            "lash_included",
            "In the box",
            "داخل العلبة",
            "option",
            "product",
            "",
            "multiple",
            [
                ("glue", "Glue", "غراء"),
                ("applicator", "Applicator", "أداة تركيب"),
                ("remover", "Remover", "مزيل"),
                ("bond_seal", "Bond and seal", "بوند وسيل"),
            ],
        ),
        (
            "lash_curl",
            "Curl",
            "الانحناء",
            "option",
            "sku",
            "",
            "required axis main",
            [
                ("j", "J", "J", "Very natural", "طبيعي جداً"),
                ("b", "B", "B", "Slight lift", "رفع خفيف"),
                ("c", "C", "C", "Natural and noticeable", "طبيعي وملحوظ"),
                ("cc", "CC", "CC", "Enhanced lift", "رفع واضح"),
                ("d", "D", "D", "Dramatic curl", "انحناء درامي"),
                ("dd", "DD", "DD", "Extra dramatic", "درامي جداً"),
                ("l", "L", "L", "Angular lift", "رفع بزاوية"),
                ("l_plus", "L+", "L+", "Enhanced angular lift", "رفع بزاوية أوضح"),
                ("m", "M", "M", "Strong lift", "رفع قوي"),
                ("u", "U", "U", "Extreme curve", "أقصى انحناء"),
            ],
        ),
        ("lash_length", "Length", "الطول", "number", "sku", "mm", "required axis", []),
        # Filled in from the length when items are added (catalog.editing): the code is the range, in whole mm.
        (
            "lash_length_band",
            "Length",
            "الطول",
            "option",
            "sku",
            "",
            "main",
            [
                ("5_7", "Extra short (5–7 mm)", "قصيرة جداً (5–7 مم)"),
                ("8_9", "Short (8–9 mm)", "قصيرة (8–9 مم)"),
                ("10_12", "Medium (10–12 mm)", "متوسطة (10–12 مم)"),
                ("13_15", "Long (13–15 mm)", "طويلة (13–15 مم)"),
                ("16_18", "Extra long (16–18 mm)", "طويلة جداً (16–18 مم)"),
                ("19_25", "Extreme (19–25 mm)", "فائقة الطول (19–25 مم)"),
            ],
        ),
        ("lash_pack", "Pack size", "حجم العبوة", "number", "sku", "", "required axis", []),
    ],
}
COUNTRY = (
    "country_of_origin",
    "Made in",
    "بلد الصنع",
    "option",
    "product",
    "",
    "",
    [
        ("kr", "South Korea", "كوريا الجنوبية"),
        ("cn", "China", "الصين"),
        ("jp", "Japan", "اليابان"),
        ("tw", "Taiwan", "تايوان"),
        ("it", "Italy", "إيطاليا"),
        ("fr", "France", "فرنسا"),
        ("de", "Germany", "ألمانيا"),
        ("us", "United States", "الولايات المتحدة"),
    ],
)


def forwards(apps, schema_editor):
    Category = apps.get_model("catalog", "Category")
    Attribute = apps.get_model("catalog", "Attribute")
    AttributeOption = apps.get_model("catalog", "AttributeOption")
    CategoryAttribute = apps.get_model("catalog", "CategoryAttribute")
    Sku = apps.get_model("catalog", "Sku")
    SkuAttributeValue = apps.get_model("catalog", "SkuAttributeValue")

    for slug, fields in CATEGORIES.items():
        category, created = Category.objects.get_or_create(category_slug=slug, defaults=fields)
        if not created:  # Lenses, as the shop has run until now: keep staff's words, add what's new
            if category.category_name == "Coloured Lenses":
                category.category_name, category.category_name_ar = "Lenses", "العدسات"
            for field in ("product_kind", "expiry_rule", "can_reorder"):
                setattr(category, field, fields[field])
            for field in ("return_condition", "return_condition_ar", "safety_note", "safety_note_ar"):
                setattr(category, field, fields.get(field, ""))
            category.save()
        for n, row in enumerate([*ATTRIBUTES[slug], COUNTRY]):
            code, name, name_ar, data_type, scope, unit, rules, options = row
            place = next((p for p in ("lead", "main", "more") if p in rules.split()), "")
            attribute, _made = Attribute.objects.get_or_create(
                attribute_code=code,
                defaults={
                    "attribute_name": name,
                    "attribute_name_ar": name_ar,
                    "data_type": data_type,
                    "attribute_scope": scope,
                    "unit_code": unit,
                    "is_filterable": bool(place) or "filterable" in rules,
                    "is_multiple": "multiple" in rules,
                    "sort_order": 900 if code == "country_of_origin" else n * 10,
                },
            )
            rule, _made = CategoryAttribute.objects.get_or_create(
                category=category,
                attribute=attribute,
                defaults={"is_required": "required" in rules, "is_variant_axis": "axis" in rules},
            )
            rule.filter_place, rule.is_highlight = place, "highlight" in rules
            rule.save()
            for order, (option_code, label, label_ar, *more) in enumerate(options):
                AttributeOption.objects.get_or_create(
                    attribute=attribute,
                    option_code=option_code,
                    defaults={
                        "option_label": label,
                        "option_label_ar": label_ar,
                        "description": more[0] if more else "",
                        "description_ar": more[1] if more else "",
                        "sort_order": order,
                    },
                )
    # "Monthly" was second of two; now 2-weekly sits before it.
    AttributeOption.objects.filter(attribute__attribute_code="replacement_schedule", option_code="monthly").update(
        sort_order=2
    )

    # Lenses was a subcategory of "Contact Lenses", a level shoppers never saw: it becomes a top category itself.
    lenses = Category.objects.get(category_slug="coloured-lenses")
    parent = lenses.parent_category
    if parent is not None:
        parent.products.update(category=lenses)
        lenses.parent_category = None
        lenses.save()
        if not parent.children.exists():
            parent.delete()

    powers = SkuAttributeValue.objects.filter(attribute__attribute_code="lens_power")
    for power in powers.values_list("value_number", flat=True).distinct():
        sign = "−" if power < 0 else "+" if power > 0 else ""
        Sku.objects.filter(pk__in=powers.filter(value_number=power).values("sku")).update(
            item_label=f"{sign}{abs(power):.2f}"
        )


class Migration(migrations.Migration):
    dependencies = [("catalog", "0006_categories_for_every_kind")]

    operations = [migrations.RunPython(forwards, migrations.RunPython.noop)]
