# Arabic indexed with its common spellings made one (catalog.models.plain_arabic). A generated column can't be
# altered in place: it's dropped and added again with its index (rebuilt from the products, nothing lost).

import django.contrib.postgres.indexes
import django.contrib.postgres.search
from django.db import migrations, models


def plain(column):
    return models.Func(models.F(column), models.Value("أإآةىـ"), models.Value("اااهي"), function="translate")  # noqa: RUF001


class Migration(migrations.Migration):
    dependencies = [
        ("catalog", "0003_media_role_spin"),
    ]

    operations = [
        migrations.RemoveIndex(model_name="product", name="products_search_vector_idx"),
        migrations.RemoveField(model_name="product", name="search_vector"),
        migrations.AddField(
            model_name="product",
            name="search_vector",
            field=models.GeneratedField(
                db_persist=True,
                expression=django.contrib.postgres.search.SearchVector(
                    "product_name",
                    "short_description",
                    plain("product_name_ar"),
                    plain("short_description_ar"),
                    config="simple",
                ),
                output_field=django.contrib.postgres.search.SearchVectorField(),
            ),
        ),
        migrations.AddIndex(
            model_name="product",
            index=django.contrib.postgres.indexes.GinIndex(fields=["search_vector"], name="products_search_vector_idx"),
        ),
    ]
