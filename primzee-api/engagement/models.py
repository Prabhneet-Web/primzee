"""Engagement domain: reviews, banners, notifications, devices, newsletter consent, customer messages."""

from django.conf import settings
from django.db import models
from django.db.models import Q
from django.db.models.functions import Now

from core.models import Timestamped, in_choices


class ReviewStatus(models.TextChoices):
    PENDING = "pending"
    APPROVED = "approved"
    REJECTED = "rejected"


class ProductReview(Timestamped):
    """Moderated reviews. order_item set means a verified purchase."""

    product = models.ForeignKey("catalog.Product", on_delete=models.CASCADE, related_name="reviews")
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="reviews")
    order_item = models.ForeignKey(
        "orders.OrderItem", null=True, blank=True, on_delete=models.SET_NULL, related_name="+"
    )
    rating = models.SmallIntegerField()
    review_title = models.CharField(max_length=120, blank=True, default="", db_default="")
    review_body = models.TextField(blank=True, default="", db_default="")
    review_status = models.CharField(
        max_length=10, choices=ReviewStatus.choices, default=ReviewStatus.PENDING, db_default="pending"
    )

    class Meta:
        db_table = "product_reviews"
        indexes = [
            models.Index(
                fields=["product", "-created_at"],
                condition=Q(review_status="approved"),
                name="product_reviews_product_idx",
            )
        ]
        constraints = [
            models.UniqueConstraint(fields=["product", "user"], name="product_reviews_one_per_user"),
            models.CheckConstraint(condition=Q(rating__gte=1, rating__lte=5), name="product_reviews_rating_range"),
            in_choices("product_reviews_status_check", "review_status", ReviewStatus),
        ]

    def __str__(self) -> str:
        return f"{self.rating}/5 on product {self.product_id}"


class QuestionStatus(models.TextChoices):
    PENDING = "pending"
    PUBLISHED = "published"
    REJECTED = "rejected"


class ProductQuestion(Timestamped):
    """A shopper's question on a product page. It shows there once staff answer and publish it."""

    product = models.ForeignKey("catalog.Product", on_delete=models.CASCADE, related_name="questions")
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="questions")
    language_code = models.CharField(max_length=5, default="en", db_default="en")  # answer in the asker's language
    question_text = models.CharField(max_length=500)
    answer_text = models.TextField(blank=True, default="", db_default="")
    answered_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name="+"
    )
    answered_at = models.DateTimeField(null=True, blank=True)
    question_status = models.CharField(
        max_length=10, choices=QuestionStatus.choices, default=QuestionStatus.PENDING, db_default="pending"
    )

    class Meta:
        db_table = "product_questions"
        indexes = [
            models.Index(
                fields=["product", "-answered_at"],
                condition=Q(question_status="published"),
                name="product_questions_product_idx",
            )
        ]
        constraints = [
            in_choices("product_questions_status_check", "question_status", QuestionStatus),
            models.CheckConstraint(
                condition=~Q(question_status="published") | ~Q(answer_text=""),
                name="product_questions_published_answered",
            ),
        ]

    def __str__(self) -> str:
        return f"question {self.pk} on product {self.product_id}"


class LensReminder(Timestamped):
    """ "Time for fresh lenses": sent on next_due_on, which then moves on by interval_days."""

    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="lens_reminders")
    product = models.ForeignKey("catalog.Product", null=True, blank=True, on_delete=models.SET_NULL, related_name="+")
    reminder_label = models.CharField(max_length=80)  # "PuraLenses Olive Story"
    interval_days = models.PositiveSmallIntegerField()
    next_due_on = models.DateField()
    is_active = models.BooleanField(default=True, db_default=True)

    class Meta:
        db_table = "lens_reminders"
        indexes = [models.Index(fields=["next_due_on"], condition=Q(is_active=True), name="lens_reminders_due_idx")]
        constraints = [
            models.CheckConstraint(
                condition=Q(interval_days__gte=1, interval_days__lte=365), name="lens_reminders_interval_range"
            )
        ]

    def __str__(self) -> str:
        return f"{self.reminder_label} every {self.interval_days} days"


class Placement(models.TextChoices):
    HOME_HERO = "home_hero"
    HOME_STRIP = "home_strip"
    CATEGORY_TOP = "category_top"
    APP_WELCOME = "app_welcome"  # the app's first-open slides


