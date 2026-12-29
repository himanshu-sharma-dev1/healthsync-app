import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import mongoose from 'mongoose';
import request from 'supertest';
import { createClinic } from '../src/clinic/app.js';
import { clinicDate, nextDate } from '../src/clinic/common.js';

let clinic, api;
const dbName = 'clinic_continuity_' + randomUUID().replaceAll('-', '');
before(async () => {
  assert.ok(process.env.TEST_MONGO);
  await mongoose.connect(process.env.TEST_MONGO, { dbName });
  clinic = await createClinic({ sandbox: true, assistantUrl: process.env.TEST_ASSISTANT });
  api = request(clinic.server);
});
after(async () => {
  if (clinic) await clinic.close();
  if (mongoose.connection.name === dbName) await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
});
async function login(role, index = 0) {
  const { body } = await api.post('/api/auth/demo').send({ role, index }).expect(200);
  assert.equal(body.user.role, role);
  return { Authorization: 'Bearer ' + body.token };
}
const get = (who, path) => api.get('/api/' + path).set(who);
const post = (who, path, body = {}) =>
  api
    .post('/api/' + path)
    .set(who)
    .send(body);
async function encounter(day) {
  const patient = await login('patient'),
    doctor = await login('doctor');
  const { body: docs } = await get(patient, 'doctors').expect(200);
  const doctorId = docs.find((d) => d.name === 'Aditi Rao').id;
  const {
    body: {
      appointment: { id },
    },
  } = await post(patient, 'appointments', {
    doctorId,
    date: nextDate(clinicDate(), day),
    time: '11:00',
    symptoms: 'Private consultation example',
    requestId: randomUUID(),
  }).expect(201);
  const path = 'appointments/' + id;
  await post(patient, path + '/pay', { requestId: randomUUID(), scenario: 'approved' }).expect(200);
  await post(doctor, path + '/start').expect(200);
  return { doctor, patient, id, path };
}

test('all five workspaces offer fictional profiles, while lab and pharmacy have no general visit access', async () => {
  const {
    body: { profiles },
  } = await api.get('/api/config').expect(200);
  assert.equal(profiles.filter((x) => x.role === 'doctor').length, 12);
  assert.equal(profiles.filter((x) => x.role === 'patient').length, 18);
  assert.ok(profiles.every((x) => !x.email && !x.id && !x.password));
  for (const [role, index] of [
    ['patient', 17],
    ['doctor', 11],
    ['lab', 0],
    ['pharmacy', 0],
  ]) {
    const h = await login(role, index);
    const { body: me } = await get(h, 'auth/me').expect(200);
    assert.equal(me.name, profiles.filter((p) => p.role === role)[index].name);
    if (['lab', 'pharmacy'].includes(role)) {
      for (const route of ['appointments', 'admin', 'notifications', 'doctors'])
        await get(h, route).expect(403);
      await post(h, 'auth/logout').expect(204);
    }
  }
  await api
    .post('/api/auth/register')
    .send({
      role: 'lab',
      email: 'invalid@example.test',
      password: randomUUID(),
      firstName: 'Lab',
      lastName: 'Access',
    })
    .expect(400);
});

