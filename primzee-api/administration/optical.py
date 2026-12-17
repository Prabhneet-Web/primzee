"""PRIMZEE Admin: prescription glasses. Lenses (the packages shoppers choose, their extras, the labs that make them)
and the optician's queue: check each prescription, send it to the lab, check the pair that comes back.

Prescriptions are health data: only staff who check them (prescriptions.check) open a job, and every look at one is
in the audit log, the uploaded photo or PDF included."""

from decimal import Decimal
from typing import Any, cast

from django.db import transaction
from django.db.models import Count, Prefetch, Q
from django.shortcuts import get_object_or_404
from django.utils.translation import gettext as _
from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import OpenApiParameter, extend_schema, extend_schema_field, inline_serializer
from rest_framework import serializers
from rest_framework.response import Response

from administration.people import _page
from administration.staff import StaffView, audit
from administration.warehouses import per_row
from catalog.models import ProductAttributeValue, SkuAttributeValue
from catalog.serializers import attribute_value
from core.errors import ApiError
from core.parsers import whole_dirhams
from identity.account import RxChecks, prescription_file_response, rx_errors
from identity.models import RX_FIELDS
from optical import services
from optical.models import ExtraGroup, JobStatus, LabJob, Laboratory, LensExtra, LensPackage
from shopping.models import CartItem

SETUP_READ, SETUP_WRITE, CHECK = "catalog.view", "catalog.update", "prescriptions.check"
QUARTER = Decimal("0.25")
TEXT_MAP = {"type": "object", "additionalProperties": {"type": "string"}}

# ---------------------------------------------------------------- lenses


class LaboratorySerializer(serializers.ModelSerializer):
    class Meta:
        model = Laboratory
        fields = ["id", "lab_name", "contact_name", "phone_number", "email", "note", "is_active"]


class LensExtraAdminSerializer(serializers.ModelSerializer):
    class Meta:
        model = LensExtra
        fields = [
            "id",
            "extra_name",
            "extra_name_ar",
            "description",
            "description_ar",
            "extra_group",
            "price_amount",
            "sort_order",
            "is_active",
        ]
        extra_kwargs = {"price_amount": {"min_value": Decimal(0), "validators": [whole_dirhams]}}


def _quarter(value, message: str):
    if value is not None and value % QUARTER != 0:
        raise serializers.ValidationError(message)
    return value


class LensPackageAdminSerializer(serializers.ModelSerializer):
    laboratory = serializers.PrimaryKeyRelatedField(
        queryset=Laboratory.objects.all(), allow_null=True, required=False, help_text="Who usually makes them"
    )
    included = serializers.PrimaryKeyRelatedField(
        queryset=LensExtra.objects.all(), many=True, required=False, help_text="In the price"
    )
    extras = serializers.PrimaryKeyRelatedField(
        queryset=LensExtra.objects.all(), many=True, required=False, help_text="Offered for their own price"
    )
    in_bags = serializers.IntegerField(read_only=True, default=0, help_text="Bag lines with these lenses now")
    ordered = serializers.IntegerField(read_only=True, default=0, help_text="Pairs ordered with them")

    class Meta:
        model = LensPackage
        fields = [
            "id",
            "package_name",
            "package_name_ar",
            "description",
            "description_ar",
            "vision_type",
            "lens_index",
            "material",
            "price_amount",
            "cost_amount",
            "sphere_min",
            "sphere_max",
            "cylinder_max",
            "prism_max",
            "suggest_from",
            "days_to_make",
            "laboratory",
            "included",
            "extras",
            "sort_order",
            "is_active",
            "in_bags",
            "ordered",
        ]
        extra_kwargs = {
            "lens_index": {"min_value": Decimal("1.4"), "max_value": Decimal("1.9")},
            "price_amount": {"min_value": Decimal(0), "validators": [whole_dirhams]},
            "cost_amount": {"min_value": Decimal(0), "validators": [whole_dirhams]},
            "sphere_min": {"min_value": Decimal(-20), "max_value": Decimal(20)},
            "sphere_max": {"min_value": Decimal(-20), "max_value": Decimal(20)},
            "cylinder_max": {"min_value": Decimal(0), "max_value": Decimal(10)},
            "prism_max": {"min_value": Decimal(0), "max_value": Decimal(10)},
            "suggest_from": {"min_value": Decimal(0), "max_value": Decimal(20)},
            "days_to_make": {"min_value": 0, "max_value": 60},
        }

    def validate(self, data):
        def now(field):
            return data.get(field, getattr(self.instance, field, None) if self.instance else None)

        errors: dict[str, Any] = {}
        for field in ("sphere_min", "sphere_max", "cylinder_max", "prism_max", "suggest_from"):
            try:
                _quarter(now(field), _("Use steps of 0.25."))
            except serializers.ValidationError as e:
                errors[field] = e.detail
        low, high = now("sphere_min"), now("sphere_max")
        if low is not None and high is not None and low > high:
            errors["sphere_max"] = [_("The strongest plus must be above the strongest minus.")]
        included = (
            set(data["included"]) if "included" in data else set(self.instance.included.all() if self.instance else [])
        )
        extras = set(data["extras"]) if "extras" in data else set(self.instance.extras.all() if self.instance else [])
        if included & extras:
            errors["extras"] = [_("An extra is either included or offered for a price, not both.")]
        if sum(e.extra_group == ExtraGroup.TINT for e in included) > 1:
            errors["included"] = [_("Include one tint at most: lenses can't be made with two.")]
        if errors:
            raise serializers.ValidationError(errors)
        return data


