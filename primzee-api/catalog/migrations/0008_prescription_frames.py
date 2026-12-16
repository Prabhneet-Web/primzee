"""Prescription glasses: what each frame can take, set per frame in Admin (the owner's glasses document, section 6:
"Prescription limitations" and "Progressive compatibility"). optical.services.frame_of reads them."""

from django.db import migrations

# (code, name, Arabic name, type, unit, filter place, sort order)
FRAME = [
    ("rx_ready", "Takes prescription lenses", "تقبل عدسات طبية", "boolean", "", "main", 400),
    ("rx_max_power", "Strongest power it takes", "أقوى درجة تقبلها", "number", "", "", 410),
    ("rx_progressive", "Takes bifocal and progressive lenses", "تقبل العدسات ثنائية البؤرة والمتعددة البؤر", "boolean", "", "", 420),
]


def forwards(apps, schema_editor):
    Category = apps.get_model("catalog", "Category")
    Attribute = apps.get_model("catalog", "Attribute")
    CategoryAttribute = apps.get_model("catalog", "CategoryAttribute")
    glasses = Category.objects.filter(category_slug="glasses").first()
    if glasses is None:
        return
    for code, name, name_ar, data_type, unit, place, order in FRAME:
        attribute, _made = Attribute.objects.get_or_create(
            attribute_code=code,
            defaults={
                "attribute_name": name,
                "attribute_name_ar": name_ar,
                "data_type": data_type,
                "attribute_scope": "product",
                "unit_code": unit,
                "is_filterable": bool(place),
                "sort_order": order,
            },
        )
        CategoryAttribute.objects.get_or_create(
            category=glasses, attribute=attribute, defaults={"filter_place": place, "is_highlight": False}
        )


class Migration(migrations.Migration):
    dependencies = [("catalog", "0007_glasses_and_eyelashes")]

    operations = [migrations.RunPython(forwards, migrations.RunPython.noop)]
