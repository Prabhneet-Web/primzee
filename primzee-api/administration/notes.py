"""PRIMZEE Admin: notes and follow-ups on orders, customers and purchase orders. Anyone who can see the record can
read and add notes on it; a note with a date is a follow-up for its assignee (else its author) to tick off."""

from django.db.models import Q
from django.shortcuts import get_object_or_404
from django.utils import timezone
from django.utils.translation import gettext as _
from drf_spectacular.utils import OpenApiParameter, extend_schema
from rest_framework import serializers
from rest_framework.response import Response

from administration.messages import AssigneeSerializer, _who
from administration.models import RecordNote, RecordType
from administration.people import _page
from administration.staff import StaffView, permission_codes
from core.errors import ApiError
from identity.models import User

SEE = {"order": "orders.view", "customer": "customers.view", "purchase_order": "inventory.view"}


def _allowed(request, record_type: str) -> None:
    if record_type not in SEE:
        raise ApiError(
            "invalid_record_type",
            _("Say which kind of record: order, customer or purchase_order."),
            fields={"record_type": ["invalid"]},
        )
    if SEE[record_type] not in permission_codes(request.user):
        raise ApiError("forbidden", _("Your role can't see these records, so it can't see their notes."), 403)


def _exists(record_type: str, key: str) -> bool:
    from inventory.models import PurchaseOrder
    from orders.models import Order

    if record_type == "order":
        return Order.objects.filter(order_number=key).exists()
    if not key.isdigit():
        return False
    model = User if record_type == "customer" else PurchaseOrder
    return model.objects.filter(pk=int(key)).exists()


class RecordNoteSerializer(serializers.Serializer):
    id = serializers.IntegerField()
    record_type = serializers.CharField()
    record_key = serializers.CharField()
    body = serializers.CharField()
    author = serializers.SerializerMethodField()
    created_at = serializers.DateTimeField()
    due_on = serializers.DateField(allow_null=True)
    assigned_to_id = serializers.IntegerField(allow_null=True)
    assigned_to = serializers.SerializerMethodField()
    done_at = serializers.DateTimeField(allow_null=True)
    done_by = serializers.SerializerMethodField()
    mine = serializers.SerializerMethodField(help_text="Written by me: I may delete it")
    record_label = serializers.SerializerMethodField(help_text="The record in words: order number, customer, PO")

    def get_author(self, n) -> str | None:
        return _who(n.author)

    def get_assigned_to(self, n) -> str | None:
        return _who(n.assigned_to)

    def get_done_by(self, n) -> str | None:
        return _who(n.done_by)

    def get_mine(self, n) -> bool:
        return n.author_id == self.context["request"].user.pk

    def get_record_label(self, n) -> str:
        return self.context.get("labels", {}).get((n.record_type, n.record_key), n.record_key)


def _labels(notes) -> dict[tuple[str, str], str]:
    """What each note's record is called, one query per kind (customers by name, purchase orders by number)."""
    from inventory.models import PurchaseOrder

    ids = {kind: {int(n.record_key) for n in notes if n.record_type == kind} for kind in ("customer", "purchase_order")}
    labels = {("customer", str(u.pk)): _who(u) or "" for u in User.objects.filter(pk__in=ids["customer"])}
    for po in PurchaseOrder.objects.filter(pk__in=ids["purchase_order"]).select_related("supplier"):
        labels[("purchase_order", str(po.pk))] = f"{po.number} · {po.supplier.name}"
    return labels


class RecordNotes(serializers.Serializer):
    notes = RecordNoteSerializer(many=True)
    assignees = AssigneeSerializer(many=True, help_text="Staff who can see this kind of record")


def _notes():
    return RecordNote.objects.select_related("author", "assigned_to", "done_by")


class RecordNoteInput(serializers.Serializer):
    record_type = serializers.ChoiceField(RecordType.choices)
    record_key = serializers.CharField(max_length=40)
    body = serializers.CharField(max_length=2000)
    due_on = serializers.DateField(required=False, allow_null=True)
    assigned_to_id = serializers.IntegerField(required=False, allow_null=True)

    def validate_due_on(self, day):
        if day and day < timezone.localdate():
            raise serializers.ValidationError(_("Pick today or a later day."))
        return day


