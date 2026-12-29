#!/usr/bin/env bash
set -eu
cd "$(dirname "$0")/.."
ip() { docker inspect "$(docker compose ps -q "$1")" --format '{{range .NetworkSettings.Networks}}{{.IPAddress}}{{end}}'; }
export TEST_MONGO="${TEST_MONGO:-mongodb://$(ip db):27017}"
export TEST_ASSISTANT="${TEST_ASSISTANT:-http://$(ip assistant):8000}"
(cd ai-service && python3 -m unittest)
export TEST_SMTP="${TEST_SMTP:-$(ip mail)}"
(cd server && npm run test:clinic)
(cd client && npm test && npm run build)
(
  cd server
  node test/browser.js --jest
  # Each shard gets a fresh clinic and database. All test users share one
  # loopback address, so keep the normal sign-in limit in place on each run.
  for shard in 1 2 3; do
    node test/browser.js --shard="$shard/3" --output="test-results/clinic-$shard"
  done
  node test/browser.js --practice
)