def _packages():
    return LensPackage.objects.prefetch_related("included", "extras").annotate(
        in_bags=per_row(CartItem.objects.all(), "lens_package", Count("pk")),
        ordered=per_row(LabJob.objects.all(), "package", Count("pk")),
    )


LensSetup = inline_serializer(
    "LensSetup",
    {
        "packages": LensPackageAdminSerializer(many=True),
        "extras": LensExtraAdminSerializer(many=True),
        "laboratories": LaboratorySerializer(many=True),
    },
)


class LensSetupView(StaffView):
    """Everything the shop offers for prescription glasses, on one screen."""

    permissions = {"GET": (SETUP_READ, CHECK)}

    @extend_schema(tags=["admin"], responses=LensSetup)
    def get(self, request):
        return Response(
            {
                "packages": LensPackageAdminSerializer(_packages().order_by("sort_order", "pk"), many=True).data,
                "extras": LensExtraAdminSerializer(LensExtra.objects.order_by("sort_order", "pk"), many=True).data,
                "laboratories": LaboratorySerializer(
                    Laboratory.objects.order_by("-is_active", "lab_name"), many=True
                ).data,
            }
        )


def _create(request, serializer_class, action: str):
    data = serializer_class(data=request.data)
    data.is_valid(raise_exception=True)
    row = data.save()
    audit(request, action, row, {"name": str(row)})
    return Response(serializer_class(row).data, status=201)


def _update(request, row, serializer_class, action: str):
    data = serializer_class(row, data=request.data, partial=True)
    data.is_valid(raise_exception=True)
    data.save()
    audit(request, action, row, {"fields": sorted(request.data)})
    return Response(serializer_class(row).data)


class PackagesView(StaffView):
    permissions = {"POST": SETUP_WRITE}

    @extend_schema(tags=["admin"], request=LensPackageAdminSerializer, responses={201: LensPackageAdminSerializer})
    def post(self, request):
        return _create(request, LensPackageAdminSerializer, "lenses.package_add")


class PackageView(StaffView):
    permissions = {"PATCH": SETUP_WRITE, "DELETE": SETUP_WRITE}

    @extend_schema(tags=["admin"], request=LensPackageAdminSerializer, responses=LensPackageAdminSerializer)
    def patch(self, request, package_id: int):
        return _update(
            request, get_object_or_404(_packages(), pk=package_id), LensPackageAdminSerializer, "lenses.package_edit"
        )

    @extend_schema(tags=["admin"], responses={204: None})
    def delete(self, request, package_id: int):
        package = get_object_or_404(_packages(), pk=package_id)
        if package.ordered or package.in_bags:
            raise ApiError(
                "in_use",
                _("Shoppers have these lenses in an order or a bag. Switch them off instead: nothing is lost."),
                409,
            )
        audit(request, "lenses.package_delete", package, {"name": str(package)})
        package.delete()
        return Response(status=204)


