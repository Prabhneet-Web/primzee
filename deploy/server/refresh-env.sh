#!/bin/sh
# Writes /etc/primzee/{api,web}.env from Parameter Store: /primzee/<env>/api/<NAME> and /primzee/<env>/web/<NAME>.
# Values are single-quoted, so Compose and `.` read them as they are ($ and # included): one line, no single quote.
set -eu
. /opt/primzee/.env
umask 077
mkdir -p /etc/primzee
for app in api web; do
	aws ssm get-parameters-by-path --region "$AWS_REGION" --path "/primzee/$ENV/$app/" --with-decryption \
		--query 'Parameters[].[Name,Value]' --output text |
		awk -F '\t' -v q="'" '
			NF != 2 || $1 !~ /^\/primzee\// || index($2, q) { print "unusable value (one line, no single quote): " $1 >"/dev/stderr"; bad = 1; next }
			{ n = $1; sub(/.*\//, "", n); print n "=" q $2 q }
			END { exit bad }' >"/etc/primzee/$app.env.new"
	[ -s "/etc/primzee/$app.env.new" ] || { echo "no settings under /primzee/$ENV/$app/" >&2; exit 1; }
	mv "/etc/primzee/$app.env.new" "/etc/primzee/$app.env"
done
