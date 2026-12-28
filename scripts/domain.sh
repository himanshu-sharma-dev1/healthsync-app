#!/usr/bin/env bash
set -eu
cd "$(dirname "$0")/.."
umask 077
mkdir -p .clinic/tls
if [ ! -f .clinic/code ]; then
  openssl rand -hex 12 > .clinic/code
  # Readable by the unprivileged container UID. Parent stays private on host.
  chmod 444 .clinic/code
fi
if [ ! -e .clinic/tls/chain.pem ] && [ ! -e .clinic/tls/key.pem ]; then
  echo "No certificate supplied. Generating a temporary self-signed certificate for iktaratech.com."
  openssl req -x509 -nodes -newkey rsa:2048 -days 30 -subj /CN=iktaratech.com \
    -addext 'subjectAltName=DNS:iktaratech.com' -addext 'basicConstraints=critical,CA:FALSE' \
    -keyout .clinic/tls/key.pem -out .clinic/tls/chain.pem 2>/dev/null
fi
openssl x509 -in .clinic/tls/chain.pem -noout -enddate -fingerprint -sha256
docker compose -f compose.yaml -f compose.domain.yaml up -d --build --wait