class Banner(models.Model):
    banner_title = models.CharField(max_length=120)
    banner_title_ar = models.CharField(max_length=120, blank=True, default="", db_default="")
    placement_code = models.CharField(max_length=20, choices=Placement.choices)
    image_url = models.CharField(max_length=500, blank=True, default="", db_default="")  # home_strip is text-only
    image_url_ar = models.CharField(max_length=500, blank=True, default="", db_default="")
    mobile_image_url = models.CharField(max_length=500, blank=True, default="", db_default="")
    mobile_image_url_ar = models.CharField(max_length=500, blank=True, default="", db_default="")
    link_url = models.CharField(max_length=500, blank=True, default="", db_default="")
    sort_order = models.IntegerField(default=0, db_default=0)
    starts_at = models.DateTimeField(null=True, blank=True)
    ends_at = models.DateTimeField(null=True, blank=True)
    is_active = models.BooleanField(default=True, db_default=True)

    class Meta:
        db_table = "banners"
        indexes = [
            models.Index(
                fields=["placement_code", "sort_order"], condition=Q(is_active=True), name="banners_placement_idx"
            )
        ]
        constraints = [in_choices("banners_placement_check", "placement_code", Placement)]

    def __str__(self) -> str:
        return self.banner_title


class NotificationChannel(models.TextChoices):
    EMAIL = "email"
    SMS = "sms"
    WHATSAPP = "whatsapp"
    PUSH = "push"


class NotificationTemplate(models.Model):
    template_code = models.CharField(max_length=50)
    channel = models.CharField(max_length=10, choices=NotificationChannel.choices)
    language_code = models.CharField(max_length=5, default="en", db_default="en")
    subject = models.CharField(max_length=150, blank=True, default="", db_default="")
    body = models.TextField()

    class Meta:
        db_table = "notification_templates"
        constraints = [
            models.UniqueConstraint(
                fields=["template_code", "channel", "language_code"], name="notification_templates_unique"
            ),
            in_choices("notification_templates_channel_check", "channel", NotificationChannel),
        ]

    def __str__(self) -> str:
        return f"{self.template_code} ({self.channel}, {self.language_code})"


class NotificationStatus(models.TextChoices):
    QUEUED = "queued"
    SENT = "sent"
    FAILED = "failed"
    READ = "read"


class Notification(models.Model):
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.CASCADE, related_name="notifications"
    )
    channel = models.CharField(max_length=10, choices=NotificationChannel.choices)
    template_code = models.CharField(max_length=50)
    recipient = models.CharField(max_length=254)
    payload = models.JSONField(default=dict, db_default={})
    notification_status = models.CharField(
        max_length=10, choices=NotificationStatus.choices, default=NotificationStatus.QUEUED, db_default="queued"
    )
    sent_at = models.DateTimeField(null=True, blank=True)
    read_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True, db_default=Now())

    class Meta:
        db_table = "notifications"
        indexes = [models.Index(fields=["user", "-created_at"], name="notifications_user_idx")]
        constraints = [
            in_choices("notifications_channel_check", "channel", NotificationChannel),
            in_choices("notifications_status_check", "notification_status", NotificationStatus),
        ]

    def __str__(self) -> str:
        return f"{self.template_code} to {self.recipient}"


class DevicePlatform(models.TextChoices):
    IOS = "ios"
    ANDROID = "android"
    WEB = "web"


class UserDevice(models.Model):
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="devices")
    client_platform = models.CharField(max_length=10, choices=DevicePlatform.choices)
    push_token = models.CharField(max_length=255, unique=True)
    last_seen_at = models.DateTimeField(auto_now=True, db_default=Now())

    class Meta:
        db_table = "user_devices"
        constraints = [in_choices("user_devices_platform_check", "client_platform", DevicePlatform)]

    def __str__(self) -> str:
        return f"{self.client_platform} device of user {self.user_id}"


class NewsletterSubscriber(models.Model):
    """PDPPL: marketing email only with an explicit, timestamped opt-in; unsubscribing keeps the record."""

    email = models.EmailField(max_length=254, unique=True)
    consent_at = models.DateTimeField()
    source = models.CharField(max_length=30, blank=True, default="", db_default="")  # footer, checkout, account
    unsubscribed_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True, db_default=Now())

    class Meta:
        db_table = "newsletter_subscribers"

    def __str__(self) -> str:
        return self.email


