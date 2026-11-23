from typing import Any

from django.utils.translation import get_language


def localized(obj: Any, field: str) -> str:
    """`field_ar` when the request is Arabic and a translation exists, else the English `field`."""
    if get_language() == "ar":
        arabic = getattr(obj, f"{field}_ar", "")
        if arabic:
            return arabic
    return getattr(obj, field)
