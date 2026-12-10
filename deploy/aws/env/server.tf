# The one server: Caddy, the website, the API, the worker, the scheduler and Redis in Docker Compose (deploy/server).

data "aws_ssm_parameter" "al2023" {
  name = "/aws/service/ami-amazon-linux-latest/al2023-ami-kernel-default-arm64"
}

resource "aws_instance" "server" {
  ami                    = data.aws_ssm_parameter.al2023.value
  instance_type          = var.instance_type
  subnet_id              = aws_subnet.public[var.zone].id
  vpc_security_group_ids = [aws_security_group.server.id]
  iam_instance_profile   = aws_iam_instance_profile.server.name
  credit_specification { cpu_credits = "unlimited" } # never slowed to 20% at a busy moment; an alarm watches the cost
  metadata_options {
    http_tokens                 = "required"
    http_put_response_hop_limit = 2 # the api and worker containers reach it through Docker's bridge
  }
  root_block_device {
    volume_type = "gp3"
    volume_size = 30
    encrypted   = true
  }
  user_data = templatefile("${path.module}/user-data.sh.tftpl", {
    env           = var.env
    region        = var.region
    registry      = local.registry
    site_host     = var.site_host
    api_host      = var.api_host
    deploy_bucket = aws_s3_bucket.deploy.bucket
    backup_bucket = aws_s3_bucket.backup.bucket
    backup_region = var.backup_region
  })
  tags = { Name = local.name }
  # A newer image or start-up script applies on a deliberate rebuild (`terraform apply -replace=aws_instance.server`).
  lifecycle { ignore_changes = [ami, user_data] }
}

resource "aws_eip" "server" {
  domain   = "vpc"
  instance = aws_instance.server.id
  tags     = { Name = local.name }
}

# The server's role. No access keys on the server; only the api and worker containers can use it (imds-block.sh).
resource "aws_iam_role" "server" {
  name = "${local.name}-server-${var.region}"
  assume_role_policy = jsonencode({
    Version   = "2012-10-17"
    Statement = [{ Effect = "Allow", Action = "sts:AssumeRole", Principal = { Service = "ec2.amazonaws.com" } }]
  })
}

resource "aws_iam_role_policy_attachment" "server" {
  for_each   = toset(["AmazonSSMManagedInstanceCore", "CloudWatchAgentServerPolicy"]) # Session Manager, Run Command; logs, metrics
  role       = aws_iam_role.server.name
  policy_arn = "arn:aws:iam::aws:policy/${each.key}"
}

resource "aws_iam_role_policy" "server" {
  role = aws_iam_role.server.id
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      { Effect = "Allow", Action = "ecr:GetAuthorizationToken", Resource = "*" },
      {
        Effect   = "Allow"
        Action   = ["ecr:BatchGetImage", "ecr:GetDownloadUrlForLayer"]
        Resource = "arn:aws:ecr:${var.region}:${data.aws_caller_identity.me.account_id}:repository/${local.name}-*"
      },
      # Uploads check whether a name exists (ListBucket); the try-on publish deletes old snapshots (DeleteObject).
      { Effect = "Allow", Action = "s3:ListBucket", Resource = [aws_s3_bucket.media.arn, aws_s3_bucket.deploy.arn] },
      { Effect = "Allow", Action = ["s3:GetObject", "s3:PutObject", "s3:DeleteObject"], Resource = "${aws_s3_bucket.media.arn}/*" },
      { Effect = "Allow", Action = "s3:GetObject", Resource = "${aws_s3_bucket.deploy.arn}/*" },
      { Effect = "Allow", Action = "s3:PutObject", Resource = "${aws_s3_bucket.backup.arn}/*" }, # add, never read or delete
      {
        Effect   = "Allow"
        Action   = ["ssm:GetParameter", "ssm:GetParametersByPath"]
        Resource = "arn:aws:ssm:${var.region}:${data.aws_caller_identity.me.account_id}:parameter/primzee/${var.env}/*"
      },
    ]
  })
}

resource "aws_iam_instance_profile" "server" {
  name = aws_iam_role.server.name
  role = aws_iam_role.server.name
}
