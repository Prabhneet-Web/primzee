"""PRIMZEE Admin: review moderation (reviews.moderate). Only approved reviews show on the product page."""

from django.shortcuts import get_object_or_404
from drf_spectacular.utils import OpenApiParameter, extend_schema
from rest_framework import serializers
from rest_framework.response import Response

from administration.staff import StaffView, audit
from content.services import published
from core.pagination import PagePagination
from engagement.models import ProductReview


class ReviewRowSerializer(serializers.Serializer):
    id = serializers.IntegerField()
    product_name = serializers.CharField(source="product.product_name")
    product_slug = serializers.CharField(source="product.product_slug")
    rating = serializers.IntegerField()
    review_title = serializers.CharField()
    review_body = serializers.CharField()
    review_status = serializers.CharField()
    customer = serializers.SerializerMethodField()
    verified = serializers.SerializerMethodField()
    created_at = serializers.DateTimeField()

    def get_customer(self, review) -> str:
        user = review.user
        return " ".join(filter(None, [user.first_name, user.last_name])) or user.phone_number or user.email or ""

    def get_verified(self, review) -> bool:
        return review.order_item_id is not None


class ReviewPage(serializers.Serializer):
    count = serializers.IntegerField()
    next = serializers.CharField(allow_null=True)
    previous = serializers.CharField(allow_null=True)
    results = ReviewRowSerializer(many=True)


class ReviewsView(StaffView):
    permissions = {"GET": "reviews.moderate"}

    @extend_schema(
        tags=["admin"],
        operation_id="admin_reviews_list",
        parameters=[
            OpenApiParameter("status", str, enum=["pending", "approved", "rejected"]),
            OpenApiParameter("page", int),
        ],
        responses=ReviewPage,
    )
    def get(self, request):
        rows = ProductReview.objects.select_related("product", "user").order_by("-created_at", "-pk")
        rows = rows.filter(review_status=request.query_params.get("status", "pending"))
        pager = PagePagination()
        return pager.get_paginated_response(
            ReviewRowSerializer(pager.paginate_queryset(rows, request, view=self), many=True).data
        )


class ModerateInput(serializers.Serializer):
    review_status = serializers.ChoiceField(["approved", "rejected"])


class ReviewView(StaffView):
    """Approve (shows on the product page and counts in its rating) or reject."""

    permissions = {"PUT": "reviews.moderate"}

    @extend_schema(request=ModerateInput, responses=ReviewRowSerializer, tags=["admin"])
    def put(self, request, review_id: int):
        review = get_object_or_404(ProductReview.objects.select_related("product", "user"), pk=review_id)
        data = ModerateInput(data=request.data)
        data.is_valid(raise_exception=True)
        review.review_status = data.validated_data["review_status"]
        review.save(update_fields=["review_status", "updated_at"])
        audit(request, f"review.{review.review_status}", review, {"product": review.product.product_slug})
        published("catalog")
        return Response(ReviewRowSerializer(review).data)
