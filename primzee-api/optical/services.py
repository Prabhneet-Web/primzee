"""Prescription glasses: which lenses fit a frame and a prescription, and the lab job's steps.

One set of rules (package_problem, prescription_problem) answers the shopper's lens picker, the bag, placing the
order and the optician's check, so they can't disagree.
"""

from dataclasses import dataclass
from datetime import timedelta
from decimal import ROUND_HALF_UP, Decimal

from django.conf import settings
from django.db import transaction
from django.utils import timezone
from django.utils.translation import gettext as _

from administration import store_settings
from catalog.editing import power_label
from core.errors import ApiError
from identity.models import RX_FIELDS, Prescription, RxValues
from optical.models import DONE, MAKING, SINGLE_USES, ExtraGroup, JobStatus, LabJob, LensPackage, LensUse, Vision

QUARTER = Decimal("0.25")
ZERO = Decimal(0)
SIDES = ("right", "left")


def vision_for(use: str) -> str:
    return Vision.SINGLE if use in SINGLE_USES else use


# ---------------------------------------------------------------- what fits


@dataclass(frozen=True)
class Frame:
    """What a frame can take, from its details in Admin (the rx_* attributes)."""

    ready: bool = False
    max_power: Decimal | None = None  # either side of zero
    progressive: bool = False


def frame_of(product) -> Frame:
    if product.category.product_kind != "glasses":
        return Frame()
    found = product.attribute_values.filter(attribute__attribute_code__startswith="rx_").select_related("attribute")
    rows = {r.attribute.attribute_code: r for r in found}
    yes = lambda code: bool(code in rows and rows[code].value_boolean)  # noqa: E731
    limit = rows.get("rx_max_power")
    return Frame(yes("rx_ready"), limit.value_number if limit else None, yes("rx_progressive"))


@dataclass(frozen=True)
class Eye:
    """One lens as the lab reads it: the cylinder as a minus, the reading power already added."""

    sphere: Decimal
    cylinder: Decimal
    add: Decimal
    prism: Decimal

    @property
    def strongest(self) -> Decimal:
        return max(abs(self.sphere), abs(self.sphere + self.cylinder))


def eyes(rx: RxValues, use: str) -> list[Eye]:
    """Both lenses' powers for this use; [] until the powers are typed (an uploaded prescription)."""
    found = []
    for side in SIDES:
        sphere = getattr(rx, f"{side}_sphere")
        if sphere is None:
            continue
        cylinder, add, prism = (getattr(rx, f"{side}_{f}") or ZERO for f in ("cylinder", "add", "prism"))
        if use == LensUse.READING:
            sphere += add
        elif use == LensUse.COMPUTER:  # arm's length: half the reading power
            sphere += (add / 2 / QUARTER).quantize(Decimal(1), ROUND_HALF_UP) * QUARTER
        if cylinder > 0:  # written the other way round (plus cylinder): the same lens, as a minus
            sphere, cylinder = sphere + cylinder, -cylinder
        found.append(Eye(sphere, cylinder, add, prism))
    return found


def package_problem(package: LensPackage, rx: RxValues | None, use: str, frame: Frame) -> str:
    """Why these lenses can't be made, in the shopper's words; "" when they can (or when we can't tell yet)."""
    if not package.is_active:
        return _("These lenses are no longer offered. Choose others.")
    if not frame.ready:
        return _("This frame can't take prescription lenses.")
    if package.vision_type != vision_for(use):
        return _("These lenses are made for another use. Choose others.")
    if package.vision_type != Vision.SINGLE and not frame.progressive:
        return _("This frame is too shallow for these lenses. Choose a deeper frame.")
    for eye in eyes(rx, use) if rx else []:
        if not package.sphere_min <= eye.sphere <= package.sphere_max:
            return _("Made from %(low)s to %(high)s. Yours is outside that.") % {
                "low": power_label(package.sphere_min),
                "high": power_label(package.sphere_max),
            }
        if abs(eye.cylinder) > package.cylinder_max:
            return _("Made with a CYL up to %(most)s. Yours is stronger.") % {"most": f"{package.cylinder_max:.2f}"}
        if eye.prism > package.prism_max:
            return _("Can't be made with the prism on your prescription.")
        if frame.max_power is not None and eye.strongest > frame.max_power:
            return _("This frame takes powers up to %(most)s. Yours is stronger: choose a smaller frame.") % {
                "most": f"±{frame.max_power:.2f}"
            }
        if package.vision_type != Vision.SINGLE and not eye.add:
            return _("These lenses need the ADD on your prescription.")
    return ""


