#!/usr/bin/env bash
# Exercise the app against a fresh synthetic database, then check its actual exports.
set -euo pipefail
: "${FHIR_VALIDATOR:?Set FHIR_VALIDATOR to the absolute path of HL7 validator_cli.jar}"
cd "$(dirname "$0")/.."
if [ -z "${TEST_MONGO:-}" ]; then
  host=$(docker inspect "$(docker compose ps -q db)" --format '{{range .NetworkSettings.Networks}}{{.IPAddress}}{{end}}')
  export TEST_MONGO="mongodb://$host:27017"
fi
export FHIR_FIXTURE_DIR
FHIR_FIXTURE_DIR=$(mktemp -d)
trap 'rm -rf -- "$FHIR_FIXTURE_DIR"' EXIT
(cd server && node --test test/exchange.integration.js)
cd "$FHIR_FIXTURE_DIR"
# With local packages installed this does not need a terminology server.
java -XX:ActiveProcessorCount=2 -Xmx1152m -jar "$FHIR_VALIDATOR" -version 4.0.1 -ig 'ndhm.in#6.5.0' -tx n/a \
  OPConsultRecord.json PrescriptionRecord.json DiagnosticReportRecord.json -output outcomes.json
node --input-type=module <<'NODE'
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const {entry} = JSON.parse(readFileSync('outcomes.json', 'utf8'));
assert.equal(entry.length, 3);
let failures = 0;
for (const {resource} of entry) {
  assert.equal(resource.resourceType, 'OperationOutcome');
  for (const issue of resource.issue) {
    if (issue.severity === 'information') continue;
    console.warn(issue.severity, issue.expression, issue.diagnostics || issue.details?.text);
    failures++;
  }
}
assert.equal(failures, 0, 'Review FHIR validation warnings and errors');
console.log('3 FHIR R4 documents passed the offline profile checks.');
NODE
