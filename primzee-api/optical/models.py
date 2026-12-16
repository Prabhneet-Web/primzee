"""Prescription glasses: the lenses that go into a frame, who makes them, and the job that makes each pair.

A pair is sold as the frame's SKU with a lens package on the bag line, never as an item per power x index x coating:
that would be hundreds of thousands of stock rows. Packages, extras, prices and limits are the shop's (Admin >
Prescription glasses); nothing here is hard-coded.
"""

from decimal import Decimal

from django.conf import settings
from django.db import models
from django.db.models import Q

from core.models import Timestamped, in_choices
from identity.models import RxValues


class Vision(models.TextChoices):
    """How a lens is made."""

    SINGLE = "single"
    BIFOCAL = "bifocal"
    PROGRESSIVE = "progressive"
    OFFICE = "office"


class LensUse(models.TextChoices):
    """What the shopper wants to see with them. The first three are all single vision lenses."""

    DISTANCE = "distance"
    READING = "reading"
    COMPUTER = "computer"
    BIFOCAL = "bifocal"
    PROGRESSIVE = "progressive"
    OFFICE = "office"


SINGLE_USES = (LensUse.DISTANCE, LensUse.READING, LensUse.COMPUTER)


class ExtraGroup(models.TextChoices):
    COATING = "coating"  # as many as they like: anti-reflective, blue light, water-repellent
    TINT = "tint"  # one at most: photochromic, polarised, a colour


class Laboratory(Timestamped):
    """Who makes the lenses and fits them in the frame."""

    lab_name = models.CharField(max_length=120)
    contact_name = models.CharField(max_length=120, blank=True, default="", db_default="")
    phone_number = models.CharField(max_length=20, blank=True, default="", db_default="")
    email = models.EmailField(blank=True, default="", db_default="")
    note = models.CharField(max_length=500, blank=True, default="", db_default="")
    is_active = models.BooleanField(default=True, db_default=True)

    class Meta:
        db_table = "laboratories"
        verbose_name_plural = "laboratories"

    def __str__(self) -> str:
        return self.lab_name


class LensExtra(Timestamped):
    """A treatment: a coating, or a tint. A package includes it, or offers it for its price."""

    extra_name = models.CharField(max_length=80)
    extra_name_ar = models.CharField(max_length=80, blank=True, default="", db_default="")
    description = models.CharField(max_length=200, blank=True, default="", db_default="")
    description_ar = models.CharField(max_length=200, blank=True, default="", db_default="")
    extra_group = models.CharField(
        max_length=10, choices=ExtraGroup.choices, default=ExtraGroup.COATING, db_default="coating"
    )
    price_amount = models.DecimalField(max_digits=12, decimal_places=3, default=0, db_default=0)
    sort_order = models.IntegerField(default=0, db_default=0)
    is_active = models.BooleanField(default=True, db_default=True)

    class Meta:
        db_table = "lens_extras"
        constraints = [
            in_choices("lens_extras_group_check", "extra_group", ExtraGroup),
            models.CheckConstraint(condition=Q(price_amount__gte=0), name="lens_extras_price_non_negative"),
        ]

    def __str__(self) -> str:
        return self.extra_name


class LensPackage(Timestamped):
    """One choice at the "pick your lenses" step, priced per pair, with the powers the lab can make it in."""

    package_name = models.CharField(max_length=80)
    package_name_ar = models.CharField(max_length=80, blank=True, default="", db_default="")
    description = models.CharField(max_length=200, blank=True, default="", db_default="")
    description_ar = models.CharField(max_length=200, blank=True, default="", db_default="")
    vision_type = models.CharField(max_length=12, choices=Vision.choices, default=Vision.SINGLE, db_default="single")
    lens_index = models.DecimalField(max_digits=3, decimal_places=2)  # 1.50 standard ... 1.74 ultra thin
    material = models.CharField(max_length=60, blank=True, default="", db_default="")
    price_amount = models.DecimalField(max_digits=12, decimal_places=3)
    cost_amount = models.DecimalField(max_digits=12, decimal_places=3, null=True, blank=True)  # what the lab charges
    # The lab's limits, with the cylinder written as a minus.
    sphere_min = models.DecimalField(max_digits=4, decimal_places=2, default=Decimal("-6"))
    sphere_max = models.DecimalField(max_digits=4, decimal_places=2, default=Decimal("4"))
    cylinder_max = models.DecimalField(max_digits=4, decimal_places=2, default=Decimal("2"))
    prism_max = models.DecimalField(max_digits=4, decimal_places=2, default=Decimal("0"))  # 0: not made with prism
    # Suggested from this power up (the stronger the power, the thinner the lens to pick). Empty: never suggested.
    suggest_from = models.DecimalField(max_digits=4, decimal_places=2, null=True, blank=True)
    days_to_make = models.PositiveSmallIntegerField(default=5, db_default=5)  # working days, before delivery
    laboratory = models.ForeignKey(
        Laboratory, null=True, blank=True, on_delete=models.SET_NULL, related_name="packages"
    )  # who usually makes it
    included = models.ManyToManyField(LensExtra, blank=True, related_name="+", db_table="lens_package_included")
    extras = models.ManyToManyField(LensExtra, blank=True, related_name="+", db_table="lens_package_extras")
    sort_order = models.IntegerField(default=0, db_default=0)
    is_active = models.BooleanField(default=True, db_default=True)

    class Meta:
        db_table = "lens_packages"
        constraints = [
            in_choices("lens_packages_vision_check", "vision_type", Vision),
            models.CheckConstraint(
                condition=Q(price_amount__gte=0) & (Q(cost_amount__isnull=True) | Q(cost_amount__gte=0)),
                name="lens_packages_money_non_negative",
            ),
            models.CheckConstraint(
                condition=Q(sphere_min__lte=models.F("sphere_max"), cylinder_max__gte=0, prism_max__gte=0),
                name="lens_packages_limits_in_order",
            ),
        ]

    def __str__(self) -> str:
        return f"{self.package_name} {self.lens_index}"


