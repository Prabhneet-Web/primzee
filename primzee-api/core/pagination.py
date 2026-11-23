from rest_framework.pagination import PageNumberPagination


class PagePagination(PageNumberPagination):
    """page, page_size (max 100) -> count, next, previous, results."""

    page_size_query_param = "page_size"
    max_page_size = 100