test('lab work is separated from notes, revisions require a new release and only the assigned doctor can review', async () => {
  const { doctor, patient, path, id } = await encounter(1);
  const lab = await login('lab'),
    other = await login('doctor', 1),
    pharmacy = await login('pharmacy'),
    admin = await login('admin');
  const orderPath = 'care/' + id + '/orders';
  const order = { test: 'Routine sample panel' };
  for (const user of [patient, admin, lab, pharmacy]) await post(user, orderPath, order).expect(403);
  await post(other, orderPath, order).expect(404);
  const { body: created } = await post(doctor, orderPath, order).expect(201);
  assert.equal(created.status, 'ordered');
  const action = 'care/' + id + '/orders/' + created.id;
  const work = async (user) => (await get(user, 'care').expect(200)).body;
  const row = async (user) => (await work(user)).orders.find((r) => r.id === created.id);
  const jobs = await work(lab);
  assert.equal(jobs.orders.length, 1);
  assert.ok(!JSON.stringify(jobs).includes('Private consultation example'));
  assert.equal((await work(pharmacy)).orders.length, 0);
  assert.equal(await row(other), undefined);
  assert.equal(await row(await login('patient', 1)), undefined);
  await post(lab, action, { action: 'verify', text: 'Uncollected example', version: 0 }).expect(409);
  for (const step of ['accept', 'collect', 'process'])
    await post(lab, action, { action: step }).expect(200);
  const first = { action: 'verify', version: 0, text: 'Demo result one' };
  await post(doctor, action, first).expect(403);
  await post(lab, action, first).expect(200);
  assert.equal((await row(doctor)).reports.at(-1).text, first.text);
  assert.equal((await row(patient)).reports.length, 0);
  if (process.env.TEST_ASSISTANT) {
    const query = 'Reports waiting for my review';
    const { body: answer } = await post(doctor, 'ai/chat', { message: query }).expect(200);
    assert.equal(answer.topic, 'labs');
    assert.equal(answer.sources[0].id, created.id);
    const { body: outside } = await post(other, 'ai/chat', { message: query }).expect(200);
    assert.equal(outside.sources.length, 0);
    for (const actor of [patient, admin]) {
      const out = (await post(actor, 'ai/chat', { message: 'Lab handoffs' }).expect(200)).body;
      assert.equal(out.topic, 'labs');
      assert.ok(!JSON.stringify(out).includes(first.text));
    }
  }
  assert.ok(!JSON.stringify(await work(admin)).includes('Demo result'));
  assert.ok(!JSON.stringify(await work(admin)).includes(order.test));
  assert.ok(!JSON.stringify((await get(patient, path).expect(200)).body).includes('Demo result'));
  const review = { action: 'review', version: 1, comment: 'Discussed at next visit' };
  await post(lab, action, review).expect(403);
  await post(other, action, review).expect(404);
  await post(doctor, action, review).expect(200);
  assert.equal((await row(patient)).reports[0].review.comment, review.comment);
  await post(lab, action, {
    action: 'amend',
    version: 1,
    text: 'Updated demo result',
    reason: 'Corrected sample label',
  }).expect(200);
  await post(doctor, action, review).expect(409);
  assert.equal((await row(patient)).reports.length, 1);
  assert.equal((await row(patient)).status, 'verified');
  await post(doctor, action, { ...review, version: 2 }).expect(200);
  assert.equal((await row(patient)).reports.length, 2);
  assert.equal((await row(patient)).status, 'reviewed');
  const { body: again } = await post(doctor, orderPath, { test: 'Additional practice panel' }).expect(201);
  const rejectPath = orderPath + '/' + again.id;
  await post(lab, rejectPath, { action: 'reject', reason: '' }).expect(400);
  await post(lab, rejectPath, { action: 'reject', reason: 'Missing sample label' }).expect(200);
  assert.equal((await work(doctor)).orders.find((o) => o.id === again.id).status, 'rejected');
  await post(doctor, rejectPath, { action: 'reorder' }).expect(200);
  assert.equal((await work(lab)).orders.find((o) => o.id === again.id).status, 'ordered');
});

