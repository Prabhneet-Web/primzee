# The apps' settings in Parameter Store, read by deploy/server/refresh-env.sh on every release:
#   /primzee/<env>/api/<NAME>   the API, worker and scheduler
#   /primzee/<env>/web/<NAME>   the website (at run time; its NEXT_PUBLIC_* values are build settings)
# Terraform writes the ones it knows. Secrets from outside (Meta, Google, Apple, the gateway, Sentry) and the signing
# keys are set by hand with deploy/put-param.sh in both regions, so a rebuild in the backup region keeps them and
# every emailed order, reorder and gift card link keeps working. The list is in deploy/README.md.

locals {
  app_env = local.prod ? "production" : "staging" # production also switches the test payment gateway off
  api_settings = {
    DJANGO_DEBUG            = "0"
    APP_ENV                 = local.app_env
    SENTRY_ENVIRONMENT      = local.app_env
    DJANGO_ALLOWED_HOSTS    = var.api_host
    POSTGRES_HOST           = aws_db_instance.main.address
    POSTGRES_PORT           = "5432"
    POSTGRES_DB             = "primzee"
    POSTGRES_USER           = "primzee"
    REDIS_URL               = "redis://redis:6379/0"
    NUM_PROXIES             = "1" # Caddy
    CORS_ALLOWED_ORIGINS    = "https://${var.site_host},https://${var.admin_host}"
    AUTH_COOKIE_DOMAIN      = ".${var.site_host}" # only the readable sign-in hint; tokens stay on the API host
    SITE_URL                = "https://${var.site_host}"
    ADMIN_URL               = "https://${var.admin_host}"
    API_PUBLIC_URL          = "https://${var.api_host}"
    AWS_STORAGE_BUCKET_NAME = aws_s3_bucket.media.bucket
    AWS_S3_REGION_NAME      = var.region
    AWS_S3_CUSTOM_DOMAIN    = var.cdn_host
    WEB_REVALIDATE_URL      = "http://web:3000/api/revalidate"
    VTO_BASE_URL            = "https://${var.tryon_host}"
    EMAIL_BACKEND           = "django.core.mail.backends.smtp.EmailBackend"
    EMAIL_HOST              = "email-smtp.${var.region}.amazonaws.com"
    EMAIL_PORT              = "587"
    EMAIL_USE_TLS           = "1"
  }
}

resource "aws_ssm_parameter" "api" {
  for_each = local.api_settings
  name     = "/primzee/${var.env}/api/${each.key}"
  type     = "String"
  value    = each.value
}

resource "aws_ssm_parameter" "web_api_url" {
  name  = "/primzee/${var.env}/web/API_URL"
  type  = "String"
  value = "https://${var.api_host}" # through Caddy, inside the server
}

# Generated secrets: written once and never kept in Terraform's state.
ephemeral "random_password" "db_app" {
  length  = 32
  special = false
}

ephemeral "random_password" "revalidate" {
  length  = 48
  special = false
}

resource "aws_ssm_parameter" "db_app" {
  name             = "/primzee/${var.env}/api/POSTGRES_PASSWORD"
  type             = "SecureString"
  value_wo         = ephemeral.random_password.db_app.result
  value_wo_version = 1
}

# The API tells the website to refresh with this; both sides hold the same value.
resource "aws_ssm_parameter" "revalidate" {
  for_each         = toset(["api", "web"])
  name             = "/primzee/${var.env}/${each.key}/REVALIDATE_SECRET"
  type             = "SecureString"
  value_wo         = ephemeral.random_password.revalidate.result
  value_wo_version = 1
}