class ShopEvent(models.TextChoices):
    VISIT = "visit"  # someone arrived at the shop (from another site, a link or typed in)
    PRODUCT_VIEW = "product_view"
    BAG_ADD = "bag_add"
    CHECKOUT = "checkout"  # opened the checkout
    TRYON_OPEN = "tryon_open"  # the try-on opened on a device that can run it
    TRYON_ADD = "tryon_add"  # a shade added to the bag from the try-on
    OTP_SENT = "otp_sent"  # a WhatsApp code sent (sign-in or confirming a mobile)
    OTP_VERIFIED = "otp_verified"  # a WhatsApp code typed in right
    PAYMENT_OPENED = "payment_opened"  # the card page opened for an order
    PAYMENT_FAILED = "payment_failed"  # a card payment refused
    SEARCH_EMPTY = "search_empty"  # a search that found nothing
    POWER_SOLD_OUT = "power_sold_out"  # a shopper chose a power that's sold out in that shade


class DailyCount(models.Model):
    """Shop traffic counted per day, for Analytics > Marketing. Anonymous by design: no shopper, device, address
    or cookie is stored, only how many times each thing happened (per product where it has one)."""

    day = models.DateField()
    event = models.CharField(max_length=20, choices=ShopEvent.choices)
    product = models.ForeignKey("catalog.Product", null=True, blank=True, on_delete=models.CASCADE, related_name="+")
    channel = models.CharField(max_length=8, blank=True, default="", db_default="")  # web / app ("" = not known)
    count = models.PositiveIntegerField(default=0, db_default=0)

    class Meta:
        db_table = "daily_counts"
        constraints = [
            models.UniqueConstraint(
                fields=["day", "event", "product", "channel"],
                nulls_distinct=False,
                name="daily_counts_one_row_per_thing",
            ),
            in_choices("daily_counts_event_check", "event", ShopEvent),
        ]

    def __str__(self) -> str:
        return f"{self.day} {self.event} {self.count}"


class MessageStatus(models.TextChoices):
    NEW = "new"  # nobody has looked at it yet
    OPEN = "open"  # someone is on it
    DONE = "done"  # answered or nothing more to do


class ContactMessage(Timestamped):
    """A message from the contact form (later WhatsApp too), kept so staff can answer it from the admin. Matched to
    the customer (same email or phone) and the order (its number) when there is one."""

    name = models.CharField(max_length=120)
    email = models.EmailField(max_length=254)
    phone_number = models.CharField(max_length=20, blank=True, default="", db_default="")
    topic = models.CharField(max_length=30)  # the value from Settings > Lists > Contact topics
    topic_label = models.CharField(max_length=120, blank=True, default="", db_default="")  # its English words then
    order_number = models.CharField(max_length=20, blank=True, default="", db_default="")
    message = models.TextField(max_length=4000)
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name="contact_messages"
    )
    order = models.ForeignKey(
        "orders.Order", null=True, blank=True, on_delete=models.SET_NULL, related_name="contact_messages"
    )
    message_status = models.CharField(
        max_length=10, choices=MessageStatus.choices, default=MessageStatus.NEW, db_default=MessageStatus.NEW
    )
    assigned_to = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name="+"
    )
    done_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        db_table = "contact_messages"
        indexes = [models.Index(fields=["message_status", "-created_at"], name="contact_messages_status_idx")]
        constraints = [in_choices("contact_messages_status_check", "message_status", MessageStatus)]

    def __str__(self) -> str:
        return f"{self.name}: {self.topic_label or self.topic}"


class ContactNote(models.Model):
    """Staff's internal notes on a message: what was done, who called whom. Customers never see them."""

    contact_message = models.ForeignKey(ContactMessage, on_delete=models.CASCADE, related_name="notes")
    body = models.TextField(max_length=2000)
    author = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name="+"
    )
    created_at = models.DateTimeField(auto_now_add=True, db_default=Now())

    class Meta:
        db_table = "contact_notes"
        ordering = ["created_at", "pk"]

    def __str__(self) -> str:
        return self.body[:60]