class JobStatus(models.TextChoices):
    CHECK = "check"  # an optician checks the prescription
    QUESTION = "question"  # waiting for the shopper
    APPROVED = "approved"  # to send to the lab
    AT_LAB = "at_lab"
    QUALITY = "quality"  # back from the lab, to inspect
    READY = "ready"  # can be packed
    CANCELLED = "cancelled"


MAKING = (JobStatus.AT_LAB, JobStatus.QUALITY, JobStatus.READY)  # the lenses exist or are being cut
DONE = (JobStatus.READY, JobStatus.CANCELLED)


class LabJob(RxValues, Timestamped):
    """One order line's lenses, from the prescription check to the quality check. Everything the lab needs is copied
    here when the order is placed, so later edits to the package or the saved prescription don't change it. The order
    can't be packed until every job on it is ready (shipping.services.pack)."""

    order_item = models.OneToOneField("orders.OrderItem", on_delete=models.CASCADE, related_name="lab_job")
    job_status = models.CharField(max_length=10, choices=JobStatus.choices, default=JobStatus.CHECK, db_default="check")
    lens_use = models.CharField(max_length=12, choices=LensUse.choices)
    package = models.ForeignKey(LensPackage, on_delete=models.PROTECT, related_name="+")
    package_name = models.CharField(max_length=80)
    package_name_ar = models.CharField(max_length=80, blank=True, default="", db_default="")
    lens_index = models.DecimalField(max_digits=3, decimal_places=2)
    material = models.CharField(max_length=60, blank=True, default="", db_default="")
    extras = models.JSONField(default=list)  # [{"id", "name", "name_ar", "price"}]; price "0.000" when included
    lens_price_amount = models.DecimalField(max_digits=12, decimal_places=3)  # per pair, inside the line's unit price
    prescription = models.ForeignKey(
        "identity.Prescription", null=True, blank=True, on_delete=models.SET_NULL, related_name="+"
    )
    file = models.ForeignKey(
        "identity.PrescriptionFile", null=True, blank=True, on_delete=models.SET_NULL, related_name="+"
    )
    wearer_name = models.CharField(max_length=60, blank=True, default="", db_default="")
    prescriber_name = models.CharField(max_length=120, blank=True, default="", db_default="")
    issued_on = models.DateField(null=True, blank=True)
    expires_on = models.DateField(null=True, blank=True)
    # Taken by the optician, in mm and degrees: near_pd, right_height, left_height (fitting or segment height),
    # vertex_distance, pantoscopic_tilt, wrap_angle. Both heights are needed for bifocal and progressive lenses.
    measurements = models.JSONField(default=dict, blank=True)
    question = models.CharField(max_length=500, blank=True, default="", db_default="")  # asked of the shopper
    laboratory = models.ForeignKey(Laboratory, null=True, blank=True, on_delete=models.PROTECT, related_name="jobs")
    lab_reference = models.CharField(max_length=60, blank=True, default="", db_default="")
    due_on = models.DateField(null=True, blank=True)  # back from the lab
    checked_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name="+"
    )
    checked_at = models.DateTimeField(null=True, blank=True)
    inspected_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name="+"
    )
    inspected_at = models.DateTimeField(null=True, blank=True)
    remakes = models.PositiveSmallIntegerField(default=0, db_default=0)  # sent back by the quality check
    remake_reason = models.CharField(max_length=255, blank=True, default="", db_default="")

    class Meta:
        db_table = "lab_jobs"
        indexes = [models.Index(fields=["job_status", "created_at"], name="lab_jobs_status_idx")]
        constraints = [
            in_choices("lab_jobs_status_check", "job_status", JobStatus),
            in_choices("lab_jobs_use_check", "lens_use", LensUse),
        ]

    def __str__(self) -> str:
        return f"lenses for order item {self.order_item_id} ({self.job_status})"