class ExtrasView(StaffView):
    permissions = {"POST": SETUP_WRITE}

    @extend_schema(tags=["admin"], request=LensExtraAdminSerializer, responses={201: LensExtraAdminSerializer})
    def post(self, request):
        return _create(request, LensExtraAdminSerializer, "lenses.extra_add")


class ExtraView(StaffView):
    permissions = {"PATCH": SETUP_WRITE, "DELETE": SETUP_WRITE}

    @extend_schema(tags=["admin"], request=LensExtraAdminSerializer, responses=LensExtraAdminSerializer)
    def patch(self, request, extra_id: int):
        return _update(
            request, get_object_or_404(LensExtra, pk=extra_id), LensExtraAdminSerializer, "lenses.extra_edit"
        )

    @extend_schema(tags=["admin"], responses={204: None})
    def delete(self, request, extra_id: int):
        extra = get_object_or_404(LensExtra, pk=extra_id)
        if CartItem.objects.filter(
            lens_extras=extra
        ).exists():  # orders keep their own copy of the extras' names and prices
            raise ApiError(
                "in_use", _("Shoppers have this extra in their bag. Switch it off instead: nothing is lost."), 409
            )
        audit(request, "lenses.extra_delete", extra, {"name": str(extra)})
        extra.delete()
        return Response(status=204)


class LabsView(StaffView):
    permissions = {"POST": SETUP_WRITE}

    @extend_schema(tags=["admin"], request=LaboratorySerializer, responses={201: LaboratorySerializer})
    def post(self, request):
        return _create(request, LaboratorySerializer, "lenses.lab_add")


class LabView(StaffView):
    permissions = {"PATCH": SETUP_WRITE}

    @extend_schema(tags=["admin"], request=LaboratorySerializer, responses=LaboratorySerializer)
    def patch(self, request, lab_id: int):
        return _update(request, get_object_or_404(Laboratory, pk=lab_id), LaboratorySerializer, "lenses.lab_edit")


# ---------------------------------------------------------------- the optician's queue


class LabJobRowSerializer(serializers.Serializer):
    id = serializers.IntegerField(read_only=True)
    order_number = serializers.CharField(source="order_item.order.order_number", read_only=True)
    order_status = serializers.CharField(source="order_item.order.order_status", read_only=True)
    placed_at = serializers.DateTimeField(source="order_item.order.placed_at", read_only=True)
    promised_by = serializers.DateField(source="order_item.order.promised_by", allow_null=True, read_only=True)
    job_status = serializers.ChoiceField(JobStatus.choices, read_only=True)
    lens_use = serializers.CharField(read_only=True)
    vision_type = serializers.CharField(source="package.vision_type", read_only=True)
    package_name = serializers.CharField(read_only=True)
    lens_index = serializers.DecimalField(max_digits=3, decimal_places=2, read_only=True)
    product_name = serializers.CharField(source="order_item.product_name", read_only=True)
    variant_name = serializers.CharField(source="order_item.variant_name", read_only=True)
    item_label = serializers.CharField(source="order_item.sku.item_label", read_only=True)
    quantity = serializers.IntegerField(source="order_item.quantity", read_only=True)
    wearer_name = serializers.CharField(read_only=True)
    laboratory_name = serializers.CharField(source="laboratory.lab_name", default="", read_only=True)
    lab_reference = serializers.CharField(read_only=True)
    due_on = serializers.DateField(allow_null=True, read_only=True)
    question = serializers.CharField(read_only=True)
    remakes = serializers.IntegerField(read_only=True)
    updated_at = serializers.DateTimeField(read_only=True)


class LabJobPage(serializers.Serializer):
    count = serializers.IntegerField()
    next = serializers.CharField(allow_null=True)
    previous = serializers.CharField(allow_null=True)
    results = LabJobRowSerializer(many=True)
    counts = serializers.DictField(child=serializers.IntegerField(), help_text="Jobs per status")


def _jobs():
    return LabJob.objects.select_related(
        "order_item__order", "order_item__sku__variant__product__category", "package", "laboratory", "prescription"
    ).exclude(order_item__order__order_status__in=["pending_payment", "payment_failed"])  # not paid for yet


