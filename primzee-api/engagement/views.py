import re

from django.core.mail import EmailMessage
from django.db.models import F, Q
from django.utils import timezone
from django.utils.translation import get_language
from django.utils.translation import gettext as _
from drf_spectacular.utils import OpenApiParameter, extend_schema, inline_serializer
from rest_framework import generics, serializers
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import APIView

from administration import store_settings
from catalog.services import hidden_links
from catalog.views import public_cache
from core.errors import ApiError
from core.i18n import localized
from engagement.models import (
    Banner,
    ContactMessage,
    LensReminder,
    NewsletterSubscriber,
    Placement,
    ProductQuestion,
    ProductReview,
)


class BannerSerializer(serializers.Serializer):
    banner_title = serializers.SerializerMethodField()
    placement_code = serializers.CharField()
    image_url = serializers.SerializerMethodField()
    mobile_image_url = serializers.SerializerMethodField()
    link_url = serializers.CharField()

    def get_banner_title(self, banner) -> str:
        return localized(banner, "banner_title")

    def get_image_url(self, banner) -> str:
        return localized(banner, "image_url")

    def get_mobile_image_url(self, banner) -> str:
        return localized(banner, "mobile_image_url") or localized(banner, "image_url")


@public_cache
@extend_schema(tags=["store"], parameters=[OpenApiParameter("placement", str, enum=Placement.values, required=True)])
class BannerListView(generics.ListAPIView):
    authentication_classes = []
    permission_classes = [AllowAny]
    serializer_class = BannerSerializer
    pagination_class = None
    filter_backends: list = []

    def get_queryset(self):
        now = timezone.now()
        banners = list(
            Banner.objects.filter(is_active=True, placement_code=self.request.query_params.get("placement", ""))
            .filter(Q(starts_at__isnull=True) | Q(starts_at__lte=now), Q(ends_at__isnull=True) | Q(ends_at__gt=now))
            .order_by("sort_order", "pk")
        )
        hidden = hidden_links([b.link_url for b in banners])
        return [b for b in banners if b.link_url not in hidden]


class ReviewSerializer(serializers.Serializer):
    rating = serializers.IntegerField()
    review_title = serializers.CharField()
    review_body = serializers.CharField()
    reviewer_name = serializers.SerializerMethodField()
    verified_purchase = serializers.SerializerMethodField()
    created_at = serializers.DateTimeField()

    def get_reviewer_name(self, review) -> str:
        return _first_name_initial(review.user)  # first name and initial only: never a full name or contact detail

    def get_verified_purchase(self, review) -> bool:
        return review.order_item_id is not None


@public_cache
@extend_schema(tags=["store"])
class ReviewListView(generics.ListAPIView):
    authentication_classes = []
    permission_classes = [AllowAny]
    serializer_class = ReviewSerializer
    filter_backends: list = []

    def get_queryset(self):
        return (
            ProductReview.objects.filter(
                product__product_slug=self.kwargs["product_slug"],
                product__product_status="active",
                product__category__is_active=True,
                review_status="approved",
            )
            .select_related("user")
            .order_by("-created_at", "-pk")
        )


def _first_name_initial(user) -> str:
    return f"{user.first_name} {user.last_name[:1]}.".strip(" .") if user.first_name else ""


class QuestionSerializer(serializers.Serializer):
    question_text = serializers.CharField()
    answer_text = serializers.CharField()
    asker_name = serializers.SerializerMethodField()
    asked_at = serializers.DateTimeField(source="created_at")
    answered_at = serializers.DateTimeField()

    def get_asker_name(self, question) -> str:
        return _first_name_initial(question.user)


@public_cache
@extend_schema(tags=["store"])
class QuestionListView(generics.ListAPIView):
    """Answered questions on a product page, newest answer first."""

    authentication_classes = []
    permission_classes = [AllowAny]
    serializer_class = QuestionSerializer
    filter_backends: list = []

    def get_queryset(self):
        return (
            ProductQuestion.objects.filter(
                product__product_slug=self.kwargs["product_slug"],
                product__product_status="active",
                product__category__is_active=True,
                question_status="published",
            )
            .select_related("user")
            .order_by("-answered_at", "-pk")
        )


class AskInput(serializers.Serializer):
    product_slug = serializers.SlugField()
    question_text = serializers.CharField(min_length=10, max_length=500)


class AskView(APIView):
    """A signed-in shopper asks about a product; staff answer in PRIMZEE Admin, and the answer is emailed back."""

    permission_classes = [IsAuthenticated]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "contact"

    @extend_schema(
        request=AskInput,
        responses={201: inline_serializer("QuestionReceived", {"question_status": serializers.CharField()})},
        tags=["store"],
    )
    def post(self, request):
        from catalog.models import Product

        data = AskInput(data=request.data)
        data.is_valid(raise_exception=True)
        v = data.validated_data
        product = Product.objects.filter(
            product_slug=v["product_slug"], product_status="active", category__is_active=True
        ).first()
        if product is None:
            raise ApiError("not_found", _("That product isn't available any more."), 404)
        ProductQuestion.objects.create(
            product=product,
            user=request.user,
            language_code="ar" if (get_language() or "").startswith("ar") else "en",
            question_text=v["question_text"].strip(),
        )
        return Response({"question_status": "pending"}, status=201)


