"""Identity domain. Mirrors schema.sql @domain identity (table and column names are the contract)."""

from typing import ClassVar

from django.contrib.auth.base_user import AbstractBaseUser, BaseUserManager
from django.db import models
from django.db.models import Q
from django.db.models.functions import Lower, Now

from core.models import Timestamped, in_choices


class Permission(models.Model):
    """Fine-grained admin action named `resource.action`, e.g. orders.refund."""

    permission_code = models.CharField(max_length=80, unique=True)
    description = models.CharField(max_length=255, blank=True, default="", db_default="")

    class Meta:
        db_table = "permissions"

    def __str__(self) -> str:
        return self.permission_code


class Role(models.Model):
    role_code = models.CharField(max_length=40, unique=True)
    role_name = models.CharField(max_length=80)
    description = models.CharField(max_length=255, blank=True, default="", db_default="")
    permissions = models.ManyToManyField(Permission, db_table="role_permissions", blank=True, related_name="roles")

    class Meta:
        db_table = "roles"

    def __str__(self) -> str:
        return self.role_code


class UserManager(BaseUserManager["User"]):
    def create_user(self, email=None, phone_number=None, password=None, **fields):
        user = self.model(email=email.lower() if email else None, phone_number=phone_number, **fields)
        user.set_password(password) if password else user.set_unusable_password()
        user.save(using=self._db)
        return user

    def create_superuser(self, email, password, **fields):
        """`manage.py createsuperuser`: a staff user with the super_admin role (for /django-admin)."""
        user = self.create_user(email=email, password=password, is_staff=True, **fields)
        role, _ = Role.objects.get_or_create(role_code="super_admin", defaults={"role_name": "Super Admin"})
        user.roles.add(role)
        return user


class User(AbstractBaseUser, Timestamped):
    password = models.CharField(max_length=255, db_column="password_hash")
    last_login = models.DateTimeField(null=True, blank=True, db_column="last_login_at")
    email = models.EmailField(max_length=254, null=True, blank=True, unique=True)
    phone_number = models.CharField(max_length=20, null=True, blank=True, unique=True)
    first_name = models.CharField(max_length=80, blank=True, default="", db_default="")
    last_name = models.CharField(max_length=80, blank=True, default="", db_default="")
    preferred_language = models.CharField(max_length=5, default="en", db_default="en")
    is_active = models.BooleanField(default=True, db_default=True)
    is_staff = models.BooleanField(default=False, db_default=False)
    # Staff: an owner set the password (adding them, or a reset), so they choose their own at their next sign-in.
    must_change_password = models.BooleanField(default=False, db_default=False)
    # Staff two-step sign-in (identity/twostep.py): the authenticator secret, set up when confirmed with a code;
    # the last 30-second step used (no code twice); single-use recovery codes, hashed.
    totp_secret = models.CharField(max_length=64, blank=True, default="", db_default="")
    totp_enabled_at = models.DateTimeField(null=True, blank=True)
    totp_last_step = models.BigIntegerField(null=True, blank=True)
    totp_recovery = models.JSONField(default=list, blank=True)
    email_verified_at = models.DateTimeField(null=True, blank=True)
    phone_verified_at = models.DateTimeField(null=True, blank=True)
    # The last WhatsApp code from the account's own number (sign-in, or proving it again): the wallet's "it's you".
    # Proving a new number doesn't count, or whoever holds an open session could pass it with their own phone.
    stepped_up_at = models.DateTimeField(null=True, blank=True)
    marketing_opt_in_at = models.DateTimeField(null=True, blank=True)  # PDPPL: explicit opt-in, timestamped
    whatsapp_opt_in_at = models.DateTimeField(null=True, blank=True)  # offers on WhatsApp: its own opt-in
    roles = models.ManyToManyField(Role, db_table="user_roles", blank=True, related_name="users")

    objects = UserManager()
    USERNAME_FIELD = "email"
    EMAIL_FIELD = "email"
    REQUIRED_FIELDS: ClassVar[list[str]] = []

    class Meta:
        db_table = "users"
        constraints = [
            models.CheckConstraint(
                condition=Q(email__isnull=False) | Q(phone_number__isnull=False), name="users_contact_required"
            ),
            # Emails are stored lower-case, so the plain UNIQUE is the case-insensitive unique of schema.sql.
            models.CheckConstraint(condition=Q(email=Lower("email")), name="users_email_lowercase"),
        ]

    def __str__(self) -> str:
        return self.email or self.phone_number or f"user {self.pk}"

    def permission_codes(self) -> set[str]:
        """All `resource.action` codes from the user's roles; cached for the request."""
        if not hasattr(self, "_permission_codes"):
            self._permission_codes = set(
                Permission.objects.filter(roles__users=self).values_list("permission_code", flat=True)
            )
        return self._permission_codes

    def is_super_admin(self) -> bool:
        return self.is_staff and self.roles.filter(role_code="super_admin").exists()

    # /django-admin is the superuser-only fallback: staff with the super_admin role see everything.
    def has_perm(self, perm, obj=None) -> bool:
        return self.is_active and self.is_super_admin()

    def has_module_perms(self, app_label) -> bool:
        return self.is_active and self.is_super_admin()


