"""/store: the lenses a frame can be made up with, and the shopper's answer when the optician has a question."""

from django.db import transaction
from django.utils.translation import gettext as _
from drf_spectacular.utils import OpenApiParameter, extend_schema, inline_serializer
from rest_framework import serializers
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from catalog.models import Product
from core.errors import ApiError
from core.i18n import localized
from optical import services
from optical.models import LabJob, LensUse, Vision


class LensExtraSerializer(serializers.Serializer):
    id = serializers.IntegerField()
    extra_name = serializers.SerializerMethodField()
    description = serializers.SerializerMethodField()
    extra_group = serializers.CharField(help_text="coating: any number; tint: one at most")
    price = serializers.DecimalField(source="price_amount", max_digits=12, decimal_places=3)

    def get_extra_name(self, extra) -> str:
        return localized(extra, "extra_name")

    def get_description(self, extra) -> str:
        return localized(extra, "description")


class LensPackageSerializer(serializers.Serializer):
    id = serializers.IntegerField()
    package_name = serializers.SerializerMethodField()
    description = serializers.SerializerMethodField()
    vision_type = serializers.ChoiceField(Vision.choices)
    lens_index = serializers.DecimalField(max_digits=3, decimal_places=2)
    material = serializers.CharField()
    price = serializers.DecimalField(
        source="price_amount", max_digits=12, decimal_places=3, help_text="Per pair, on top of the frame"
    )
    days_to_make = serializers.IntegerField(help_text="Working days before the glasses can leave")
    included = LensExtraSerializer(many=True, source="included.all")
    extras = LensExtraSerializer(many=True, source="extras.all", help_text="Can be added, for their price")
    problem = serializers.SerializerMethodField(help_text="Why they can't be made for this frame and prescription")
    suggested = serializers.SerializerMethodField(help_text="The ones to point at for this prescription")

    def get_package_name(self, package) -> str:
        return localized(package, "package_name")

    def get_description(self, package) -> str:
        return localized(package, "description")

    def get_problem(self, package) -> str:
        c = self.context
        return services.package_problem(package, c["rx"], c["use"] or vision_use(package), c["frame"])

    def get_suggested(self, package) -> bool:
        return package == self.context["suggested"]


def vision_use(package) -> str:
    """With no use chosen yet, a package is judged for the use it's made for (single vision: distance)."""
    return LensUse.DISTANCE if package.vision_type == Vision.SINGLE else package.vision_type


LensOptions = inline_serializer(
    "LensOptions",
    {
        "prescription_ready": serializers.BooleanField(help_text="The frame can be made up with prescription lenses"),
        "progressive_ready": serializers.BooleanField(help_text="Deep enough for bifocal and progressive lenses"),
        "max_power": serializers.DecimalField(max_digits=4, decimal_places=2, allow_null=True),
        "uses": serializers.ListField(
            child=serializers.ChoiceField(LensUse.choices), help_text="What it can be made for, with lenses on offer"
        ),
        "packages": LensPackageSerializer(many=True),
        "prescription_problem": serializers.CharField(help_text="Why the chosen prescription can't be used"),
    },
)


class LensOptionsView(APIView):
    permission_classes = [AllowAny]

    @extend_schema(
        responses=LensOptions,
        tags=["store"],
        parameters=[
            OpenApiParameter("use", str, enum=list(LensUse.values), description="Only the lenses for this use"),
            OpenApiParameter("prescription_id", int, description="Check them against this saved prescription"),
        ],
    )
    def get(self, request, product_slug: str):
        product = (
            Product.objects.filter(
                product_slug=product_slug, product_status="active", deleted_at=None, category__is_active=True
            )
            .select_related("category")
            .first()
        )
        if product is None:
            raise ApiError("not_found", _("This item is no longer available."), 404)
        frame = services.frame_of(product)
        use = request.query_params.get("use", "")
        if use and use not in LensUse.values:
            raise ApiError("validation_failed", _("Choose what the glasses are for."), fields={"use": ["invalid"]})
        rx, rx_problem = None, ""
        rx_id = request.query_params.get("prescription_id", "")
        if rx_id.isdigit() and request.user.is_authenticated:
            rx = request.user.prescriptions.filter(pk=int(rx_id)).first()
            rx_problem = services.prescription_problem(rx)
        offered = [
            p for p in services.offered() if frame.ready and (p.vision_type == Vision.SINGLE or frame.progressive)
        ]
        uses = [u for u in LensUse.values if any(p.vision_type == services.vision_for(u) for p in offered)]
        packages = [p for p in offered if not use or p.vision_type == services.vision_for(use)]
        fitting = [p for p in packages if not services.package_problem(p, rx, use or vision_use(p), frame)]
        context = {"rx": rx, "use": use, "frame": frame, "suggested": services.suggested(fitting, rx, use)}
        return Response(
            {
                "prescription_ready": frame.ready,
                "progressive_ready": frame.ready and frame.progressive,
                "max_power": frame.max_power,
                "uses": uses,
                "packages": LensPackageSerializer(packages, many=True, context=context).data,
                "prescription_problem": rx_problem,
            }
        )


class GlassesAnswerInput(serializers.Serializer):
    prescription_id = serializers.IntegerField(help_text="The corrected prescription, saved in the account")


class AnswerView(APIView):
    """The optician asked about the prescription: the shopper answers with a corrected one, and it's checked again."""

    permission_classes = [IsAuthenticated]

    @extend_schema(request=GlassesAnswerInput, responses={204: None}, tags=["orders"])
    def post(self, request, order_number: str, job_id: int):
        data = GlassesAnswerInput(data=request.data)
        data.is_valid(raise_exception=True)
        mine = LabJob.objects.filter(
            pk=job_id, order_item__order__order_number=order_number, order_item__order__user=request.user
        )
        rx = request.user.prescriptions.filter(pk=data.validated_data["prescription_id"]).first()
        if not mine.exists():
            raise ApiError("not_found", _("That order isn't in your account."), 404)
        with transaction.atomic():
            job = services.locked(job_id)
            if job is not None:  # deleted meanwhile: nothing to answer
                services.answer(job, rx)
        return Response(status=204)
