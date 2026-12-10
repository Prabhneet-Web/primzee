# Logs, alarms and the uptime check (docs § 12). Alarms email `alarm_email`; confirm the email AWS sends first.
# Until the first release, the heartbeat and backup alarms fire: nothing is running yet.

resource "aws_cloudwatch_log_group" "app" {
  name              = "/primzee/${var.env}" # every container's log, one stream each (deploy/server/compose.yml)
  retention_in_days = 30
}

resource "aws_sns_topic" "alarms" {
  name = "${local.name}-alarms"
}

resource "aws_sns_topic_subscription" "alarms" {
  topic_arn = aws_sns_topic.alarms.arn
  protocol  = "email"
  endpoint  = var.alarm_email
}

# The worker logs every run of "expire unpaid orders" (once a minute). Its absence covers the worker, the scheduler,
# Redis and the database in one alarm.
resource "aws_cloudwatch_log_metric_filter" "heartbeat" {
  name           = "${local.name}-heartbeat"
  log_group_name = aws_cloudwatch_log_group.app.name
  pattern        = "\"expire_unpaid_orders\" \"succeeded\""
  metric_transformation {
    namespace = "PRIMZEE/${var.env}"
    name      = "Heartbeat"
    value     = "1"
  }
}

locals {
  server = { InstanceId = aws_instance.server.id }
  db     = { DBInstanceIdentifier = aws_db_instance.main.identifier }
  alarms = {
    server-system-check = {
      namespace = "AWS/EC2", metric = "StatusCheckFailed_System", dims = local.server, stat = "Maximum", period = 60, periods = 2
      op        = "GreaterThanThreshold", threshold = 0, missing = "missing"
      actions   = ["arn:aws:automate:${var.region}:ec2:recover"] # moves the server onto new hardware
    }
    server-instance-check = {
      namespace = "AWS/EC2", metric = "StatusCheckFailed_Instance", dims = local.server, stat = "Maximum", period = 60, periods = 3
      op        = "GreaterThanThreshold", threshold = 0, missing = "missing", actions = ["arn:aws:automate:${var.region}:ec2:reboot"]
    }
    server-cpu-charges = {
      namespace = "AWS/EC2", metric = "CPUSurplusCreditsCharged", dims = local.server, stat = "Maximum", period = 3600, periods = 1
      op        = "GreaterThanThreshold", threshold = 0, missing = "notBreaching", actions = []
    }
    server-disk = {
      namespace = "PRIMZEE", metric = "disk_used_percent", dims = local.server, stat = "Maximum", period = 300, periods = 2
      op        = "GreaterThanThreshold", threshold = 80, missing = "missing", actions = []
    }
    server-memory = {
      namespace = "PRIMZEE", metric = "mem_used_percent", dims = local.server, stat = "Maximum", period = 300, periods = 2
      op        = "GreaterThanThreshold", threshold = 90, missing = "missing", actions = []
    }
    db-cpu-charges = {
      namespace = "AWS/RDS", metric = "CPUSurplusCreditsCharged", dims = local.db, stat = "Maximum", period = 3600, periods = 1
      op        = "GreaterThanThreshold", threshold = 0, missing = "notBreaching", actions = []
    }
    db-storage = {
      namespace = "AWS/RDS", metric = "FreeStorageSpace", dims = local.db, stat = "Minimum", period = 300, periods = 1
      op        = "LessThanThreshold", threshold = 2e9, missing = "missing", actions = []
    }
    heartbeat = {
      namespace = "PRIMZEE/${var.env}", metric = "Heartbeat", dims = {}, stat = "Sum", period = 300, periods = 2
      op        = "LessThanThreshold", threshold = 1, missing = "breaching", actions = []
    }
    backup = {
      namespace = "PRIMZEE/${var.env}", metric = "BackupSucceeded", dims = {}, stat = "Sum", period = 3600, periods = 2
      op        = "LessThanThreshold", threshold = 1, missing = "breaching", actions = []
    }
  }
}

resource "aws_cloudwatch_metric_alarm" "main" {
  for_each            = local.alarms
  alarm_name          = "${local.name}-${each.key}"
  namespace           = each.value.namespace
  metric_name         = each.value.metric
  dimensions          = each.value.dims
  statistic           = each.value.stat
  period              = each.value.period
  evaluation_periods  = each.value.periods
  comparison_operator = each.value.op
  threshold           = each.value.threshold
  treat_missing_data  = each.value.missing
  alarm_actions       = concat(each.value.actions, [aws_sns_topic.alarms.arn])
  ok_actions          = [aws_sns_topic.alarms.arn]
}

# Uptime over HTTPS: a plain HTTP check would pass on Caddy's redirect with the API down. Its metric and alarm live
# in us-east-1.
resource "aws_route53_health_check" "api" {
  type              = "HTTPS"
  fqdn              = var.api_host
  port              = 443
  resource_path     = "/api/v1/health"
  request_interval  = 30
  failure_threshold = 3
  tags              = { Name = "${local.name}-api" }
}

resource "aws_sns_topic" "alarms_us_east_1" {
  provider = aws.us_east_1
  name     = "${local.name}-alarms"
}

resource "aws_sns_topic_subscription" "alarms_us_east_1" {
  provider  = aws.us_east_1
  topic_arn = aws_sns_topic.alarms_us_east_1.arn
  protocol  = "email"
  endpoint  = var.alarm_email
}

resource "aws_cloudwatch_metric_alarm" "health_check" {
  provider            = aws.us_east_1
  alarm_name          = "${local.name}-api-health-check"
  namespace           = "AWS/Route53"
  metric_name         = "HealthCheckStatus"
  dimensions          = { HealthCheckId = aws_route53_health_check.api.id }
  statistic           = "Minimum"
  period              = 60
  evaluation_periods  = 2
  comparison_operator = "LessThanThreshold"
  threshold           = 1
  treat_missing_data  = "breaching"
  alarm_actions       = [aws_sns_topic.alarms_us_east_1.arn]
  ok_actions          = [aws_sns_topic.alarms_us_east_1.arn]
}