class NotesView(StaffView):
    """A record's notes, newest first, and adding one."""

    permissions = {"GET": "dashboard.view", "POST": "dashboard.view"}  # then the record's own permission

    @extend_schema(
        tags=["admin"],
        parameters=[
            OpenApiParameter("record_type", str, enum=list(RecordType.values), required=True),
            OpenApiParameter("record_key", str, required=True),
        ],
        responses=RecordNotes,
    )
    def get(self, request):
        kind, key = request.query_params.get("record_type", ""), request.query_params.get("record_key", "")
        _allowed(request, kind)
        rows = _notes().filter(record_type=kind, record_key=key).order_by("-created_at", "-pk")
        perm = SEE[kind]
        staff = User.objects.filter(is_staff=True, is_active=True).filter(
            Q(roles__role_code="super_admin") | Q(roles__permissions__permission_code=perm)
        )
        people = [{"id": u.pk, "name": _who(u)} for u in staff.distinct().order_by("first_name", "email")]
        return Response(RecordNotes({"notes": rows, "assignees": people}, context={"request": request}).data)

    @extend_schema(tags=["admin"], request=RecordNoteInput, responses={201: RecordNoteSerializer})
    def post(self, request):
        data = RecordNoteInput(data=request.data)
        data.is_valid(raise_exception=True)
        v = data.validated_data
        _allowed(request, v["record_type"])
        if not _exists(v["record_type"], v["record_key"]):
            raise ApiError("record_not_found", _("That record doesn't exist any more. Reload the page."), 404)
        who = v.get("assigned_to_id")
        if who and not User.objects.filter(pk=who, is_staff=True, is_active=True).exists():
            raise ApiError("unknown_assignee", _("Pick someone from the list."), fields={"assigned_to_id": ["unknown"]})
        note = RecordNote.objects.create(
            record_type=v["record_type"],
            record_key=v["record_key"],
            body=v["body"].strip(),
            author=request.user,
            due_on=v.get("due_on"),
            assigned_to_id=who if v.get("due_on") else None,
        )
        return Response(RecordNoteSerializer(_notes().get(pk=note.pk), context={"request": request}).data, status=201)


class RecordNoteUpdate(serializers.Serializer):
    done = serializers.BooleanField()


class NoteView(StaffView):
    """Tick a follow-up off (or back on); delete a note you wrote."""

    permissions = {"PATCH": "dashboard.view", "DELETE": "dashboard.view"}

    @extend_schema(tags=["admin"], request=RecordNoteUpdate, responses=RecordNoteSerializer)
    def patch(self, request, note_id: int):
        note = get_object_or_404(_notes(), pk=note_id)
        _allowed(request, note.record_type)
        data = RecordNoteUpdate(data=request.data)
        data.is_valid(raise_exception=True)
        if note.due_on is None:
            raise ApiError("not_a_follow_up", _("Only follow-ups (notes with a date) can be ticked off."), 409)
        done = data.validated_data["done"]
        note.done_at, note.done_by = (timezone.now(), request.user) if done else (None, None)
        note.save(update_fields=["done_at", "done_by"])
        return Response(RecordNoteSerializer(_notes().get(pk=note.pk), context={"request": request}).data)

    @extend_schema(tags=["admin"], responses={204: None})
    def delete(self, request, note_id: int):
        note = get_object_or_404(RecordNote, pk=note_id, author=request.user)
        note.delete()
        return Response(status=204)


class FollowUpsPage(serializers.Serializer):
    count = serializers.IntegerField()
    next = serializers.CharField(allow_null=True)
    previous = serializers.CharField(allow_null=True)
    results = RecordNoteSerializer(many=True)


def mine_due(user) -> int:
    """Follow-ups on me (assigned, or mine with nobody assigned) due today or earlier and not done."""
    return (
        RecordNote.objects.filter(done_at__isnull=True, due_on__lte=timezone.localdate())
        .filter(Q(assigned_to=user) | Q(assigned_to__isnull=True, author=user))
        .count()
    )


class FollowUpsView(StaffView):
    """Follow-ups, soonest first: mine or everyone's I can see; open (default), due (today or overdue), or done."""

    permissions = {"GET": "dashboard.view"}

    @extend_schema(
        tags=["admin"],
        operation_id="admin_follow_ups_list",
        parameters=[
            OpenApiParameter("who", str, enum=["mine", "all"]),
            OpenApiParameter("state", str, enum=["open", "due", "done"]),
            OpenApiParameter("page", int),
        ],
        responses=FollowUpsPage,
    )
    def get(self, request):
        perms = permission_codes(request.user)
        kinds = [kind for kind, perm in SEE.items() if perm in perms]
        rows = _notes().filter(due_on__isnull=False, record_type__in=kinds)
        p = request.query_params
        if p.get("who", "mine") == "mine":
            rows = rows.filter(Q(assigned_to=request.user) | Q(assigned_to__isnull=True, author=request.user))
        state = p.get("state", "open")
        if state == "done":
            rows = rows.filter(done_at__isnull=False).order_by("-done_at")
        else:
            rows = rows.filter(done_at__isnull=True).order_by("due_on", "pk")
            if state == "due":
                rows = rows.filter(due_on__lte=timezone.localdate())

        def serialize(page, many):
            return RecordNoteSerializer(page, many=many, context={"request": request, "labels": _labels(page)})

        return _page(rows, request, self, serialize)