test('a pharmacy fills only a signed line, tracks partial quantities, prevents duplicate fills and never sees the note', async () => {
  const { doctor, patient, id, path } = await encounter(2);
  const staff = await login('pharmacy'),
    lab = await login('lab'),
    admin = await login('admin');
  const lines = async (role) =>
    (await get(role, 'care').expect(200)).body.medicines.filter((x) => x.visitId === id);
  const note = {
    summary: 'Sensitive note for this patient only',
    instructions: 'Separate private instructions',
    followUp: '',
    medicines: [
      {
        name: 'Sample B',
        instructions: 'Practice demonstration',
        times: ['10:00', '19:30'],
        days: 2,
        start: nextDate(clinicDate(), 1),
      },
    ],
  };
  const sign = async (revision, changes = {}) => {
    await post(doctor, path + '/draft', { ...note, ...changes, revision }).expect(200);
    if (!revision) assert.deepEqual(await lines(staff), []);
    await post(doctor, path + '/sign', { revision: revision + 1 }).expect(200);
  };
  await sign(0);
  const [item] = await lines(staff);
  assert.equal(item.remaining, 4);
  assert.equal(item.name, 'Sample B');
  assert.ok(!JSON.stringify(item).includes(note.summary));
  assert.deepEqual(await lines(lab), []);
  assert.ok(!JSON.stringify(await lines(admin)).includes('Sample B'));
  const endpoint = 'care/' + id + '/medicines';
  const first = { action: 'dispense', requestId: randomUUID(), revision: 1, index: 0, units: 2 };
  for (const who of [doctor, patient, lab, admin]) await post(who, endpoint, first).expect(403);
  await post(staff, endpoint, { ...first, units: 5 }).expect(409);
  await post(staff, endpoint, first).expect(200);
  await post(staff, endpoint, first).expect(200);
  await post(staff, endpoint, { ...first, units: 1 }).expect(409);
  assert.equal((await lines(patient))[0].remaining, 2);
  const pause = {
    action: 'hold',
    index: 0,
    revision: 1,
    requestId: randomUUID(),
    reason: 'Awaiting restock',
  };
  await post(staff, endpoint, pause).expect(200);
  assert.equal((await lines(patient))[0].status, 'on hold');
  await post(staff, endpoint, { ...first, requestId: randomUUID() }).expect(409);
  await post(staff, endpoint, { action: 'resume', requestId: randomUUID(), index: 0, revision: 1 }).expect(
    200,
  );
  await sign(1, { summary: 'Updated wording, same signed medicine' });
  assert.equal((await lines(staff))[0].remaining, 2);
  await post(staff, endpoint, { ...first, requestId: randomUUID() }).expect(409);
  const replies = await Promise.all(
    [1, 2].map(() => post(staff, endpoint, { ...first, requestId: randomUUID(), revision: 2 })),
  );
  assert.deepEqual(replies.map((r) => r.status).sort(), [200, 409]);
  assert.equal((await lines(patient))[0].status, 'fulfilled');
  assert.equal((await lines(doctor))[0].history.filter((event) => event.action === 'dispense').length, 2);
  await sign(2, { medicines: [] });
  assert.deepEqual(await lines(staff), []);
  await post(staff, endpoint, { ...first, requestId: randomUUID(), revision: 3 }).expect(409);
});

test('prescription review is scoped, exact-text only, compares signed schedules and never signs a draft', async () => {
  const { doctor, patient, path, id } = await encounter(3);
  const other = await login('doctor', 1),
    admin = await login('admin');
  const profile = {
    allergies: ['  Example   A  '],
    conditions: [],
    phone: '',
    emergencyContact: '',
    medicalHistory: '',
    reminderOptIn: true,
  };
  await api.put('/api/auth/profile').set(patient).send(profile).expect(200);
  const medicine = {
    name: 'Example A',
    instructions: 'Practice schedule',
    times: ['12:00'],
    start: nextDate(clinicDate(), 1),
    days: 3,
  };
  const draft = {
    revision: 0,
    summary: 'Follow-up discussion',
    instructions: 'Bring the practice journal',
    medicines: [medicine, { ...medicine, name: 'example a' }],
    followUp: '',
  };
  await post(doctor, path + '/draft', draft).expect(200);
  const review = 'agent/visit/' + id + '/review';
  for (const actor of [patient, admin]) await get(actor, review).expect(403);
  await get(other, review).expect(404);
  const { body: check } = await get(doctor, review).expect(200);
  assert.equal(check.revision, 1);
  assert.ok(check.findings.some((f) => f.kind === 'profile-match'));
  assert.ok(check.findings.some((f) => f.kind === 'duplicate-time'));
  assert.equal((await get(patient, path).expect(200)).body.records.length, 0);
  await post(doctor, path + '/draft', { ...draft, revision: 1, medicines: [medicine] }).expect(200);
  await post(doctor, path + '/sign', { revision: 2 }).expect(200);
  const second = await encounter(4);
  await post(doctor, second.path + '/draft', { ...draft, medicines: [medicine] }).expect(200);
  const next = (await get(doctor, 'agent/visit/' + second.id + '/review').expect(200)).body;
  assert.ok(next.findings.some((f) => f.kind === 'existing-time' && f.sourceId === id));
  assert.equal(next.engine, 'local');
});

