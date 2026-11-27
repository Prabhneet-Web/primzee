"""PRIMZEE Admin: saved views. A list's filters kept under a name, for oneself or shared with the team. Anyone signed
in to the admin may save their own; only the person who saved a view can change or delete it."""

from django.db import IntegrityError, transaction
from django.db.models import Q
from django.shortcuts import get_object_or_404
from django.utils.translation import gettext as _
from drf_spectacular.utils import OpenApiParameter, extend_schema
from rest_framework import serializers
from rest_framework.response import Response

from administration.models import SavedView
from administration.staff import StaffView
from core.errors import ApiError

ANYONE = "dashboard.view"  # every admin role has it


class SavedViewSerializer(serializers.ModelSerializer):
    mine = serializers.SerializerMethodField()
    owner_name = serializers.SerializerMethodField()

    class Meta:
        model = SavedView
        fields = ["id", "screen", "view_name", "query", "shared", "mine", "owner_name"]

    def get_mine(self, v) -> bool:
        return v.owner_id == self.context["request"].user.pk

    def get_owner_name(self, v) -> str:
        return " ".join(filter(None, [v.owner.first_name, v.owner.last_name])) or v.owner.email


class SavedViewInput(serializers.Serializer):
    screen = serializers.RegexField(r"^/[a-z0-9/-]{0,58}$", help_text="The admin path, e.g. /orders")
    view_name = serializers.CharField(max_length=60)
    query = serializers.CharField(max_length=1000, allow_blank=True, help_text="The query string, without ?")
    shared = serializers.BooleanField(default=False)

    def validate_query(self, q: str) -> str:
        # Filters only: never a page number or an open drawer, which would go stale.
        keep = [p for p in q.lstrip("?").split("&") if p and p.split("=")[0] not in ("page", "open")]
        return "&".join(keep)


class SavedViewsView(StaffView):
    permissions = {"GET": ANYONE, "POST": ANYONE}

    @extend_schema(
        tags=["admin"],
        parameters=[OpenApiParameter("screen", str, required=True)],
        responses=SavedViewSerializer(many=True),
    )
    def get(self, request):
        rows = (
            SavedView.objects.filter(screen=request.query_params.get("screen", ""))
            .filter(Q(owner=request.user) | Q(shared=True))
            .select_related("owner")
            .order_by("view_name", "pk")
        )
        return Response(SavedViewSerializer(rows, many=True, context={"request": request}).data)

    @extend_schema(tags=["admin"], request=SavedViewInput, responses={201: SavedViewSerializer})
    def post(self, request):
        data = SavedViewInput(data=request.data)
        data.is_valid(raise_exception=True)
        try:
            with transaction.atomic():  # a savepoint: the name clash leaves the request usable
                view = SavedView.objects.create(owner=request.user, **data.validated_data)
        except IntegrityError:
            raise ApiError(
                "view_name_taken",
                _("You already have a view with this name here. Pick another name, or delete that one first."),
                409,
                fields={"view_name": ["taken"]},
            ) from None
        return Response(SavedViewSerializer(view, context={"request": request}).data, status=201)


class SavedViewView(StaffView):
    permissions = {"DELETE": ANYONE}

    @extend_schema(tags=["admin"], responses={204: None})
    def delete(self, request, view_id: int):
        get_object_or_404(SavedView, pk=view_id, owner=request.user).delete()
        return Response(status=204)
