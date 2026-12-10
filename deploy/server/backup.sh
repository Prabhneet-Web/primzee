#!/bin/sh
# Hourly database copy to the backup bucket in the other region (docs § 9). The 02:00 Doha copy also goes to daily/.
# Object Lock keeps every copy for 14 days; lifecycle rules delete hourly/ after 14 days and daily/ after 90.
set -eu
. /opt/primzee/.env
. /etc/primzee/api.env
stamp=$(date -u +%Y-%m-%dT%H%MZ)
file=$(mktemp /var/tmp/primzee-XXXXXX.dump)
trap 'rm -f "$file"' EXIT
docker run --rm -e PGHOST="$POSTGRES_HOST" -e PGPORT="${POSTGRES_PORT:-5432}" -e PGUSER="$POSTGRES_USER" \
	-e PGPASSWORD="$POSTGRES_PASSWORD" -e PGSSLMODE=require public.ecr.aws/docker/library/postgres:16 pg_dump -Fc "$POSTGRES_DB" >"$file"
aws s3 cp "$file" "s3://$BACKUP_BUCKET/hourly/$stamp.dump" --region "$BACKUP_REGION" --only-show-errors
if [ "$(TZ=Asia/Qatar date +%H)" = 02 ]; then
	aws s3 cp "$file" "s3://$BACKUP_BUCKET/daily/$stamp.dump" --region "$BACKUP_REGION" --only-show-errors
fi
# The "no backup for 2 hours" alarm watches this.
aws cloudwatch put-metric-data --region "$AWS_REGION" --namespace "PRIMZEE/$ENV" --metric-name BackupSucceeded --value 1
