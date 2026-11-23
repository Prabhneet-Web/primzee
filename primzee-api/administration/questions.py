"""PRIMZEE Admin: product questions (reviews.moderate). A question shows on its product page once answered."""

from django.conf import settings
from django.db import transaction
from django.shortcuts import get_object_or_404
from django.utils import timezone
from django.utils.translation import gettext as _
from drf_spectacular.utils import OpenApiParameter, extend_schema
from rest_framework import serializers
from rest_framework.response import Response

from administration.staff import StaffView, audit
from content.services import published
from core.errors import ApiError
from core.pagination import PagePagination
from engagement.models import ProductQuestion
from engagement.services import message


class QuestionRowSerializer(serializers.Serializer):
    id = serializers.IntegerField()
    product_name = serializers.CharField(source="product.product_name")
    product_slug = serializers.CharField(source="product.product_slug")
    question_text = serializers.CharField()
    answer_text = serializers.CharField()
    language_code = serializers.CharField()
    question_status = serializers.CharField()
    customer = serializers.SerializerMethodField()
    created_at = serializers.DateTimeField()
    answered_at = serializers.DateTimeField(allow_null=True)

    def get_customer(self, question) -> str:
        user = question.user
        return " ".join(filter(None, [user.first_name, user.last_name])) or user.phone_number or user.email or ""


class QuestionPage(serializers.Serializer):
    count = serializers.IntegerField()
    next = serializers.CharField(allow_null=True)
    previous = serializers.CharField(allow_null=True)
    results = QuestionRowSerializer(many=True)


class QuestionsView(StaffView):
    permissions = {"GET": "reviews.moderate"}

    @extend_schema(
        tags=["admin"],
        operation_id="admin_questions_list",
        parameters=[
            OpenApiParameter("status", str, enum=["pending", "published", "rejected"]),
            OpenApiParameter("page", int),
        ],
        responses=QuestionPage,
    )
    def get(self, request):
        rows = ProductQuestion.objects.select_related("product", "user").order_by("-created_at", "-pk")
        rows = rows.filter(question_status=request.query_params.get("status", "pending"))
        pager = PagePagination()
        return pager.get_paginated_response(
            QuestionRowSerializer(pager.paginate_queryset(rows, request, view=self), many=True).data
        )


class AnswerInput(serializers.Serializer):
    question_status = serializers.ChoiceField(["published", "rejected"])
    answer_text = serializers.CharField(max_length=2000, required=False, allow_blank=True, default="")


class QuestionView(StaffView):
    """Answer and publish (shows on the product page; the asker is emailed the answer once), or reject."""

    permissions = {"PUT": "reviews.moderate"}

    @extend_schema(request=AnswerInput, responses=QuestionRowSerializer, tags=["admin"])
    def put(self, request, question_id: int):
        question = get_object_or_404(ProductQuestion.objects.select_related("product", "user"), pk=question_id)
        data = AnswerInput(data=request.data)
        data.is_valid(raise_exception=True)
        status, answer = data.validated_data["question_status"], data.validated_data["answer_text"].strip()
        if status == "published" and not answer:
            raise ApiError(
                "answer_required", _("Write an answer before publishing."), fields={"answer_text": ["required"]}
            )
        first_answer = status == "published" and not question.answered_at
        question.question_status = status
        if answer:
            question.answer_text, question.answered_by = answer, request.user
            question.answered_at = question.answered_at or timezone.now()
        question.save()
        audit(request, f"question.{status}", question, {"product": question.product.product_slug})
        published("catalog")
        if first_answer:
            url = f"{settings.SITE_URL}/{question.language_code}/p/{question.product.product_slug}"
            payload = {
                "product_name": (question.language_code == "ar" and question.product.product_name_ar)
                or question.product.product_name,
                "question": question.question_text,
                "answer": answer,
                "url": url,
            }
            transaction.on_commit(
                lambda: message(question.user, question.user.email or "", "question.answered", payload)
            )
        return Response(QuestionRowSerializer(question).data)
