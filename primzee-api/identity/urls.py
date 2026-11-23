from django.urls import path

from identity import views

urlpatterns = [
    path("otp/request", views.OtpRequestView.as_view()),
    path("otp/verify", views.OtpVerifyView.as_view()),
    path("social", views.SocialSignInView.as_view()),
    path("staff/login", views.StaffLoginView.as_view()),
    path("token/refresh", views.TokenRefreshView.as_view()),
    path("logout", views.LogoutView.as_view()),
    path("logout-all", views.LogoutView.as_view(everywhere=True)),
]
