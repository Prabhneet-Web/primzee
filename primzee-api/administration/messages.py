"""PRIMZEE Admin: Customers > Messages. Everything shoppers send from the contact form, matched to their account and
order, with a status (new, open, done), who is on it, and staff's internal notes (messages.handle)."""

from django.db.models import Count, Q
from django.shortcuts import get_object_or_404
from django.utils import timezone
from django.utils.translation import gettext as _
from drf_spectacular.utils import OpenApiParameter, extend_schema, extend_schema_field
from rest_framework import serializers
from rest_framework.response import Response

from administration.people import _page
from administration.search import phone_part
from administration.staff import StaffView, audit
from engagement.models import ContactMessage, ContactNote, MessageStatus
from identity.models import User

PERM = "messages.handle"


def _who(user) -> str | None:
    return (" ".join(filter(None, [user.first_name, user.last_name])) or user.email) if user else None


class MessageRowSerializer(serializers.Serializer):
    id = serializers.IntegerField()
    name = serializers.CharField()
    email = serializers.CharField()
    phone_number = serializers.CharField()
    topic_label = serializers.CharField()
    order_number = serializers.CharField()
    excerpt = serializers.SerializerMethodField()
    message_status = serializers.CharField()
    assigned_to = serializers.SerializerMethodField()
    notes_count = serializers.IntegerField()
    user_id = serializers.IntegerField(allow_null=True)
    created_at = serializers.DateTimeField()

    def get_excerpt(self, m) -> str:
        text = " ".join(m.message.split())
        return text if len(text) <= 140 else text[:139] + "…"

    def get_assigned_to(self, m) -> str | None:
        return _who(m.assigned_to)


class MessagesPage(serializers.Serializer):
    count = serializers.IntegerField()
    next = serializers.CharField(allow_null=True)
    previous = serializers.CharField(allow_null=True)
    results = MessageRowSerializer(many=True)
    counts = serializers.DictField(child=serializers.IntegerField(), help_text="new, open, done")


class MessagesView(StaffView):
    """Newest first; New waiting the longest shows at the top of its tab."""

    permissions = {"GET": PERM}

    @extend_schema(
        tags=["admin"],
        operation_id="admin_messages_list",
        parameters=[
            OpenApiParameter("status", str, enum=list(MessageStatus.values)),
            OpenApiParameter("q", str, description="Name, email, phone, order number or words in the message"),
            OpenApiParameter("mine", str, enum=["1"], description="Only messages assigned to me"),
            OpenApiParameter("page", int),
        ],
        responses=MessagesPage,
    )
    def get(self, request):
        rows = ContactMessage.objects.select_related("assigned_to").annotate(notes_count=Count("notes"))
        p = request.query_params
        if (status := p.get("status")) in MessageStatus.values:
            rows = rows.filter(message_status=status)
        if q := p.get("q", "").strip():
            rows = rows.filter(
                Q(name__icontains=q)
                | Q(email__icontains=q)
                | Q(phone_number__contains=phone_part(q))
                | Q(order_number__icontains=q)
                | Q(message__icontains=q)
            )
        if p.get("mine") == "1":
            rows = rows.filter(assigned_to=request.user)
        oldest_first = status == MessageStatus.NEW
        page = _page(
            rows.order_by("created_at" if oldest_first else "-created_at"), request, self, MessageRowSerializer
        )
        page.data["counts"] = dict(
            ContactMessage.objects.values_list("message_status")
            .annotate(n=Count("pk"))
            .values_list("message_status", "n")
        )
        return page


class NoteSerializer(serializers.Serializer):
    id = serializers.IntegerField()
    body = serializers.CharField()
    author = serializers.SerializerMethodField()
    created_at = serializers.DateTimeField()

    def get_author(self, n) -> str | None:
        return _who(n.author)


class AssigneeSerializer(serializers.Serializer):
    id = serializers.IntegerField()
    name = serializers.CharField()


class LinkedOrderSerializer(serializers.Serializer):
    order_number = serializers.CharField()
    order_status = serializers.CharField()
    total_amount = serializers.DecimalField(max_digits=12, decimal_places=3)
    placed_at = serializers.DateTimeField()