def prescription_problem(rx: Prescription | None) -> str:
    """Why a saved prescription can't be used for glasses today; "" when it can."""
    if rx is None:
        return _("Choose a prescription for these lenses.")
    if rx.consented_at is None:
        return _("Tick the box so we may use your prescription to make your glasses.")
    if rx.verification_status == Prescription.Status.REJECTED:
        return _("We couldn't use this prescription. Update it, or choose another.")
    if (rx.right_sphere is None or rx.left_sphere is None) and not rx.file_id:
        return _("Add the power for both eyes, or upload your prescription. No correction in one eye is 0.00.")
    today = timezone.localdate()
    if rx.expires_on and rx.expires_on < today:
        return _("This prescription has expired. Have your eyes tested, then add the new one.")
    months = int(store_settings.get("prescription_valid_months"))
    if months and not rx.expires_on and rx.issued_on and rx.issued_on < today - timedelta(days=round(months * 30.44)):
        return _("This prescription is over %(n)s months old. Have your eyes tested, then add the new one.") % {
            "n": months
        }
    return ""


def suggested(packages: list[LensPackage], rx: RxValues | None, use: str) -> LensPackage | None:
    """The one to point at among those that fit: the highest "suggest from" the stronger eye reaches."""
    strength = max((eye.strongest for eye in eyes(rx, use)), default=None) if rx else None
    if strength is None:
        return None
    reached = [p for p in packages if p.suggest_from is not None and p.suggest_from <= strength]
    return max(reached, key=lambda p: (p.suggest_from, -p.price_amount), default=None)


def offered() -> list[LensPackage]:
    return list(
        LensPackage.objects.filter(is_active=True)
        .prefetch_related("included", "extras")
        .order_by("sort_order", "price_amount", "pk")
    )


def lenses_from(product) -> Decimal | None:
    """The cheapest lenses this frame can be made with; None: it's sold as a frame only."""
    frame = frame_of(product)
    if not frame.ready:
        return None
    packages = LensPackage.objects.filter(is_active=True)
    if not frame.progressive:
        packages = packages.filter(vision_type=Vision.SINGLE)
    return packages.order_by("price_amount").values_list("price_amount", flat=True).first()


# ---------------------------------------------------------------- the bag


def line_problem(item) -> str:
    """Why a bag line's lenses can't be ordered as they are now."""
    if item.lens_package is None:
        return ""
    if problem := prescription_problem(item.prescription):
        return problem
    allowed = {e.pk for e in (*item.lens_package.included.all(), *item.lens_package.extras.all())}
    if any(not e.is_active or e.pk not in allowed for e in item.lens_extras.all()):
        return _("An extra on these lenses is no longer offered. Choose your lenses again.")
    return package_problem(item.lens_package, item.prescription, item.lens_use, frame_of(item.sku.variant.product))


def set_lenses(item, user, *, use: str, package_id: int, extra_ids: list[int], prescription_id: int) -> None:
    """Puts a package, its extras and one of the shopper's own prescriptions on a bag line, checked together."""
    package = LensPackage.objects.filter(pk=package_id).prefetch_related("included", "extras").first()
    if package is None:
        raise ApiError("lenses_unavailable", _("These lenses are no longer offered. Choose others."), 409)
    item.lens_package, item.lens_use = package, use
    item.prescription = user.prescriptions.filter(pk=prescription_id).first()
    included = {e.pk: e for e in package.included.all()}
    chosen = [e for e in package.extras.all() if e.pk in set(extra_ids) and e.is_active and e.pk not in included]
    if len({*extra_ids} - {*included}) != len(chosen):
        raise ApiError(
            "lenses_unavailable", _("An extra on these lenses is no longer offered. Choose your lenses again."), 409
        )
    if sum(e.extra_group == ExtraGroup.TINT for e in (*included.values(), *chosen)) > 1:
        raise ApiError("one_tint", _("Choose one tint: the lenses can't be made with two."))
    if problem := (
        prescription_problem(item.prescription)
        or package_problem(package, item.prescription, use, frame_of(item.sku.variant.product))
    ):
        raise ApiError("lenses_unavailable", problem, 409, fields={"lenses": ["invalid"]})
    item.save()
    item.lens_extras.set(chosen)