class LabJobsView(StaffView):
    permissions = {"GET": CHECK}

    @extend_schema(
        tags=["admin"],
        operation_id="admin_lab_jobs_list",
        responses=LabJobPage,
        parameters=[
            OpenApiParameter("status", str, enum=list(JobStatus.values), description="Default: check"),
            OpenApiParameter("q", str, description="Order number or wearer"),
        ],
    )
    def get(self, request):
        rows = _jobs()
        counts = dict(rows.values_list("job_status").annotate(n=Count("pk")).values_list("job_status", "n"))
        status = request.query_params.get("status") or JobStatus.CHECK
        if status not in JobStatus.values:
            raise ApiError("validation_failed", _("Unknown status."), fields={"status": ["invalid"]})
        rows = rows.filter(job_status=status)
        if q := request.query_params.get("q", "").strip():
            rows = rows.filter(Q(order_item__order__order_number__icontains=q) | Q(wearer_name__icontains=q))
        rows = rows.order_by("due_on", "order_item__order__promised_by", "created_at", "pk")
        response = _page(rows, request, self, LabJobRowSerializer)
        response.data["counts"] = {s: counts.get(s, 0) for s in JobStatus.values}
        return response


class MeasurementsSerializer(serializers.Serializer):
    """Taken by the optician (the doc's "optical measurement data"), in mm and degrees."""

    near_pd = serializers.DecimalField(
        max_digits=4, decimal_places=1, min_value=Decimal(40), max_value=Decimal(80), required=False, allow_null=True
    )
    right_height = serializers.DecimalField(
        max_digits=4,
        decimal_places=1,
        min_value=Decimal(8),
        max_value=Decimal(40),
        required=False,
        allow_null=True,
        help_text="Fitting or segment height",
    )
    left_height = serializers.DecimalField(
        max_digits=4, decimal_places=1, min_value=Decimal(8), max_value=Decimal(40), required=False, allow_null=True
    )
    vertex_distance = serializers.DecimalField(
        max_digits=4, decimal_places=1, min_value=Decimal(5), max_value=Decimal(25), required=False, allow_null=True
    )
    pantoscopic_tilt = serializers.DecimalField(
        max_digits=4, decimal_places=1, min_value=Decimal(0), max_value=Decimal(25), required=False, allow_null=True
    )
    wrap_angle = serializers.DecimalField(
        max_digits=4, decimal_places=1, min_value=Decimal(0), max_value=Decimal(35), required=False, allow_null=True
    )


@extend_schema_field(MeasurementsSerializer)
class MeasurementsField(serializers.JSONField):
    def to_internal_value(self, data):
        checked = MeasurementsSerializer(data=data)
        checked.is_valid(raise_exception=True)
        return {k: str(v) for k, v in checked.validated_data.items() if v is not None}