test('intake review quotes what the visitor wrote, asks for missing details, and never saves or diagnoses', async () => {
  const patient = await login('patient'),
    doctor = await login('doctor');
  const input = 'My example symptom started two days ago. It has changed since yesterday.';
  const { body } = await post(patient, 'agent/intake', { text: input }).expect(200);
  assert.equal(body.engine, 'local');
  assert.ok(body.details.some((d) => d.key === 'timing' && input.includes(d.quote)));
  assert.ok(body.missing.some((d) => d.key === 'question'));
  assert.equal(body.diagnosis, undefined);
  await post(doctor, 'agent/intake', { text: input }).expect(403);
  await post(patient, 'agent/intake', { text: ' ' }).expect(400);
});
test('a local visit brief connects the intake to the latest signed schedules and unresolved orders without showing a private working copy', async () => {
  const earlier = await encounter(15);
  const { doctor, patient } = earlier;
  const order = await post(doctor, 'care/' + earlier.id + '/orders', { test: 'Sample handoff 29' }).expect(
    201,
  );
  const med = {
    name: 'Sample named A',
    instructions: 'Fictional directions',
    times: ['15:00'],
    start: clinicDate(),
    days: 5,
  };
  const draft = {
    summary: 'A signed earlier note',
    instructions: 'Fictional instructions',
    followUp: nextDate(clinicDate(), 21),
    medicines: [med],
  };
  await post(doctor, earlier.path + '/draft', { ...draft, revision: 0 }).expect(200);
  await post(doctor, earlier.path + '/sign', { revision: 1 }).expect(200);
  await post(doctor, earlier.path + '/draft', {
    ...draft,
    revision: 1,
    summary: 'Unpublished earlier draft',
  }).expect(200);
  const current = await encounter(16);
  const brief = 'agent/visit/' + current.id + '/brief';
  for (const actor of [patient, await login('admin'), await login('lab')])
    await get(actor, brief).expect(403);
  await get(await login('doctor', 1), brief).expect(404);
  const { body } = await get(doctor, brief).expect(200);
  assert.equal(body.engine, 'local');
  assert.equal(body.latest.id, earlier.id);
  assert.equal(body.latest.summary, draft.summary);
  assert.equal(body.latest.revision, 1);
  assert.ok(body.schedules.some((s) => s.visitId === earlier.id && s.name === med.name));
  assert.ok(body.pending.some((s) => s.order === order.body.id && s.status === 'ordered'));
  assert.ok(body.followUps.some((s) => s.visitId === earlier.id && s.date === draft.followUp));
  assert.doesNotMatch(JSON.stringify(body), /Unpublished|payment|transcript|phone|mail|messages|password/i);
});
test('the intake assistant keeps medication and history quotes separate and recognises a missing question', async () => {
  const patient = await login('patient');
  const text =
    'I have noticed a sample symptom since yesterday. I take a fictional medication. I have a history of fictional visits. It feels the same.';
  const { body } = await post(patient, 'agent/intake', { text }).expect(200);
  for (const key of ['concern', 'timing', 'medication', 'history', 'changes'])
    assert.ok(
      body.details.some((d) => d.key === key && text.includes(d.quote)),
      key,
    );
  assert.ok(body.missing.some((r) => r.key === 'question'));
});
