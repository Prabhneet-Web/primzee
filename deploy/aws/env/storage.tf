# Buckets. All private: CloudFront reads media and admin through Origin Access Control.
#   media    uploads (admin media library, try-on snapshots), copied to the backup region within seconds
#   backup   hourly database copies in the backup region, under Object Lock
#   admin    the admin's built files
#   deploy   deploy/server, synced by every release and pulled by the server

resource "aws_s3_bucket" "media" {
  bucket        = "${local.name}-media-${local.suffix}"
  force_destroy = !local.prod
}

resource "aws_s3_bucket" "media_copy" {
  provider      = aws.backup
  bucket        = "${local.name}-media-${var.backup_region}-${data.aws_caller_identity.me.account_id}"
  force_destroy = !local.prod
}

resource "aws_s3_bucket" "backup" {
  provider            = aws.backup
  bucket              = "${local.name}-backup-${var.backup_region}-${data.aws_caller_identity.me.account_id}"
  object_lock_enabled = var.backup_lock_days > 0
  force_destroy       = var.backup_lock_days == 0
}

resource "aws_s3_bucket" "admin" {
  bucket        = "${local.name}-admin-${local.suffix}"
  force_destroy = true # rebuilt by every admin release
}

resource "aws_s3_bucket" "deploy" {
  bucket        = "${local.name}-deploy-${local.suffix}"
  force_destroy = true # a copy of deploy/server
}

resource "aws_s3_bucket_public_access_block" "main" {
  for_each                = { media = aws_s3_bucket.media.id, admin = aws_s3_bucket.admin.id, deploy = aws_s3_bucket.deploy.id }
  bucket                  = each.value
  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}

resource "aws_s3_bucket_public_access_block" "backup_region" {
  provider                = aws.backup
  for_each                = { copy = aws_s3_bucket.media_copy.id, backup = aws_s3_bucket.backup.id }
  bucket                  = each.value
  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}

# Media: versions kept 30 days after a change or delete, in both regions.
resource "aws_s3_bucket_versioning" "media" {
  bucket = aws_s3_bucket.media.id
  versioning_configuration { status = "Enabled" }
}

resource "aws_s3_bucket_versioning" "media_copy" {
  provider = aws.backup
  bucket   = aws_s3_bucket.media_copy.id
  versioning_configuration { status = "Enabled" }
}

resource "aws_s3_bucket_lifecycle_configuration" "media" {
  bucket = aws_s3_bucket.media.id
  rule {
    id     = "old-versions"
    status = "Enabled"
    filter {}
    noncurrent_version_expiration { noncurrent_days = 30 }
    abort_incomplete_multipart_upload { days_after_initiation = 7 }
  }
}

resource "aws_s3_bucket_lifecycle_configuration" "media_copy" {
  provider = aws.backup
  bucket   = aws_s3_bucket.media_copy.id
  rule {
    id     = "old-versions"
    status = "Enabled"
    filter {}
    noncurrent_version_expiration { noncurrent_days = 30 }
  }
}

resource "aws_iam_role" "replication" {
  name = "${local.name}-media-copy-${var.region}"
  assume_role_policy = jsonencode({
    Version   = "2012-10-17"
    Statement = [{ Effect = "Allow", Action = "sts:AssumeRole", Principal = { Service = "s3.amazonaws.com" } }]
  })
}

resource "aws_iam_role_policy" "replication" {
  role = aws_iam_role.replication.id
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      { Effect = "Allow", Action = ["s3:GetReplicationConfiguration", "s3:ListBucket"], Resource = aws_s3_bucket.media.arn },
      {
        Effect   = "Allow"
        Action   = ["s3:GetObjectVersionForReplication", "s3:GetObjectVersionAcl", "s3:GetObjectVersionTagging"]
        Resource = "${aws_s3_bucket.media.arn}/*"
      },
      {
        Effect   = "Allow"
        Action   = ["s3:ReplicateObject", "s3:ReplicateDelete", "s3:ReplicateTags"]
        Resource = "${aws_s3_bucket.media_copy.arn}/*"
      },
    ]
  })
}

resource "aws_s3_bucket_replication_configuration" "media" {
  depends_on = [aws_s3_bucket_versioning.media, aws_s3_bucket_versioning.media_copy]
  bucket     = aws_s3_bucket.media.id
  role       = aws_iam_role.replication.arn
  rule {
    id     = "to-backup-region"
    status = "Enabled"
    filter {}
    delete_marker_replication { status = "Enabled" }
    destination { bucket = aws_s3_bucket.media_copy.arn }
  }
}

# Database copies: hourly kept 14 days, the 02:00 Doha copy 90 days. Object Lock (compliance) keeps each one for
# backup_lock_days, even from someone holding the account's keys.
resource "aws_s3_bucket_versioning" "backup" {
  provider = aws.backup
  bucket   = aws_s3_bucket.backup.id
  versioning_configuration { status = "Enabled" }
}

resource "aws_s3_bucket_object_lock_configuration" "backup" {
  count    = var.backup_lock_days > 0 ? 1 : 0
  provider = aws.backup
  bucket   = aws_s3_bucket.backup.id
  rule {
    default_retention {
      mode = "COMPLIANCE"
      days = var.backup_lock_days
    }
  }
}

resource "aws_s3_bucket_lifecycle_configuration" "backup" {
  provider = aws.backup
  bucket   = aws_s3_bucket.backup.id
  dynamic "rule" {
    for_each = { hourly = 14, daily = 90 }
    content {
      id     = rule.key
      status = "Enabled"
      filter { prefix = "${rule.key}/" }
      expiration { days = rule.value }
      noncurrent_version_expiration { noncurrent_days = 1 }
      abort_incomplete_multipart_upload { days_after_initiation = 1 }
    }
  }
}

# CloudFront may read media and admin files; nobody else may read them directly.
resource "aws_s3_bucket_policy" "cloudfront" {
  for_each = {
    media = { bucket = aws_s3_bucket.media, distribution = aws_cloudfront_distribution.cdn.arn }
    admin = { bucket = aws_s3_bucket.admin, distribution = aws_cloudfront_distribution.admin.arn }
  }
  bucket = each.value.bucket.id
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect    = "Allow"
      Principal = { Service = "cloudfront.amazonaws.com" }
      Action    = "s3:GetObject"
      Resource  = "${each.value.bucket.arn}/*"
      Condition = { StringEquals = { "AWS:SourceArn" = each.value.distribution } }
    }]
  })
}