class LabJobSerializer(RxChecks, LabJobRowSerializer, serializers.ModelSerializer):
    """One job: the prescription as the lab will make it, the measurements, and what's still missing."""

    wearer_name = serializers.CharField(max_length=60, allow_blank=True, required=False)
    lab_reference = serializers.CharField(max_length=60, allow_blank=True, required=False)
    due_on = serializers.DateField(allow_null=True, required=False)
    measurements = MeasurementsField(required=False)
    laboratory_id = serializers.PrimaryKeyRelatedField(
        source="laboratory", queryset=Laboratory.objects.all(), allow_null=True, required=False
    )
    material = serializers.CharField(read_only=True)
    extras = serializers.SerializerMethodField()
    lens_price = serializers.DecimalField(source="lens_price_amount", max_digits=12, decimal_places=3, read_only=True)
    sphere_range = serializers.SerializerMethodField(help_text="What the package is made in")
    has_file = serializers.SerializerMethodField()
    prescription_status = serializers.CharField(source="prescription.verification_status", default="", read_only=True)
    customer_name = serializers.SerializerMethodField()
    customer_phone = serializers.CharField(source="order_item.order.customer_phone", read_only=True)
    frame = serializers.SerializerMethodField(help_text="The frame's sizes and what it takes, as the lab needs them")
    problems = serializers.SerializerMethodField(help_text="What stops approval, by field")
    actions = serializers.SerializerMethodField()
    checked_by = serializers.CharField(source="checked_by.email", default="", read_only=True)
    checked_at = serializers.DateTimeField(read_only=True, allow_null=True)
    inspected_by = serializers.CharField(source="inspected_by.email", default="", read_only=True)
    inspected_at = serializers.DateTimeField(read_only=True, allow_null=True)
    remake_reason = serializers.CharField(read_only=True)

    class Meta:
        model = LabJob
        fields = [
            *LabJobRowSerializer._declared_fields,
            *RX_FIELDS,
            "measurements",
            "prescriber_name",
            "issued_on",
            "expires_on",
            "laboratory_id",
            "material",
            "extras",
            "lens_price",
            "sphere_range",
            "has_file",
            "prescription_status",
            "customer_name",
            "customer_phone",
            "frame",
            "problems",
            "actions",
            "checked_by",
            "checked_at",
            "inspected_by",
            "inspected_at",
            "remake_reason",
        ]

    def get_extras(self, job) -> list[str]:
        return [e["name"] for e in job.extras]

    def get_sphere_range(self, job) -> str:
        p = job.package
        return f"{p.sphere_min:+.2f} … {p.sphere_max:+.2f}, CYL ≤ {p.cylinder_max:.2f}, prism ≤ {p.prism_max:.2f}"

    def get_has_file(self, job) -> bool:
        return job.file_id is not None

    def get_customer_name(self, job) -> str:
        user = job.order_item.order.user
        return f"{user.first_name} {user.last_name}".strip() if user else ""

    @extend_schema_field(TEXT_MAP)
    def get_frame(self, job) -> dict[str, str]:
        sku = job.order_item.sku
        rows = [*sku.attribute_values.all(), *sku.variant.product.attribute_values.all()]
        return {
            r.attribute.attribute_code: attribute_value(r)[1]
            for r in rows
            if r.attribute.attribute_code.startswith(("frame_", "rx_"))
        }

    @extend_schema_field(TEXT_MAP)
    def get_problems(self, job) -> dict[str, str]:
        return services.check_problems(job) if job.job_status in (JobStatus.CHECK, JobStatus.QUESTION) else {}

    @extend_schema_field(
        serializers.ListField(child=serializers.ChoiceField(["approve", "ask", "send", "arrived", "inspect"]))
    )
    def get_actions(self, job) -> list[str]:
        if job.order_item.order.order_status != "processing":
            return []
        return {
            JobStatus.CHECK: ["approve", "ask"],
            JobStatus.QUESTION: ["approve", "ask"],
            JobStatus.APPROVED: ["send", "ask"],
            JobStatus.AT_LAB: ["arrived"],
            JobStatus.QUALITY: ["inspect"],
        }.get(job.job_status, [])

    def validate(self, data):
        job = cast(LabJob, self.instance)  # only ever edits a job

        def now(field):
            return data.get(field, getattr(job, field))

        if errors := rx_errors(now):
            raise serializers.ValidationError(errors)
        values = (*RX_FIELDS, "measurements", "prescriber_name", "issued_on", "expires_on", "wearer_name")
        changed = [f for f in values if f in data and data[f] != getattr(job, f)]
        if changed and job.job_status not in (JobStatus.CHECK, JobStatus.QUESTION, JobStatus.APPROVED):
            raise ApiError(
                "already_at_lab", _("These lenses are already being made. Ask the lab before changing anything."), 409
            )
        if changed and job.job_status == JobStatus.APPROVED:
            data["job_status"] = JobStatus.CHECK  # approved as it was: checked again as it is now
        return data


def _job(job_id: int) -> LabJob:
    found = (
        _jobs()
        .select_related("order_item__order__user", "checked_by", "inspected_by")
        .prefetch_related(
            Prefetch(
                "order_item__sku__attribute_values",
                queryset=SkuAttributeValue.objects.select_related("attribute", "option"),
            ),
            Prefetch(
                "order_item__sku__variant__product__attribute_values",
                queryset=ProductAttributeValue.objects.select_related("attribute", "option"),
            ),
        )
        .filter(pk=job_id)
        .first()
    )
    if found is None:
        raise ApiError("not_found", _("That job doesn't exist."), 404)
    return found