class NewsletterInput(serializers.Serializer):
    email = serializers.EmailField(max_length=254)
    consent = serializers.BooleanField()
    subscribed_from = serializers.ChoiceField(choices=["footer", "checkout", "account"], default="footer")

    def validate_consent(self, value: bool) -> bool:
        if not value:  # PDPPL: no marketing without an explicit opt-in
            raise serializers.ValidationError(_("Tick the box to agree to receive emails."), code="required")
        return value


class NewsletterView(APIView):
    authentication_classes = []
    permission_classes = [AllowAny]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "contact"

    @extend_schema(request=NewsletterInput, responses={201: None}, tags=["store"])
    def post(self, request):
        data = NewsletterInput(data=request.data)
        data.is_valid(raise_exception=True)
        NewsletterSubscriber.objects.update_or_create(
            email=data.validated_data["email"].lower(),
            defaults={
                "consent_at": timezone.now(),
                "source": data.validated_data["subscribed_from"],
                "unsubscribed_at": None,
            },
        )
        return Response(status=201)


class ContactInput(serializers.Serializer):
    name = serializers.CharField(max_length=120)
    email = serializers.EmailField(max_length=254, required=False, allow_blank=True, default="")
    phone_number = serializers.CharField(max_length=20, required=False, allow_blank=True, default="")
    topic = serializers.CharField(max_length=30, help_text="A value from app-config contact_topics.")
    order_number = serializers.CharField(max_length=20, required=False, allow_blank=True)
    message = serializers.CharField(max_length=4000)

    def validate_topic(self, value: str) -> str:
        # The topics are a list staff edit (Settings > Lists); the email says the topic in words.
        label = next((o["en"] for o in store_settings.get("contact_topics") if o["value"] == value), None)
        if label is None:
            raise serializers.ValidationError(_("Pick a topic from the list."))
        return value

    def validate(self, attrs: dict) -> dict:
        # Many shoppers here would rather give a mobile (an answer by WhatsApp) than an email: either will do.
        if not attrs["email"] and not attrs["phone_number"].strip():
            raise serializers.ValidationError({"email": _("Give an email or a mobile number, so we can answer you.")})
        return attrs


def keep_message(v: dict) -> ContactMessage:
    """Stores a contact message for the admin's inbox, matched to the customer (same email, else same phone) and to
    the order whose number they gave."""
    from identity.models import User
    from identity.services import normalize_phone
    from orders.models import Order

    shoppers = User.objects.filter(is_staff=False)
    phone = normalize_phone(v.get("phone_number") or "") if v.get("phone_number") else ""
    user = (shoppers.filter(email__iexact=v["email"]).first() if v["email"] else None) or (
        shoppers.filter(phone_number=phone).first() if phone else None
    )
    number = (v.get("order_number") or "").strip().upper()
    label = next((o["en"] for o in store_settings.get("contact_topics") if o["value"] == v["topic"]), v["topic"])
    return ContactMessage.objects.create(
        name=" ".join(v["name"].split()),
        email=v["email"],
        phone_number=phone or (v.get("phone_number") or "")[:20],
        topic=v["topic"],
        topic_label=label,
        order_number=number,
        message=v["message"],
        user=user,
        order=Order.objects.filter(order_number=number).first() if number else None,
    )


class ContactView(APIView):
    """Contact and complaints (MoCI e-commerce licence): kept in the admin's Messages inbox, and emailed to support
    with the shopper as reply-to."""

    authentication_classes = []
    permission_classes = [AllowAny]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "contact"

    @extend_schema(request=ContactInput, responses={202: None}, tags=["store"])
    def post(self, request):
        data = ContactInput(data=request.data)
        data.is_valid(raise_exception=True)
        v = data.validated_data
        kept = keep_message(v)
        body = "\n".join(f"{k}: {v.get(k, '')}" for k in ("name", "email", "phone_number", "order_number"))
        EmailMessage(
            subject=f"[PRIMZEE {kept.topic_label}] {kept.name}",  # no line breaks in a header
            body=f"{body}\n\n{v['message']}",
            to=[store_settings.get("support_email")],
            reply_to=[v["email"]] if v["email"] else [],
        ).send()
        return Response(status=202)


def _doha_today():
    from zoneinfo import ZoneInfo

    return timezone.now().astimezone(ZoneInfo("Asia/Qatar")).date()


