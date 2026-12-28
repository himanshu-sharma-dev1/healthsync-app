#!/usr/bin/env bash
# Force both Chromium peers through a disposable private TURN relay.
# No relay ports are published and no call uses the running clinic database.
set -euo pipefail
cd "$(dirname "$0")/.."
ip() { docker inspect "$1" --format '{{range .NetworkSettings.Networks}}{{.IPAddress}}{{end}}'; }
export TEST_MONGO="${TEST_MONGO:-mongodb://$(ip "$(docker compose ps -q db)"):27017}"
export TEST_ASSISTANT="${TEST_ASSISTANT:-http://$(ip "$(docker compose ps -q assistant)"):8000}"
export TEST_SMTP="${TEST_SMTP:-$(ip "$(docker compose ps -q mail)")}"
image=coturn/coturn@sha256:71c3c990283385567f11794ee692e3a47b66fd9b0bb39e42afbe776e331dd888
name="healthsync-test-$(openssl rand -hex 8)"
network=$(docker network create --internal "$name")
relay=''
cleanup() {
  if [ -n "$relay" ]; then
    docker container stop -t 2 "$relay" >/dev/null
    docker container remove --volumes "$relay" >/dev/null
  fi
  docker network remove "$network" >/dev/null
}
trap cleanup EXIT
secret=$(openssl rand -hex 16)
relay=$(docker run --detach --network "$name" --name "$name" "$image" -n --no-cli \
  --no-tls --no-dtls --lt-cred-mech --realm=clinic.example.test --user="tester:$secret" \
  --min-port=50000 --max-port=50100 --log-file=stdout --simple-log)
TEST_ICE_SERVERS=$(printf '[{"urls":"turn:%s:3478","username":"tester","credential":"%s"}]' "$(ip "$relay")" "$secret")
export TEST_ICE_SERVERS TEST_FORCE_RELAY=1
(cd server && node test/browser.js clinic.spec.ts)
