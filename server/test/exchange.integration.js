import { before, after, test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import mongoose from 'mongoose';
import request from 'supertest';
import { createClinic } from '../src/clinic/app.js';
import { Visit } from '../src/clinic/visits.js';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';

let api, clinic, patient, doctor, physician, visiting, admin, lab, other, path, original, sample;
const dbName = 'clinic_exchange_' + randomUUID().replaceAll('-', '');
async function login(role, index = 0) {
  const {
    body: { token, user },
  } = await api.post('/api/auth/demo').send({ role, index }).expect(200);
  return { headers: { Authorization: 'Bearer ' + token }, id: user.id };
}
const get = (actor, path) => api.get('/api/' + path).set(actor.headers);
const post = (actor, path, body = {}) =>
  api
    .post('/api/' + path)
    .set(actor.headers)
    .send(body);
before(async () => {
  assert.ok(process.env.TEST_MONGO);
  await mongoose.connect(process.env.TEST_MONGO, { dbName });
  clinic = await createClinic({ sandbox: true, sampleVisits: true });
  await new Promise((resolve) => clinic.server.listen(0, '127.0.0.1', resolve));
  api = request(clinic.server);
  [patient, doctor, physician, visiting, admin, lab, other] = await Promise.all([
    login('patient'),
    login('doctor'),
    login('doctor', 1),
    login('doctor', 3),
    login('admin'),
    login('lab'),
    login('patient', 1),
  ]);
  sample = await Visit.findOne({ requestId: 'sample:review' });
  original = sample.records.at(-1);
  path = 'exchange/' + sample.id;
});
after(async () => {
  if (clinic) await clinic.close();
  if (mongoose.connection.name === dbName) await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
});
test('FHIR document bundles contain signed data, local identifiers and complete internal links for all three ABDM profiles', async () => {
  const info = (await get(patient, path).expect(200)).body;
  assert.equal(info.documents.length, 3);
  assert.equal(info.grants.length, 0);
  assert.ok(info.recipients.some((r) => r.id === physician.id));
  assert.ok(!info.recipients.some((r) => r.id === visiting.id));
  const refOnly = new Set(['Patient', 'Practitioner', 'Composition', 'Encounter']);
  for (const doc of info.documents) {
    const file = path + '/documents/' + doc.key;
    for (const person of [admin, lab]) await get(person, file).expect(403);
    for (const person of [other, physician]) await get(person, file).expect(404);
    const response = await get(patient, file).expect(200);
    assert.match(response.headers['content-type'], /application\/fhir\+json/);
    const value = response.body;
    assert.equal(value.resourceType, 'Bundle');
    assert.equal(value.type, 'document');
    assert.equal(value.meta.profile[0], 'https://nrces.in/ndhm/fhir/r4/StructureDefinition/DocumentBundle');
    const resources = value.entry.map((e) => e.resource);
    const composition = resources[0];
    assert.equal(composition.resourceType, 'Composition');
    assert.equal(composition.status, 'final');
    assert.equal(composition.meta.profile[0].split('/').at(-1), doc.kind);
    const ids = new Set(value.entry.map((e) => e.fullUrl));
    assert.equal(ids.size, resources.length);
    for (const entry of value.entry) assert.equal(entry.fullUrl, 'urn:uuid:' + entry.resource.id);
    const str = JSON.stringify(value);
    assert.doesNotMatch(
      str,
      /patient\.example|@|paymentStatus|receipt|transcript|requestId|session|clinicDemo|appointmentId|password/i,
    );
    for (const x of [sample.id, patient.id, doctor.id]) assert.ok(!str.includes(x));
    assert.ok(str.includes('Maya Shah'));
    for (const match of str.matchAll(/"reference":"([^"]+)"/g)) assert.ok(ids.has(match[1]));
    const copy = await get(doctor, file).expect(200);
    assert.deepEqual(copy.body, value);
    if (doc.kind === 'OPConsultRecord') {
      assert.ok(str.includes(original.summary));
      assert.ok(str.includes(original.instructions));
      assert.ok(resources.some((r) => r.resourceType === 'Encounter'));
    } else if (doc.kind === 'PrescriptionRecord') {
      assert.deepEqual(
        resources.filter((r) => !refOnly.has(r.resourceType)).map((r) => r.resourceType),
        ['MedicationRequest'],
      );
      const rx = resources.find((r) => r.resourceType === 'MedicationRequest');
      assert.equal(rx.medicationCodeableConcept.text, 'Example A');
      assert.deepEqual(rx.dosageInstruction[0].timing.repeat.timeOfDay, ['09:00:00', '21:30:00']);
      assert.ok(!str.includes(original.summary));
    } else {
      assert.equal(doc.kind, 'DiagnosticReportRecord');
      const report = sample.orders[0].reports[0];
      assert.ok(str.includes(report.text) && str.includes(report.review.comment));
      assert.ok(!str.includes(original.summary) && !str.includes('Example A'));
      assert.ok(resources.some((r) => r.resourceType === 'DiagnosticReport'));
    }
    if (process.env.FHIR_FIXTURE_DIR)
      await writeFile(
        join(process.env.FHIR_FIXTURE_DIR, doc.kind + '.json'),
        JSON.stringify(value, null, 2),
      );
  }
});

test('a patient grants one version to one known doctor, sees access, and can revoke it immediately', async () => {
  const person = physician;
  const docs = (await get(patient, path)).body.documents;
  const chosen = docs.find((r) => r.kind === 'PrescriptionRecord');
  const fields = { document: chosen.key, doctorId: person.id, hours: 1, approved: true };
  await post(doctor, path + '/grants', fields).expect(403);
  await post(other, path + '/grants', fields).expect(404);
  await post(patient, path + '/grants', { ...fields, doctorId: visiting.id }).expect(409);
  await post(patient, path + '/grants', { ...fields, approved: false }).expect(400);
  await post(patient, path + '/grants', { ...fields, hours: 1000 }).expect(400);
  const grant = (await post(patient, path + '/grants', fields).expect(201)).body;
  await post(patient, path + '/grants', fields).expect(409);
  assert.equal(grant.status, 'active');
  const list = (await get(person, 'exchange/incoming').expect(200)).body;
  assert.equal(list.length, 1);
  assert.equal(list[0].id, grant.id);
  assert.ok(!JSON.stringify(list).includes('Example A'));
  const open = 'exchange/incoming/' + grant.id + '/open';
  await post(visiting, open).expect(404);
  await post(admin, open).expect(403);
  const bundle = (await post(person, open).expect(200)).body;
  assert.equal(bundle.entry[0].resource.meta.profile[0].split('/').at(-1), 'PrescriptionRecord');
  await get(person, 'appointments/' + sample.id).expect(404);
  assert.ok((await get(patient, path)).body.grants[0].lastOpenedAt);
  await post(other, path + '/grants/' + grant.id + '/revoke').expect(404);
  await post(patient, path + '/grants/' + grant.id + '/revoke').expect(200);
  await post(person, open).expect(409);
  assert.deepEqual((await get(person, 'exchange/incoming')).body, []);
  assert.equal((await get(patient, path)).body.grants[0].status, 'revoked');
});

test('expired consent, stale versions and unreviewed amendments cannot be exported as current', async () => {
  const docs = (await get(patient, path)).body.documents;
  const doc = docs.find((d) => d.kind === 'DiagnosticReportRecord');
  const grant = async () =>
    (
      await post(patient, path + '/grants', {
        document: doc.key,
        doctorId: physician.id,
        hours: 24,
        approved: true,
      }).expect(201)
    ).body;
  const expired = await grant();
  await Visit.updateOne(
    { _id: sample.id, 'grants.id': expired.id },
    { $set: { 'grants.$.expiresAt': new Date(0) } },
  );
  await post(physician, 'exchange/incoming/' + expired.id + '/open').expect(409);
  const valid = await grant();
  const order = sample.orders[0];
  const changes = 'care/' + sample.id + '/orders/' + order.id;
  await post(lab, changes, {
    action: 'amend',
    version: 1,
    reason: 'Typo',
    text: 'Private correction',
  }).expect(200);
  await post(physician, 'exchange/incoming/' + valid.id + '/open').expect(409);
  assert.ok(!(await get(patient, path)).body.documents.some((d) => d.kind === 'DiagnosticReportRecord'));
  await get(patient, path + '/documents/' + doc.key).expect(409);
  await post(doctor, changes, { action: 'review', version: 2, comment: 'Rechecked' }).expect(200);
  const current = (await get(patient, path)).body.documents.find(
    (d) => d.kind === 'DiagnosticReportRecord',
  );
  assert.notEqual(current.key, doc.key);
  await get(patient, path + '/documents/' + doc.key).expect(409);
  const fresh = await get(patient, path + '/documents/' + current.key).expect(200);
  assert.ok(JSON.stringify(fresh.body).includes('Private correction'));
  await post(physician, 'exchange/incoming/' + valid.id + '/open').expect(409);
  const v = await Visit.findById(sample.id);
  v.records[0].summary = 'Fictional <script> & two "labels"';
  await v.save();
  const escaped = (await get(patient, path + '/documents/' + docs[0].key)).body;
  assert.ok(!JSON.stringify(escaped).includes('<script>'));
  assert.ok(JSON.stringify(escaped).includes('&lt;script&gt;'));
});