class LabJobView(StaffView):
    permissions = {"GET": CHECK, "PATCH": CHECK}

    @extend_schema(tags=["admin"], responses=LabJobSerializer)
    def get(self, request, job_id: int):
        job = _job(job_id)
        audit(request, "prescription.opened", job)  # health data: every look is logged
        return Response(LabJobSerializer(job).data)

    @extend_schema(tags=["admin"], request=LabJobSerializer, responses=LabJobSerializer)
    def patch(self, request, job_id: int):
        with transaction.atomic():
            services.locked(job_id)
            job = _job(job_id)
            data = LabJobSerializer(job, data=request.data, partial=True)
            data.is_valid(raise_exception=True)
            data.save()
            audit(request, "prescription.corrected", job, {"fields": sorted(request.data)})  # names only, not values
        return Response(LabJobSerializer(_job(job_id)).data)


class AskInput(serializers.Serializer):
    question = serializers.CharField(max_length=500, help_text="What the shopper reads, in their words")


class SendInput(serializers.Serializer):
    laboratory_id = serializers.PrimaryKeyRelatedField(queryset=Laboratory.objects.filter(is_active=True))
    lab_reference = serializers.CharField(max_length=60, allow_blank=True, required=False, default="")
    due_on = serializers.DateField(required=False, allow_null=True, default=None, help_text="Back from the lab")


class InspectInput(serializers.Serializer):
    passed = serializers.BooleanField()
    reason = serializers.CharField(max_length=255, allow_blank=True, required=False, default="")

    def validate(self, data):
        if not data["passed"] and not data["reason"].strip():
            raise serializers.ValidationError({"reason": [_("Say what's wrong, so the lab can remake them.")]})
        return data


ACTIONS = {"approve": None, "ask": AskInput, "send": SendInput, "arrived": None, "inspect": InspectInput}


class LabJobActionView(StaffView):
    """The job's next step: approve | ask | send | arrived | inspect."""

    permissions = {"POST": CHECK}

    @extend_schema(
        tags=["admin"],
        request=inline_serializer(
            "LabJobActionInput",
            {
                "question": serializers.CharField(required=False, help_text="ask"),
                "laboratory_id": serializers.IntegerField(required=False, help_text="send"),
                "lab_reference": serializers.CharField(required=False, help_text="send"),
                "due_on": serializers.DateField(required=False, help_text="send"),
                "passed": serializers.BooleanField(required=False, help_text="inspect"),
                "reason": serializers.CharField(required=False, help_text="inspect: what's wrong"),
            },
        ),
        responses=LabJobSerializer,
    )
    def post(self, request, job_id: int, action: str):
        if action not in ACTIONS:
            raise ApiError("not_found", _("Unknown step."), 404)
        v: dict[str, Any] = {}
        if schema := ACTIONS[action]:
            data = schema(data=request.data)
            data.is_valid(raise_exception=True)
            v = data.validated_data
        with transaction.atomic():
            job = services.locked(job_id)
            if job is None:
                raise ApiError("not_found", _("That job doesn't exist."), 404)
            if action == "approve":
                services.approve(job, request.user)
            elif action == "ask":
                services.ask(job, v["question"])
            elif action == "send":
                services.send(job, v["laboratory_id"], v["lab_reference"], v["due_on"])
            elif action == "arrived":
                services.arrived(job)
            else:
                services.inspect(job, v["passed"], v["reason"], request.user)
            audit(request, f"lab_job.{action}", job, {"status": job.job_status})
        return Response(LabJobSerializer(_job(job_id)).data)


class LabJobFileView(StaffView):
    permissions = {"GET": CHECK}

    @extend_schema(tags=["admin"], responses={(200, "application/octet-stream"): OpenApiTypes.BINARY})
    def get(self, request, job_id: int):
        job = get_object_or_404(LabJob.objects.select_related("file"), pk=job_id)
        if job.file is None:
            raise ApiError("not_found", _("No photo or PDF was sent with this prescription."), 404)
        audit(request, "prescription.file_viewed", job)
        return prescription_file_response(job.file)