class IdentityProvider(models.TextChoices):
    GOOGLE = "google"
    APPLE = "apple"


class UserIdentity(models.Model):
    """A Google or Apple account linked to a user (shoppers sign in with these or a WhatsApp-verified phone)."""

    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name="identities")
    provider = models.CharField(max_length=10, choices=IdentityProvider.choices)
    provider_subject = models.CharField(max_length=255)  # the provider's stable `sub`
    email = models.EmailField(max_length=254, blank=True, default="", db_default="")
    created_at = models.DateTimeField(auto_now_add=True, db_default=Now())

    class Meta:
        db_table = "user_identities"
        constraints = [
            models.UniqueConstraint(
                fields=["provider", "provider_subject"], name="user_identities_provider_subject_unique"
            ),
            in_choices("user_identities_provider_check", "provider", IdentityProvider),
        ]

    def __str__(self) -> str:
        return f"{self.provider} identity of user {self.user_id}"


class UserAddress(Timestamped):
    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name="addresses")
    address_label = models.CharField(max_length=40, blank=True, default="", db_default="")
    recipient_name = models.CharField(max_length=120)
    phone_number = models.CharField(max_length=20)
    country_code = models.CharField(max_length=2, default="QA", db_default="QA")
    city = models.CharField(max_length=80)
    zone_number = models.CharField(max_length=10, blank=True, default="", db_default="")
    street_number = models.CharField(max_length=10, blank=True, default="", db_default="")
    building_number = models.CharField(max_length=10, blank=True, default="", db_default="")
    unit_number = models.CharField(max_length=20, blank=True, default="", db_default="")
    address_line = models.CharField(max_length=255, blank=True, default="", db_default="")
    latitude = models.DecimalField(max_digits=9, decimal_places=6, null=True, blank=True)
    longitude = models.DecimalField(max_digits=9, decimal_places=6, null=True, blank=True)
    is_default_shipping = models.BooleanField(default=False, db_default=False)

    class Meta:
        db_table = "user_addresses"
        constraints = [
            models.UniqueConstraint(
                fields=["user"], condition=Q(is_default_shipping=True), name="user_addresses_one_default"
            )
        ]


class OtpChallenge(models.Model):
    class Channel(models.TextChoices):
        SMS = "sms"
        WHATSAPP = "whatsapp"
        EMAIL = "email"

    class Purpose(models.TextChoices):
        LOGIN = "login"
        VERIFY_CONTACT = "verify_contact"
        RESET_PASSWORD = "reset_password"  # noqa: S105 (an enum label, not a secret)

    destination = models.CharField(max_length=254)
    channel = models.CharField(max_length=10, choices=Channel.choices)
    purpose = models.CharField(max_length=20, choices=Purpose.choices)
    code_hash = models.CharField(max_length=255)
    attempt_count = models.SmallIntegerField(default=0, db_default=0)
    expires_at = models.DateTimeField()
    consumed_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True, db_default=Now())

    class Meta:
        db_table = "otp_challenges"
        indexes = [models.Index(fields=["destination", "-created_at"], name="otp_challenges_destination_idx")]
        constraints = [
            models.CheckConstraint(
                condition=Q(channel__in=["sms", "whatsapp", "email"]), name="otp_challenges_channel_check"
            ),
            models.CheckConstraint(
                condition=Q(purpose__in=["login", "verify_contact", "reset_password"]),
                name="otp_challenges_purpose_check",
            ),
        ]

    def __str__(self) -> str:
        return f"{self.channel} code for {self.destination}"