# ---------------------------------------------------------------- the lab job


def copy_rx(source: RxValues, target: RxValues) -> None:
    for field in RX_FIELDS:
        setattr(target, field, getattr(source, field))


def _take_prescription(job: LabJob, rx: Prescription) -> None:
    copy_rx(rx, job)
    job.prescription, job.file = rx, rx.file
    job.wearer_name, job.prescriber_name = rx.profile_name, rx.prescriber_name
    job.issued_on, job.expires_on = rx.issued_on, rx.expires_on


def _take_package(job: LabJob, package: LensPackage) -> None:
    job.package, job.package_name, job.package_name_ar = package, package.package_name, package.package_name_ar
    job.lens_index, job.material = package.lens_index, package.material


def open_job(order_item, line) -> LabJob:
    """The lab job for a bag line as its order is placed (line_problem already checked it)."""
    package, included = line.lens_package, {e.pk for e in line.lens_package.included.all()}
    extras = [*package.included.all(), *(e for e in line.lens_extras.all() if e.pk not in included)]
    job = LabJob(
        order_item=order_item,
        lens_use=line.lens_use,
        lens_price_amount=line.lens_price,
        extras=[
            {
                "id": e.pk,
                "name": e.extra_name,
                "name_ar": e.extra_name_ar,
                "price": f"{ZERO if e.pk in included else e.price_amount:.3f}",
            }
            for e in extras
        ],
        laboratory=package.laboratory,
    )
    _take_package(job, package)
    _take_prescription(job, line.prescription)
    job.save()
    return job


def waiting(order) -> bool:
    """Glasses on this order are still being checked or made: it can't be packed."""
    return LabJob.objects.filter(order_item__order=order).exclude(job_status__in=DONE).exists()


def started(order) -> bool:
    """Lenses are being cut or are already cut: the shopper can't cancel by themselves any more."""
    return LabJob.objects.filter(order_item__order=order, job_status__in=MAKING).exists()


def close_jobs(order) -> None:
    """The order ended unsold."""
    LabJob.objects.filter(order_item__order=order).update(job_status=JobStatus.CANCELLED, updated_at=timezone.now())


def _move(job: LabJob, allowed: tuple[str, ...], to: str) -> None:
    if job.order_item.order.order_status != "processing":
        raise ApiError("order_not_open", _("This order isn't being prepared, so its lenses can't move on."), 409)
    if job.job_status not in allowed:
        raise ApiError(
            "already_done", _("This was already done, maybe by someone else. Refresh to see the order now."), 409
        )
    job.job_status = to


def locked(job_id: int) -> LabJob | None:
    return (
        LabJob.objects.select_for_update(of=("self",))
        .select_related("order_item__order", "order_item__sku__variant__product__category", "package", "prescription")
        .filter(pk=job_id)
        .first()
    )


def check_problems(job: LabJob) -> dict[str, str]:
    """What's missing or wrong before the lab can have it, by field, in staff words."""
    out: dict[str, str] = {}
    for side in SIDES:
        if getattr(job, f"{side}_sphere") is None:
            out[f"{side}_sphere"] = _("Add the SPH. No correction is 0.00.")
    if job.pd is None and (job.right_pd is None or job.left_pd is None):
        out["pd"] = _("Add the PD: one number, or one for each eye.")
    if vision_for(job.lens_use) in (Vision.BIFOCAL, Vision.PROGRESSIVE):
        for side in SIDES:
            if not job.measurements.get(f"{side}_height"):
                out[f"{side}_height"] = _("Bifocal and progressive lenses need the height for each eye.")
    if problem := package_problem(job.package, job, job.lens_use, frame_of(job.order_item.sku.variant.product)):
        out["package_id"] = problem
    return out


def approve(job: LabJob, by) -> None:
    """The prescription is checked and complete. The saved one is marked verified when nothing had to be corrected."""
    _move(job, (JobStatus.CHECK, JobStatus.QUESTION), JobStatus.APPROVED)
    if problems := check_problems(job):
        raise ApiError("check_incomplete", " ".join(dict.fromkeys(problems.values())), 409, fields=problems)
    job.checked_by, job.checked_at, job.question = by, timezone.now(), ""
    job.save()
    rx = job.prescription
    if rx and rx.right_sphere is None and rx.left_sphere is None:  # only a photo until now: they needn't type it
        copy_rx(job, rx)
    if rx and all(getattr(rx, f) == getattr(job, f) for f in RX_FIELDS if not f.endswith("pd")):
        rx.verification_status = Prescription.Status.VERIFIED
        rx.save()


