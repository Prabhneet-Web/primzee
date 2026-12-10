#!/bin/sh
# Releases one part on this server. The GitHub release jobs run it through SSM, after syncing this folder and setup.sh.
#   release.sh api <commit>   new API image: migrate, then restart api, worker and beat
#   release.sh web <commit>   new website image
set -eu
cd /opt/primzee
part=$1 tag=$2
./refresh-env.sh # settings and secrets as they are in Parameter Store now (this is how a secret changes)
key=$(echo "$part" | tr a-z A-Z)_TAG
sed -i "s/^$key=.*/$key=$tag/" .env # kept, so a reboot or a later `up` never goes back to an old image
if [ "$part" = api ]; then
	docker compose pull api
	docker compose run --rm migrate
	docker compose up -d redis caddy api worker beat
else
	docker compose pull web
	docker compose up -d caddy web
fi
# A changed Caddyfile takes effect without dropping connections; retried while a new Caddy container starts.
i=0
until docker compose exec -T caddy caddy reload --config /etc/caddy/Caddyfile; do
	i=$((i + 1)) && [ $i -lt 5 ] && sleep 2 || exit 1
done
docker image prune -af --filter until=168h >/dev/null
