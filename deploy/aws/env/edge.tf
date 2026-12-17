# CloudFront for images (cdn host) and the admin (admin host). Choose the flat-rate Free plan for both in the console
# after the first apply (deploy/README.md): it can't be chosen from Terraform.

resource "aws_acm_certificate" "edge" {
  provider                  = aws.us_east_1
  domain_name               = var.cdn_host
  subject_alternative_names = [var.admin_host]
  validation_method         = "DNS"
  lifecycle { create_before_destroy = true }
}

# Waits until the validation records from `dns_records` are in Cloudflare.
resource "aws_acm_certificate_validation" "edge" {
  provider        = aws.us_east_1
  certificate_arn = aws_acm_certificate.edge.arn
}

resource "aws_cloudfront_origin_access_control" "s3" {
  name                              = "${local.name}-${var.region}"
  origin_access_control_origin_type = "s3"
  signing_behavior                  = "always"
  signing_protocol                  = "sigv4"
}

data "aws_cloudfront_cache_policy" "optimized" {
  name = "Managed-CachingOptimized"
}

data "aws_cloudfront_response_headers_policy" "cors" {
  name = "Managed-SimpleCORS"
}

resource "aws_cloudfront_distribution" "cdn" {
  comment         = "${local.name} images"
  enabled         = true
  is_ipv6_enabled = true
  http_version    = "http2and3"
  aliases         = [var.cdn_host]
  origin {
    origin_id                = "media"
    domain_name              = aws_s3_bucket.media.bucket_regional_domain_name
    origin_access_control_id = aws_cloudfront_origin_access_control.s3.id
  }
  default_cache_behavior {
    target_origin_id           = "media"
    viewer_protocol_policy     = "redirect-to-https"
    allowed_methods            = ["GET", "HEAD", "OPTIONS"]
    cached_methods             = ["GET", "HEAD"]
    compress                   = true
    cache_policy_id            = data.aws_cloudfront_cache_policy.optimized.id
    response_headers_policy_id = data.aws_cloudfront_response_headers_policy.cors.id # the try-on draws lens textures from here
  }
  restrictions {
    geo_restriction { restriction_type = "none" }
  }
  viewer_certificate {
    acm_certificate_arn      = aws_acm_certificate_validation.edge.certificate_arn
    ssl_support_method       = "sni-only"
    minimum_protocol_version = "TLSv1.2_2021"
  }
}

# The admin's security headers: they can only be set where it's hosted (pre-launch security items).
resource "aws_cloudfront_response_headers_policy" "admin" {
  name = "${local.name}-admin-${var.region}"
  security_headers_config {
    strict_transport_security {
      access_control_max_age_sec = 31536000
      include_subdomains         = true
      override                   = true
    }
    content_type_options { override = true }
    frame_options {
      frame_option = "DENY"
      override     = true
    }
    referrer_policy {
      referrer_policy = "strict-origin-when-cross-origin"
      override        = true
    }
    content_security_policy {
      override = true
      content_security_policy = join("; ", [
        "default-src 'self'",
        "script-src 'self'",
        "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com", # Ant Design writes its styles at run time
        "font-src 'self' https://fonts.gstatic.com",
        "img-src 'self' data: blob: https://${var.cdn_host} https://${var.tryon_host}",
        "frame-src blob:", # a prescription PDF, opened from the API, shows in a frame
        "connect-src 'self' https://${var.api_host} https://${var.tryon_host}", # Try-on page: the version live, its pictures
        "object-src 'none'",
        "base-uri 'self'",
        "form-action 'self'",
        "frame-ancestors 'none'",
      ])
    }
  }
}

resource "aws_cloudfront_distribution" "admin" {
  comment             = "${local.name} admin"
  enabled             = true
  is_ipv6_enabled     = true
  http_version        = "http2and3"
  aliases             = [var.admin_host]
  default_root_object = "index.html"
  origin {
    origin_id                = "admin"
    domain_name              = aws_s3_bucket.admin.bucket_regional_domain_name
    origin_access_control_id = aws_cloudfront_origin_access_control.s3.id
  }
  default_cache_behavior {
    target_origin_id           = "admin"
    viewer_protocol_policy     = "redirect-to-https"
    allowed_methods            = ["GET", "HEAD"]
    cached_methods             = ["GET", "HEAD"]
    compress                   = true
    cache_policy_id            = data.aws_cloudfront_cache_policy.optimized.id
    response_headers_policy_id = aws_cloudfront_response_headers_policy.admin.id
  }
  # The admin's own pages (/orders/123) aren't files: S3 answers 403, and the app's index.html takes over.
  dynamic "custom_error_response" {
    for_each = [403, 404]
    content {
      error_code            = custom_error_response.value
      response_code         = 200
      response_page_path    = "/index.html"
      error_caching_min_ttl = 10
    }
  }
  restrictions {
    geo_restriction { restriction_type = "none" }
  }
  viewer_certificate {
    acm_certificate_arn      = aws_acm_certificate_validation.edge.certificate_arn
    ssl_support_method       = "sni-only"
    minimum_protocol_version = "TLSv1.2_2021"
  }
}