def ask(job: LabJob, question: str) -> None:
    """Something is wrong or missing: the shopper is told, and answers with a corrected prescription."""
    from engagement.services import message

    _move(job, (JobStatus.CHECK, JobStatus.QUESTION, JobStatus.APPROVED), JobStatus.QUESTION)
    job.question = question.strip()
    job.save()
    if job.prescription:
        job.prescription.verification_status = Prescription.Status.REJECTED
        job.prescription.save(update_fields=["verification_status"])
    order = job.order_item.order
    lang = order.user.preferred_language if order.user and order.user.preferred_language in ("en", "ar") else "en"
    payload = {
        "order_number": order.order_number,
        "question": job.question,
        "url": f"{settings.SITE_URL}/{lang}/order/{order.order_number}",
    }
    transaction.on_commit(
        lambda: message(order.user, order.customer_email, "glasses.question", payload, phone=order.customer_phone or "")
    )


def answer(job: LabJob, rx: Prescription) -> None:
    """The shopper sent a corrected prescription: back to the optician."""
    _move(job, (JobStatus.QUESTION,), JobStatus.CHECK)
    frame = frame_of(job.order_item.sku.variant.product)
    if problem := prescription_problem(rx) or package_problem(job.package, rx, job.lens_use, frame):
        raise ApiError("lenses_unavailable", problem, 409, fields={"prescription_id": ["invalid"]})
    _take_prescription(job, rx)
    job.question = ""
    job.save()


def send(job: LabJob, laboratory, reference: str, due_on) -> None:
    _move(job, (JobStatus.APPROVED,), JobStatus.AT_LAB)
    job.laboratory, job.lab_reference, job.due_on = laboratory, reference.strip(), due_on
    job.save()


def arrived(job: LabJob) -> None:
    _move(job, (JobStatus.AT_LAB,), JobStatus.QUALITY)
    job.save()


def inspect(job: LabJob, passed: bool, reason: str, by) -> None:
    """The quality check: powers, axis, PD, coating and fit. A pair that fails goes back to the lab."""
    _move(job, (JobStatus.QUALITY,), JobStatus.READY if passed else JobStatus.AT_LAB)
    job.inspected_by, job.inspected_at = by, timezone.now()
    if not passed:
        job.remakes += 1
        job.remake_reason = reason.strip()
    job.save()


# ---------------------------------------------------------------- privacy


def forget(user) -> None:
    """Erasing an account: the prescriptions on finished orders go too (the order itself stays for the books)."""
    jobs = LabJob.objects.filter(order_item__order__user=user)
    if jobs.filter(order_item__order__order_status__in=["paid", "processing", "packed", "shipped"]).exists():
        raise ApiError(
            "glasses_being_made",
            _("Your prescription glasses are on their way to you. Close the account after they arrive."),
            409,
        )
    blank = {f: "" if f.endswith("base") else None for f in RX_FIELDS}
    jobs.update(**blank, measurements={}, wearer_name="", prescriber_name="", issued_on=None, expires_on=None)


def tidy_files() -> int:
    """Nightly: uploads never saved to a prescription go after a day, and every file after the shop's keep time."""
    from identity.models import PrescriptionFile

    now, months = timezone.now(), int(store_settings.get("prescription_keep_months"))
    saved = Prescription.objects.exclude(file=None).values("file_id")
    ordered = LabJob.objects.exclude(file=None)
    never_used = PrescriptionFile.objects.filter(created_at__lt=now - timedelta(days=1))
    n = never_used.exclude(pk__in=saved).exclude(pk__in=ordered.values("file_id")).delete()[0]
    if months:
        old = PrescriptionFile.objects.filter(created_at__lt=now - timedelta(days=round(months * 30.44)))
        n += old.exclude(pk__in=ordered.exclude(job_status__in=DONE).values("file_id")).delete()[0]
    return n


def days_to_make(items) -> int:
    """Working days before an order with these bag lines can leave: the slowest lenses on it."""
    return max((i.lens_package.days_to_make for i in items if i.lens_package), default=0)
