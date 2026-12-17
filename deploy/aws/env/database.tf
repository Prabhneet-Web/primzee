# Orders, payments, the wallet and the books: managed PostgreSQL, restorable to any minute of the last 14 days.

ephemeral "random_password" "db_master" {
  length  = 32
  special = false
}

resource "aws_db_subnet_group" "main" {
  name       = local.name
  subnet_ids = aws_subnet.private[*].id
}

resource "aws_db_instance" "main" {
  identifier                 = local.name
  engine                     = "postgres"
  engine_version             = "16"
  instance_class             = var.db_class
  allocated_storage          = 20
  max_allocated_storage      = 100
  storage_type               = "gp3"
  storage_encrypted          = true
  db_name                    = "primzee"
  username                   = "primzee_master"
  password_wo                = ephemeral.random_password.db_master.result
  password_wo_version        = 1
  db_subnet_group_name       = aws_db_subnet_group.main.name
  vpc_security_group_ids     = [aws_security_group.db.id]
  availability_zone          = local.azs[var.zone]
  publicly_accessible        = false
  multi_az                   = false
  backup_retention_period    = local.prod ? 14 : 1
  backup_window              = "21:30-22:00"         # 00:30 Doha
  maintenance_window         = "sun:01:00-sun:02:00" # 04:00 Doha
  auto_minor_version_upgrade = true
  copy_tags_to_snapshot      = true
  deletion_protection        = local.prod
  skip_final_snapshot        = !local.prod
  final_snapshot_identifier  = local.prod ? "${local.name}-final" : null
}

# Read once by deploy/server/create-db-user.sh. Replaced together with the database, so the two always match.
resource "aws_ssm_parameter" "db_master" {
  name             = "/primzee/${var.env}/db/master_password"
  type             = "SecureString"
  value_wo         = ephemeral.random_password.db_master.result
  value_wo_version = 1
  lifecycle { replace_triggered_by = [aws_db_instance.main.id] }
}
