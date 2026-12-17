from django.conf import settings
from django.conf.urls.static import static
from django.contrib import admin
from django.urls import include, path
from drf_spectacular.views import SpectacularAPIView, SpectacularSwaggerView

from administration.views import AppConfigView
from catalog import views as catalog
from content import views as content
from core.views import health
from engagement import views as engagement
from identity import account
from optical import views as optical
from orders import views as orders
from payments import store as gift_cards
from payments import views as payments
from shipping.geo import AddressFromLocationView
from shopping import views as shopping
from tryon import views as tryon
from wallet import views as wallet

store = [
    path("categories", catalog.CategoryListView.as_view()),
    path("products", catalog.ProductListView.as_view()),
    path("products/<slug:product_slug>", catalog.ProductDetailView.as_view()),
    path("products/<slug:product_slug>/lenses", optical.LensOptionsView.as_view()),
    path("products/<slug:product_slug>/reviews", engagement.ReviewListView.as_view()),
    path("products/<slug:product_slug>/questions", engagement.QuestionListView.as_view()),
    path("questions", engagement.AskView.as_view()),
    path("filters", catalog.FiltersView.as_view()),
    path("banners", engagement.BannerListView.as_view()),
    path("app-config", AppConfigView.as_view()),
    path("cart", shopping.CartView.as_view()),
    path("cart/items", shopping.CartItemsView.as_view()),
    path("cart/items/<str:sku_code>", shopping.CartItemView.as_view()),
    path("cart/coupon", shopping.CartCouponView.as_view()),
    path("checkout/quote", shopping.QuoteView.as_view()),
    path("orders", orders.OrdersView.as_view()),
    path("orders/<str:order_number>", orders.OrderDetailView.as_view()),
    path("orders/<str:order_number>/payments", orders.StartPaymentView.as_view()),
    path("orders/<str:order_number>/cancel", orders.CancelOrderView.as_view()),
    path("orders/<str:order_number>/returns", orders.ReturnRequestView.as_view()),
    path("orders/<str:order_number>/reviews", orders.ReviewView.as_view()),
    path("orders/<str:order_number>/glasses/<int:job_id>/answer", optical.AnswerView.as_view()),
    path("order-lookup", orders.OrderLookupView.as_view()),
    path("me", account.MeView.as_view()),
    path("me/data-export", account.DataExportView.as_view()),
    path("me/phone/request", account.PhoneRequestView.as_view()),
    path("me/phone/verify", account.PhoneVerifyView.as_view()),
    path("me/identities", account.IdentitiesView.as_view()),
    path("me/identities/<str:provider>", account.IdentityView.as_view()),
    path("me/addresses", account.AddressesView.as_view()),
    path("address-from-location", AddressFromLocationView.as_view()),
    path("me/addresses/<int:address_id>", account.AddressView.as_view()),
    path("me/prescriptions", account.PrescriptionsView.as_view()),
    path("me/prescription-files", account.PrescriptionFilesView.as_view()),
    path("me/prescription-files/<int:file_id>", account.PrescriptionFileView.as_view()),
    path("me/reorders", shopping.ReorderPlansView.as_view()),
    path("me/reorders/<int:plan_id>", shopping.ReorderPlanView.as_view()),
    path("me/reorders/<int:plan_id>/refill", shopping.RefillPlanView.as_view()),
    path("reorder-links/<str:token>", shopping.ReorderLinkView.as_view()),
    path("me/rewards", shopping.RewardsView.as_view()),
    path("me/wallet", wallet.WalletView.as_view()),
    path("me/wallet/transactions", wallet.TransactionsView.as_view()),
    path("me/wallet/statement.csv", wallet.StatementView.as_view()),
    path("me/wallet/redeem", wallet.RedeemView.as_view()),
    path("me/wallet/pay-back", wallet.PayBackView.as_view()),
    path("me/wallet/top-ups", wallet.TopUpsView.as_view()),
    path("me/wallet/top-ups/<str:token>", wallet.TopUpView.as_view()),
    path("me/gift-cards", gift_cards.BoughtCardsView.as_view()),
    path("me/reminders", engagement.RemindersView.as_view()),
    path("me/reminders/<int:reminder_id>", engagement.ReminderView.as_view()),
    path("me/reminders/<int:reminder_id>/replaced", engagement.ReminderReplacedView.as_view()),
    path("me/prescriptions/<int:prescription_id>", account.PrescriptionView.as_view()),
    path("wishlist", shopping.WishlistView.as_view()),
    path("wishlist/<str:variant_code>", shopping.WishlistItemView.as_view()),
    path("gift-cards", gift_cards.BuyGiftCardView.as_view()),
    path("gift-cards/purchases/<str:token>", gift_cards.PurchaseStatusView.as_view()),
    path("gift-cards/balance", gift_cards.BalanceView.as_view()),
    path("newsletter", engagement.NewsletterView.as_view()),
    path("events", engagement.EventView.as_view()),
    path("contact", engagement.ContactView.as_view()),
    path("vto/catalog", tryon.PublishedCatalogView.as_view()),
    path("site-text", content.SiteTextView.as_view()),
    path("pages", content.PageListView.as_view()),
    path("pages/<slug:slug>", content.PageView.as_view()),
]

urlpatterns = [
    path("django-admin/", admin.site.urls),
    path("api/v1/health", health),
    path("api/v1/auth/", include("identity.urls")),
    path("api/v1/store/", include(store)),
    path("api/v1/admin/", include("administration.urls")),
    path("api/v1/webhooks/payments/fake/checkout", payments.fake_checkout),
    path("api/v1/webhooks/payments/fake/simulate", payments.fake_simulate),
    path("api/v1/webhooks/payments/<str:provider>", payments.PaymentWebhookView.as_view()),
    path("api/v1/schema", SpectacularAPIView.as_view(), name="schema"),
    path("api/v1/docs", SpectacularSwaggerView.as_view(url_name="schema")),
]

if settings.DEBUG:  # uploads served by Django locally; by S3/CloudFront in production
    urlpatterns += static(settings.MEDIA_URL, document_root=settings.MEDIA_ROOT)

handler404 = "core.errors.not_found"  # JSON envelopes, never Django's HTML pages
handler500 = "core.errors.server_error"
