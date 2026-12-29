#!/usr/bin/env bash
set -eu
cd "$(dirname "$0")/.."
umask 077
mkdir -p .clinic/tls .clinic/ai .clinic/private
# The private parent stays accessible only to the operator on the host.
chmod 700 .clinic
chmod 755 .clinic/ai .clinic/private
if [ ! -e .clinic/private/accounts.json ]; then
  python3 - <<'PY'
import json, secrets
names = 'maya aditi ishaan leela anika dev farah kunal meera nikhil rhea samar tara vikram kavya neel'.split()
with open('.clinic/private/accounts.json', 'x') as f:
    json.dump({name: secrets.token_urlsafe(18) for name in names}, f)
PY
  chmod 444 .clinic/private/accounts.json
fi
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
build=(--build)
if [ "${1:-}" = "--no-build" ]; then
  build=(--no-build --pull never)
fi
docker compose -f compose.yaml -f compose.domain.yaml up -d "${build[@]}" --wait
docker compose -f compose.yaml -f compose.domain.yaml exec -T gateway nginx -t
docker compose -f compose.yaml -f compose.domain.yaml exec -T gateway nginx -s reload
