#!/bin/sh
# Sets one hand-set setting in both regions, so a rebuild in the backup region keeps it (deploy/README.md).
#   deploy/put-param.sh <env> <api|web> <NAME>            asks for the value without showing it
#   deploy/put-param.sh <env> <api|web> <NAME> -          reads the value from standard input
# Then release that part: the server reads its settings on every release.
set -eu
env=$1 app=$2 name=$3
if [ "${4:-}" = - ]; then
	value=$(cat)
else
	printf '%s: ' "$name" >&2
	stty -echo && trap 'stty echo' EXIT && read -r value && stty echo && echo >&2
fi
[ -n "$value" ] || { echo "empty value" >&2; exit 1; }
for region in "${PRIMZEE_REGION:-ap-south-1}" "${PRIMZEE_BACKUP_REGION:-eu-central-1}"; do
	aws ssm put-parameter --region "$region" --name "/primzee/$env/$app/$name" --type SecureString --overwrite \
		--value "$value" >/dev/null
	echo "set /primzee/$env/$app/$name in $region" >&2
done