class UserSession(models.Model):
    """One row per refresh token, so one session or all sessions can be revoked."""

    class Platform(models.TextChoices):
        WEB = "web"
        IOS = "ios"
        ANDROID = "android"
        ADMIN = "admin"

    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name="sessions")
    refresh_token_jti = models.UUIDField(unique=True)
    client_platform = models.CharField(max_length=10, choices=Platform.choices)
    device_name = models.CharField(max_length=120, blank=True, default="", db_default="")
    ip_address = models.GenericIPAddressField(null=True, blank=True)
    expires_at = models.DateTimeField()
    revoked_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True, db_default=Now())

    class Meta:
        db_table = "user_sessions"
        constraints = [
            models.CheckConstraint(
                condition=Q(client_platform__in=["web", "ios", "android", "admin"]), name="user_sessions_platform_check"
            )
        ]

    def __str__(self) -> str:
        return f"{self.client_platform} session of user {self.user_id}"


class PrismBase(models.TextChoices):
    """Which way a prism's thick edge faces."""

    IN = "in"
    OUT = "out"
    UP = "up"
    DOWN = "down"


def _power(digits: int = 4, places: int = 2) -> models.DecimalField:
    return models.DecimalField(max_digits=digits, decimal_places=places, null=True, blank=True)


class RxValues(models.Model):
    """What an eye test gives, per eye (OD is the right, OS the left). A saved prescription holds it, and so does each
    pair of glasses made from one (optical.LabJob): a later edit never changes glasses already ordered."""

    right_sphere, left_sphere = _power(), _power()
    right_cylinder, left_cylinder = _power(), _power()
    right_axis = models.PositiveSmallIntegerField(null=True, blank=True)
    left_axis = models.PositiveSmallIntegerField(null=True, blank=True)
    right_add, left_add = _power(), _power()
    right_prism, left_prism = _power(), _power()
    right_base = models.CharField(max_length=4, choices=PrismBase.choices, blank=True, default="", db_default="")
    left_base = models.CharField(max_length=4, choices=PrismBase.choices, blank=True, default="", db_default="")
    # Pupillary distance in mm: one number for both eyes, or one per eye (from the middle of the nose).
    pd, right_pd, left_pd = _power(4, 1), _power(4, 1), _power(4, 1)

    class Meta:
        abstract = True


RX_FIELDS = [f.name for f in RxValues._meta.local_fields]


class PrescriptionFile(models.Model):
    """A photo or PDF of a prescription. Private health data: kept in the database and read only through the API, by
    its owner or by staff who check prescriptions (each look is logged); the image CDN never sees it.
    ponytail: bytes in PostgreSQL; a private bucket when they reach a few GB."""

    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name="prescription_files")
    content_type = models.CharField(max_length=30)
    content = models.BinaryField()
    created_at = models.DateTimeField(auto_now_add=True, db_default=Now())

    class Meta:
        db_table = "prescription_files"

    def __str__(self) -> str:
        return f"prescription file {self.pk}"


class Prescription(RxValues):
    class Status(models.TextChoices):
        PENDING = "pending"
        VERIFIED = "verified"
        REJECTED = "rejected"

    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name="prescriptions")
    profile_name = models.CharField(max_length=60, blank=True, default="", db_default="")  # "Mine", "Sara's"
    prescriber_name = models.CharField(max_length=120, blank=True, default="", db_default="")
    issued_on = models.DateField(null=True, blank=True)
    expires_on = models.DateField(null=True, blank=True)
    document_url = models.CharField(max_length=500, blank=True, default="", db_default="")  # unused: see `file`
    file = models.ForeignKey(PrescriptionFile, null=True, blank=True, on_delete=models.SET_NULL, related_name="+")
    consented_at = models.DateTimeField(null=True, blank=True)  # agreed that staff and the lab may use it
    verification_status = models.CharField(
        max_length=10, choices=Status.choices, default="pending", db_default="pending"
    )
    created_at = models.DateTimeField(auto_now_add=True, db_default=Now())

    class Meta:
        db_table = "prescriptions"
        constraints = [
            models.CheckConstraint(condition=Q(right_sphere__range=(-20, 20)), name="prescriptions_right_sphere_range"),
            models.CheckConstraint(condition=Q(left_sphere__range=(-20, 20)), name="prescriptions_left_sphere_range"),
            models.CheckConstraint(
                condition=Q(verification_status__in=["pending", "verified", "rejected"]),
                name="prescriptions_status_check",
            ),
        ]

    def __str__(self) -> str:
        return f"prescription {self.pk} ({self.verification_status})"
