"""Admin roles and `resource.action` permissions (design doc §6.5). Defined in code, synced on every migrate.

Roles are fixed here; PRIMZEE Admin only assigns roles to staff. Change access by editing this file.
"""

PERMISSIONS = {
    "dashboard.view": "See the dashboard",
    "orders.view": "Look up orders",
    "orders.update": "Process, pack, ship, deliver and cancel orders",
    "orders.refund": "Refund payments",
    "prescriptions.check": "Check prescriptions and run the lab jobs for glasses",
    "wallet.adjust": "Add wallet credit and take back promo and goodwill credit",
    "returns.view": "See return requests",
    "returns.create": "Open a return for a customer",
    "returns.update": "Approve, reject and receive returns",
    "catalog.view": "See products, categories and attributes",
    "catalog.update": "Edit products, shades, powers, photos and categories",
    "inventory.view": "See stock, batches and stock changes",
    "inventory.update": "Receive and adjust stock, manage warehouses",
    "customers.view": "See customers",
    "customers.update": "Edit customers and handle data requests",
    "messages.handle": "Read and answer customer messages",
    "marketing.view": "See promotions, coupons and banners",
    "marketing.update": "Edit promotions, coupons and banners",
    "reviews.moderate": "Approve or reject reviews",
    "content.update": "Edit website text, pages and images",
    "tryon.publish": "Manage try-on lens images and publish the try-on",
    "reports.view": "Sales and stock reports",
    "reports.finance": "Revenue, payments, refunds and cash-on-delivery checks",
    "accounts.manage": "Record business expenses and cash paid over by couriers",
    "accounts.reopen": "Reopen closed months in the books",
    "settings.update": "Shop settings, delivery and payment methods",
    "staff.manage": "Add staff, set their passwords and roles",
    "audit.view": "Read the activity log",
}

ROLES: dict[str, tuple[str, set[str]]] = {
    "super_admin": ("Super Admin", set(PERMISSIONS)),
    "operations_manager": (
        "Operations Manager",
        {
            "dashboard.view",
            "catalog.view",
            "catalog.update",
            "marketing.view",
            "marketing.update",
            "content.update",
            "tryon.publish",
            "reviews.moderate",
            "reports.view",
            "inventory.view",
            "orders.view",
        },
    ),
    "inventory_manager": (
        "Inventory Manager",
        {"dashboard.view", "inventory.view", "inventory.update", "catalog.view"},
    ),
    "order_manager": (
        "Order Manager",
        {
            "dashboard.view",
            "orders.view",
            "orders.update",
            "returns.view",
            "returns.create",
            "returns.update",
            "customers.view",
            "inventory.view",
            "messages.handle",
        },
    ),
    "finance_manager": (
        "Finance Manager",
        {
            "dashboard.view",
            "orders.view",
            "orders.refund",
            "returns.view",
            "reports.view",
            "reports.finance",
            "accounts.manage",
            "wallet.adjust",
            "customers.view",  # read only: to open a customer and look after their wallet
        },
    ),
    "customer_support": (
        "Customer Support",
        {
            "dashboard.view",
            "customers.view",
            "orders.view",
            "returns.view",
            "returns.create",
            "reviews.moderate",
            "messages.handle",
        },
    ),
    # Prescriptions are health data: nobody else but a Super Admin opens them.
    "optician": ("Optician", {"dashboard.view", "orders.view", "prescriptions.check", "catalog.view"}),
}


def sync_roles(**_kwargs) -> None:
    """post_migrate: make the database match PERMISSIONS and ROLES exactly (idempotent)."""
    from identity.models import Permission, Role

    for code, description in PERMISSIONS.items():
        Permission.objects.update_or_create(permission_code=code, defaults={"description": description})
    Permission.objects.exclude(permission_code__in=PERMISSIONS).delete()
    for role_code, (role_name, codes) in ROLES.items():
        role, _ = Role.objects.update_or_create(role_code=role_code, defaults={"role_name": role_name})
        role.permissions.set(Permission.objects.filter(permission_code__in=codes))
