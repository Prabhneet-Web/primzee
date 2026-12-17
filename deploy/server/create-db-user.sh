#!/bin/sh
# Once, after the database is created: the app's own database user (the app never uses the master user).
# Reads the master password and the app's settings from Parameter Store.
set -eu
. /opt/primzee/.env
/opt/primzee/refresh-env.sh
. /etc/primzee/api.env
master=$(aws ssm get-parameter --region "$AWS_REGION" --name "/primzee/$ENV/db/master_password" --with-decryption \
	--query Parameter.Value --output text)
docker run --rm -i -e PGHOST="$POSTGRES_HOST" -e PGUSER=primzee_master -e PGPASSWORD="$master" -e PGSSLMODE=require \
	-e PGDATABASE="$POSTGRES_DB" public.ecr.aws/docker/library/postgres:16 psql -v ON_ERROR_STOP=1 \
	-v user="$POSTGRES_USER" -v pass="$POSTGRES_PASSWORD" -v db="$POSTGRES_DB" <<'SQL'
SELECT format('CREATE ROLE %I LOGIN PASSWORD %L', :'user', :'pass')
WHERE NOT EXISTS (SELECT FROM pg_roles WHERE rolname = :'user') \gexec
SELECT format('GRANT ALL ON DATABASE %I TO %I', :'db', :'user') \gexec
SELECT format('GRANT ALL ON SCHEMA public TO %I', :'user') \gexec
SQL
