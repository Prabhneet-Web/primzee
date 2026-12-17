# One PRIMZEE environment (prod or staging) in one region: docs/deploy/aws-deployment.md. Steps: deploy/README.md.

terraform {
  required_version = ">= 1.11" # write-only arguments: generated passwords never reach the state
  required_providers {
    aws    = { source = "hashicorp/aws", version = "~> 6.0" }
    random = { source = "hashicorp/random", version = "~> 3.7" }
  }
  # bucket and key come from `terraform init -backend-config=...`: one state per environment and region. State sits
  # in Frankfurt, so a rebuild never depends on Mumbai.
  backend "s3" {
    region       = "eu-central-1"
    use_lockfile = true
    encrypt      = true
  }
}

provider "aws" {
  region = var.region
  default_tags { tags = { Project = "primzee", Env = var.env } }
}

provider "aws" {
  alias  = "backup"
  region = var.backup_region
  default_tags { tags = { Project = "primzee", Env = var.env } }
}

provider "aws" {
  alias  = "us_east_1" # CloudFront certificates and the health check's alarm live here
  region = "us-east-1"
  default_tags { tags = { Project = "primzee", Env = var.env } }
}

variable "env" {
  type = string
  validation {
    condition     = contains(["prod", "staging"], var.env)
    error_message = "env is prod or staging."
  }
}

variable "region" {
  type    = string
  default = "ap-south-1"
}

variable "backup_region" {
  type    = string
  default = "eu-central-1"
}

variable "zone" {
  description = "Which of the region's first two zones holds the server and the database (0 or 1)."
  type        = number
  default     = 0
}

variable "site_host" { type = string }
variable "api_host" { type = string }
variable "cdn_host" { type = string }
variable "admin_host" { type = string }
variable "tryon_host" { type = string }

variable "instance_type" {
  type    = string
  default = "t4g.medium"
}

variable "db_class" {
  type    = string
  default = "db.t4g.micro"
}

variable "backup_lock_days" {
  description = "Object Lock on the database copies; 0 for staging, so it can be destroyed the same day."
  type        = number
  default     = 14
}

variable "github_repo" {
  type    = string
  default = "Prabhneet-Web/primzee"
}

variable "github_environment" {
  description = "The GitHub environment whose release jobs may deploy here."
  type        = string
}

variable "alarm_email" {
  description = "Who gets alarms. Pass as TF_VAR_alarm_email; never commit it."
  type        = string
}

data "aws_caller_identity" "me" {}

data "aws_availability_zones" "all" {
  state = "available"
}

locals {
  name = "primzee-${var.env}"
  # S3 and IAM names are global: region and account in them let a rebuild in another region sit beside this one.
  suffix   = "${var.region}-${data.aws_caller_identity.me.account_id}"
  prod     = var.env == "prod"
  azs      = slice(data.aws_availability_zones.all.names, 0, 2)
  registry = "${data.aws_caller_identity.me.account_id}.dkr.ecr.${var.region}.amazonaws.com"
}

output "dns_records" {
  description = "Add these in Cloudflare, DNS only, TTL 60 s."
  value = concat(
    [for host in [var.site_host, "www.${var.site_host}", var.api_host] : { type = "A", name = host, value = aws_eip.server.public_ip }],
    [
      { type = "CNAME", name = var.cdn_host, value = aws_cloudfront_distribution.cdn.domain_name },
      { type = "CNAME", name = var.admin_host, value = aws_cloudfront_distribution.admin.domain_name },
    ],
  )
}

output "certificate_records" {
  description = "Add these in Cloudflare first (DNS only): CloudFront's certificate waits for them."
  value = [for o in aws_acm_certificate.edge.domain_validation_options : {
    type = o.resource_record_type, name = trimsuffix(o.resource_record_name, "."), value = trimsuffix(o.resource_record_value, ".")
  }]
}

output "github_variables" {
  description = "Variables for the GitHub environment (deploy/README.md sets them)."
  value = {
    ENV                   = var.env
    AWS_REGION            = var.region
    AWS_ROLE_ARN          = aws_iam_role.github.arn
    INSTANCE_ID           = aws_instance.server.id
    DEPLOY_BUCKET         = aws_s3_bucket.deploy.bucket
    ADMIN_BUCKET          = aws_s3_bucket.admin.bucket
    ADMIN_DISTRIBUTION_ID = aws_cloudfront_distribution.admin.id
    SITE_URL              = "https://${var.site_host}"
    API_URL               = "https://${var.api_host}"
    VTO_URL               = "https://${var.tryon_host}"
  }
}