class ReminderSerializer(serializers.ModelSerializer):
    product_slug = serializers.SlugField(write_only=True, required=False, allow_blank=True)

    class Meta:
        model = LensReminder
        fields = ["id", "reminder_label", "interval_days", "next_due_on", "is_active", "product_slug"]
        extra_kwargs = {"interval_days": {"min_value": 1, "max_value": 365}}

    def validate_next_due_on(self, value):
        from datetime import timedelta

        if value < _doha_today() - timedelta(days=1):
            raise serializers.ValidationError(_("Choose today or a later date."), code="past")
        return value

    def create(self, data):
        from catalog.models import Product

        slug = data.pop("product_slug", "")
        data["product"] = Product.objects.filter(product_slug=slug).first() if slug else None
        return super().create(data)

    def update(self, reminder, data):
        data.pop("product_slug", None)
        return super().update(reminder, data)


class RemindersView(APIView):
    """Lens replacement reminders, emailed on their date (WhatsApp once its template is approved)."""

    permission_classes = [IsAuthenticated]

    @extend_schema(responses=ReminderSerializer(many=True), tags=["account"])
    def get(self, request):
        return Response(ReminderSerializer(request.user.lens_reminders.order_by("next_due_on", "pk"), many=True).data)

    @extend_schema(request=ReminderSerializer, responses={201: ReminderSerializer}, tags=["account"])
    def post(self, request):
        if request.user.lens_reminders.count() >= 10:
            raise ApiError("too_many_reminders", _("You can keep up to 10 reminders. Delete one first."), 409)
        data = ReminderSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        data.save(user=request.user)
        return Response(data.data, status=201)


def _reminder(request, reminder_id: int) -> LensReminder:
    found = request.user.lens_reminders.filter(pk=reminder_id).first()
    if found is None:
        raise ApiError("not_found", _("That reminder isn't in your account."), 404)
    return found


class ReminderView(APIView):
    permission_classes = [IsAuthenticated]

    @extend_schema(request=ReminderSerializer, responses=ReminderSerializer, tags=["account"])
    def patch(self, request, reminder_id: int):
        data = ReminderSerializer(_reminder(request, reminder_id), data=request.data, partial=True)
        data.is_valid(raise_exception=True)
        data.save()
        return Response(data.data)

    @extend_schema(responses={204: None}, tags=["account"])
    def delete(self, request, reminder_id: int):
        _reminder(request, reminder_id).delete()
        return Response(status=204)


class ReminderReplacedView(APIView):
    """ "I've just changed them": the next reminder is one interval from today."""

    permission_classes = [IsAuthenticated]

    @extend_schema(request=None, responses=ReminderSerializer, tags=["account"])
    def post(self, request, reminder_id: int):
        from datetime import timedelta

        reminder = _reminder(request, reminder_id)
        reminder.next_due_on = _doha_today() + timedelta(days=reminder.interval_days)
        reminder.is_active = True
        reminder.save(update_fields=["next_due_on", "is_active", "updated_at"])
        return Response(ReminderSerializer(reminder).data)


class EventInput(serializers.Serializer):
    event = serializers.ChoiceField(
        ["visit", "product_view", "checkout", "tryon_open", "search_empty", "power_sold_out", "category_off"]
    )
    product_slug = serializers.SlugField(
        max_length=170, required=False, help_text="With product_view, power_sold_out, or a category_off product page"
    )
    category_slug = serializers.SlugField(max_length=100, required=False, help_text="With a category_off listing page")


BOTS = re.compile(r"bot|crawl|spider|slurp|preview|lighthouse|headless", re.IGNORECASE)


class EventView(APIView):
    """Counts one anonymous shop event per call (see engagement.models.DailyCount): nothing about the shopper is
    kept. Bag adds are counted by the bag itself. Bots and unknown products count nothing; the answer is the same."""

    authentication_classes = []
    permission_classes = [AllowAny]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "events"

    @extend_schema(request=EventInput, responses={204: None}, tags=["store"])
    def post(self, request):
        from catalog.models import Category, Product
        from engagement.services import count

        data = EventInput(data=request.data)
        data.is_valid(raise_exception=True)
        event = data.validated_data["event"]
        if BOTS.search(request.headers.get("User-Agent", "")):
            return Response(status=204)
        if event == "category_off":  # someone looked for what the shop has switched off
            slug, product = (data.validated_data.get(k) for k in ("category_slug", "product_slug"))
            where = Q(category_slug=slug) if slug else Q(products__product_slug=product or "")
            off = Category.objects.filter(where, is_active=False).values("pk")
            Category.objects.filter(pk__in=off).update(off_views=F("off_views") + 1)
            return Response(status=204)
        product = None
        if event in ("product_view", "power_sold_out"):
            product = (
                Product.objects.filter(
                    product_slug=data.validated_data.get("product_slug", ""),
                    product_status="active",
                    category__is_active=True,
                )
                .values_list("pk", flat=True)
                .first()
            )
            if product is None:
                return Response(status=204)
        count(event, product)
        return Response(status=204)
