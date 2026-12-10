#!/bin/sh
# Only the api (172.30.0.10) and worker (.11) containers may use the server's AWS role; the website, Caddy and Redis
# can't reach the instance metadata address. Run at boot, after Docker (primzee-imds-block.service).
set -eu
iptables -D DOCKER-USER -s 172.30.0.0/24 -d 169.254.169.254 -j DROP 2>/dev/null || true
iptables -D DOCKER-USER -s 172.30.0.10/31 -d 169.254.169.254 -j ACCEPT 2>/dev/null || true
iptables -I DOCKER-USER -s 172.30.0.0/24 -d 169.254.169.254 -j DROP
iptables -I DOCKER-USER -s 172.30.0.10/31 -d 169.254.169.254 -j ACCEPT