class MessageSerializer(MessageRowSerializer):
    message = serializers.CharField()
    customer_name = serializers.SerializerMethodField()
    order = LinkedOrderSerializer(allow_null=True)
    customer_orders = serializers.SerializerMethodField(help_text="Their latest orders, when they have an account")
    assigned_to_id = serializers.IntegerField(allow_null=True)
    notes = NoteSerializer(many=True)
    assignees = serializers.SerializerMethodField(help_text="Staff who can take it")
    done_at = serializers.DateTimeField(allow_null=True)

    def get_customer_name(self, m) -> str | None:
        return _who(m.user)

    @extend_schema_field(LinkedOrderSerializer(many=True))
    def get_customer_orders(self, m) -> list[dict]:
        if not m.user_id:
            return []
        rows = m.user.orders.order_by("-placed_at")[:5]
        return list(LinkedOrderSerializer(rows, many=True).data)

    @extend_schema_field(AssigneeSerializer(many=True))
    def get_assignees(self, m) -> list[dict]:
        people = User.objects.filter(is_staff=True, is_active=True).filter(
            Q(roles__role_code="super_admin") | Q(roles__permissions__permission_code=PERM)
        )
        return [{"id": u.pk, "name": _who(u)} for u in people.distinct().order_by("email")]


def _message(message_id: int) -> ContactMessage:
    return get_object_or_404(
        ContactMessage.objects.select_related("assigned_to", "user", "order").annotate(notes_count=Count("notes")),
        pk=message_id,
    )


class MessageUpdate(serializers.Serializer):
    message_status = serializers.ChoiceField(MessageStatus.choices, required=False)
    assigned_to_id = serializers.IntegerField(required=False, allow_null=True)

    def validate_assigned_to_id(self, value):
        if value is not None and not User.objects.filter(pk=value, is_staff=True, is_active=True).exists():
            raise serializers.ValidationError(_("Pick someone from the list."))
        return value


class MessageView(StaffView):
    """Read a message (opening a new one marks it open and takes it, so two people don't answer it), or change its
    status or who has it."""

    permissions = {"GET": PERM, "PATCH": PERM}

    @extend_schema(tags=["admin"], responses=MessageSerializer)
    def get(self, request, message_id: int):
        message = _message(message_id)
        if message.message_status == MessageStatus.NEW:
            message.message_status = MessageStatus.OPEN
            message.assigned_to = message.assigned_to or request.user
            message.save(update_fields=["message_status", "assigned_to", "updated_at"])
        return Response(MessageSerializer(message).data)

    @extend_schema(tags=["admin"], request=MessageUpdate, responses=MessageSerializer)
    def patch(self, request, message_id: int):
        message = _message(message_id)
        data = MessageUpdate(data=request.data)
        data.is_valid(raise_exception=True)
        v = data.validated_data
        if "message_status" in v:
            message.message_status = v["message_status"]
            message.done_at = timezone.now() if v["message_status"] == MessageStatus.DONE else None
        if "assigned_to_id" in v:
            message.assigned_to_id = v["assigned_to_id"]
        message.save(update_fields=["message_status", "done_at", "assigned_to", "updated_at"])
        audit(request, "message.update", message, {k: v[k] for k in v})
        return Response(MessageSerializer(_message(message_id)).data)


class NoteInput(serializers.Serializer):
    body = serializers.CharField(max_length=2000)


class MessageNotesView(StaffView):
    """An internal note on the message: what was done, who called whom. The customer never sees it."""

    permissions = {"POST": PERM}

    @extend_schema(tags=["admin"], request=NoteInput, responses=MessageSerializer)
    def post(self, request, message_id: int):
        message = _message(message_id)
        data = NoteInput(data=request.data)
        data.is_valid(raise_exception=True)
        ContactNote.objects.create(contact_message=message, body=data.validated_data["body"], author=request.user)
        if message.message_status == MessageStatus.NEW:
            message.message_status = MessageStatus.OPEN
            message.save(update_fields=["message_status", "updated_at"])
        audit(request, "message.note", message)
        return Response(MessageSerializer(_message(message_id)).data, status=201)
