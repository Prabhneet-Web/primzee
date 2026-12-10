# Account-wide parts, applied once: GitHub sign-in, image registries, the budget and the email domain.
# Each environment (../env) is applied separately. Steps: deploy/README.md.

terraform {
  required_version = ">= 1.11"
  required_providers {
    aws = { source = "hashicorp/aws", version = "~> 6.0" }
  }
  # bucket comes from `terraform init -backend-config=bucket=...`. State sits in Frankfurt, so a rebuild never
  # depends on Mumbai.
  backend "s3" {
    key          = "account.tfstate"
    region       = "eu-central-1"
    use_lockfile = true
    encrypt      = true
  }
}

provider "aws" {
  region = var.region
  default_tags { tags = { Project = "primzee" } }
}

variable "region" {
  type    = string
  default = "ap-south-1"
}

variable "backup_region" {
  type    = string
  default = "eu-central-1"
}

variable "domain" {
  type    = string
  default = "primzee.com"
}

variable "alarm_email" {
  description = "Who gets budget alerts. Pass as TF_VAR_alarm_email; never commit it."
  type        = string
}

variable "monthly_budget" {
  type    = number
  default = 60
}

data "aws_caller_identity" "me" {}

# GitHub Actions signs in with short-lived tokens; GitHub holds no AWS keys.
resource "aws_iam_openid_connect_provider" "github" {
  url            = "https://token.actions.githubusercontent.com"
  client_id_list = ["sts.amazonaws.com"]
}

# One registry per environment and part; live images are copied to the backup region.
resource "aws_ecr_repository" "app" {
  for_each             = toset([for pair in setproduct(["prod", "staging"], ["api", "web"]) : "primzee-${pair[0]}-${pair[1]}"])
  name                 = each.key
  image_tag_mutability = "MUTABLE" # a re-run release pushes the same commit tag again
  image_scanning_configuration { scan_on_push = true }
}

resource "aws_ecr_lifecycle_policy" "app" {
  for_each   = aws_ecr_repository.app
  repository = each.value.name
  policy = jsonencode({
    rules = [{
      rulePriority = 1
      description  = "Keep the last 20 images"
      selection    = { tagStatus = "any", countType = "imageCountMoreThan", countNumber = 20 }
      action       = { type = "expire" }
    }]
  })
}

resource "aws_ecr_replication_configuration" "backup" {
  replication_configuration {
    rule {
      destination {
        region      = var.backup_region
        registry_id = data.aws_caller_identity.me.account_id
      }
      repository_filter {
        filter      = "primzee-prod-"
        filter_type = "PREFIX_MATCH"
      }
    }
  }
}

# Credits are left out, so they can't hide real spending.
resource "aws_budgets_budget" "monthly" {
  name         = "primzee-monthly"
  budget_type  = "COST"
  limit_amount = tostring(var.monthly_budget)
  limit_unit   = "USD"
  time_unit    = "MONTHLY"
  cost_types {
    include_credit = false
    include_refund = false
  }
  dynamic "notification" {
    for_each = ["ACTUAL", "FORECASTED"]
    content {
      comparison_operator        = "GREATER_THAN"
      threshold                  = 100
      threshold_type             = "PERCENTAGE"
      notification_type          = notification.value
      subscriber_email_addresses = [var.alarm_email]
    }
  }
}

# Sending email from primzee.com (subdomains included). Production access is asked for once (deploy/README.md).
resource "aws_sesv2_email_identity" "domain" {
  email_identity = var.domain
}

output "dns_records" {
  description = "Add these in Cloudflare, DNS only."
  value = concat(
    [for token in aws_sesv2_email_identity.domain.dkim_signing_attributes[0].tokens : {
      type = "CNAME", name = "${token}._domainkey.${var.domain}", value = "${token}.dkim.amazonses.com"
    }],
    [{ type = "TXT", name = "_dmarc.${var.domain}", value = "v=DMARC1; p=none" }],
  )
}
