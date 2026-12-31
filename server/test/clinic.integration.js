import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import mongoose from 'mongoose';
import request from 'supertest';
import { setTimeout as delay } from 'node:timers/promises';
import { clinicDate, nextDate } from '../src/clinic/common.js';
import { readIceServers } from '../src/clinic/rooms.js';
import { createClinic } from '../src/clinic/app.js';
import { Charge } from '../src/clinic/billing.js';

let clinic, api;
before(async () => {
  const base = process.env.TEST_MONGO;
  if (!base) throw new Error('Set TEST_MONGO to the test MongoDB server URL');
  await mongoose.connect(base, { dbName: 'clinic_test_' + randomUUID().replaceAll('-', '') });
  clinic = await createClinic({
    sandbox: true,
    iceServers: [{ urls: 'stun:rtc.example.test:3478' }],
    smtpHost: process.env.TEST_SMTP,
    assistantUrl: process.env.TEST_ASSISTANT,
  });
  api = request(clinic.server);
});
after(async () => {
  if (clinic) await clinic.close();
  if (mongoose.connection.name?.startsWith('clinic_test_')) await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
});
const auth = (token) => ({ Authorization: 'Bearer ' + token });
async function signIn(role, index = 0) {
  const { body } = await api.post('/api/auth/demo').send({ role, index }).expect(200);
  assert.equal(body.user.role, role);
  return auth(body.token);
}
async function register() {
  const patient = {
    firstName: 'Uma',
    lastName: 'Ray',
    email: randomUUID() + '@example.test',
    password: 'Testing123!',
  };
  const { body } = await api.post('/api/auth/register').send(patient).expect(201);
  return auth(body.token);
}
async function selection(patient, days = 1) {
  const {
    body: [doctor],
  } = await api.get('/api/doctors').set(patient).expect(200);
  const date = nextDate(clinicDate(), days);
  const {
    body: { slots },
  } = await api
    .get('/api/doctors/' + doctor.id + '/availability?date=' + date)
    .set(patient)
    .expect(200);
  return {
    doctorId: doctor.id,
    date,
    time: slots[0],
    symptoms: 'Synthetic visit',
    requestId: randomUUID(),
  };
}
const book = (p, data) => api.post('/api/appointments').set(p).send(data);
const visits = async (p) => (await api.get('/api/appointments').set(p).expect(200)).body;

test('one reservation wins, retries are stable, and each portal sees the correct visit details', async () => {
  const patients = await Promise.all([register(), register()]);
  const slot = await selection(patients[0]);
  const responses = await Promise.all(
    patients.map((p) => book(p, { ...slot, amount: 1, specialty: 'made up' })),
  );
  assert.deepEqual(responses.map((r) => r.status).sort(), [201, 409]);
  const i = responses.findIndex((r) => r.status === 201);
  const visit = responses[i].body.appointment;
  assert.equal(visit.amount, 65000);
  assert.equal(visit.specialty, 'General medicine');
  assert.equal(visit.paymentStatus, 'pending');
  assert.equal((await visits(patients[i]))[0].bookingReference, slot.requestId);
  assert.equal((await book(patients[i], slot).expect(200)).body.appointment.id, visit.id);
  await book(patients[i], { ...slot, symptoms: 'Changed' }).expect(409);
  assert.equal((await visits(patients[1 - i])).length, 0);
  const [doctor, other, admin] = await Promise.all([
    signIn('doctor'),
    signIn('doctor', 1),
    signIn('admin'),
  ]);
  assert.equal((await visits(doctor))[0].id, visit.id);
  assert.equal((await visits(doctor))[0].bookingReference, undefined);
  assert.equal((await visits(other)).length, 0);
  const [row] = await visits(admin);
  assert.equal(row.id, visit.id);
  assert.equal(row.bookingReference, undefined);
  assert.equal(row.symptoms, undefined);
  assert.equal(row.clinical, undefined);
  await api
    .get('/api/appointments/' + visit.id)
    .set(other)
    .expect(404);
});

const act = (actor, id, action, data = {}) =>
  api
    .post('/api/appointments/' + id + '/' + action)
    .set(actor)
    .send(data);
async function reserve(days) {
  const patient = await register();
  const slot = await selection(patient, days);
  const {
    body: {
      appointment: { id },
    },
  } = await book(patient, slot).expect(201);
  return { patient, slot, id };
}
test('decline, uncertain settlement, and duplicate requests can produce only one checked receipt', async () => {
  const { patient, slot, id } = await reserve(2);
  const admin = await signIn('admin');
  const decline = await act(patient, id, 'pay', { scenario: 'declined', requestId: randomUUID() }).expect(
    200,
  );
  assert.equal(decline.body.paymentStatus, 'failed');
  assert.equal(decline.body.receipt, undefined);
  const data = { scenario: 'delayed', requestId: randomUUID() };
  const pending = await act(patient, id, 'pay', data).expect(200);
  assert.equal(pending.body.paymentStatus, 'review');
  assert.equal(pending.body.status, 'reserved');
  assert.equal(pending.body.receipt, undefined);
  await act(patient, id, 'pay', { scenario: 'approved', requestId: randomUUID() }).expect(409);
  const paid = (await act(admin, id, 'reconcile').expect(200)).body;
  assert.equal(paid.status, 'confirmed');
  assert.equal(paid.receipt.amount, 65000);
  assert.equal(paid.receipt.currency, 'INR');
  assert.equal(paid.receipt.sandbox, true);
  const again = await act(patient, id, 'pay', data).expect(200);
  assert.equal(again.body.receipt.number, paid.receipt.number);
  assert.equal(again.body.events.filter((e) => e.action === 'Payment verified').length, 1);
  const cancelled = await api
    .patch('/api/appointments/' + id + '/cancel')
    .set(patient)
    .expect(200);
  assert.equal(cancelled.body.paymentStatus, 'refunded');
  assert.equal(cancelled.body.status, 'cancelled');
  const repeat = await api
    .patch('/api/appointments/' + id + '/cancel')
    .set(patient)
    .expect(200);
  assert.equal(repeat.body.receipt.refundedAt, cancelled.body.receipt.refundedAt);
  assert.equal(repeat.body.events.filter((e) => e.action === 'Sandbox refund issued').length, 1);
  await book(patient, { ...slot, requestId: randomUUID() }).expect(201);
});

const pay = (p, id) => act(p, id, 'pay', { scenario: 'approved', requestId: randomUUID() }).expect(200);
const getVisit = async (p, id) =>
  (
    await api
      .get('/api/appointments/' + id)
      .set(p)
      .expect(200)
  ).body;
test('a partial payment record stays under review until the original settlement is complete', async () => {
  const { patient, id } = await reserve(32);
  const admin = await signIn('admin');
  await act(patient, id, 'pay', { scenario: 'delayed', requestId: randomUUID() }).expect(200);
  // Model an incomplete local payment source in this test's disposable database.
  await Charge.updateOne({ visit: id }, { $unset: { result: 1 } });
  await act(admin, id, 'reconcile').expect(409);
  await Charge.updateOne({ visit: id }, { $set: { result: 'settled' }, $unset: { paidAt: 1 } });
  await act(patient, id, 'reconcile').expect(409);
  const pending = await getVisit(patient, id);
  assert.equal(pending.paymentStatus, 'review');
  assert.equal(pending.status, 'reserved');
  assert.equal(pending.receipt, undefined);
  const paidAt = new Date();
  await Charge.updateOne({ visit: id }, { $set: { paidAt } });
  const recovered = (await act(admin, id, 'reconcile').expect(200)).body;
  assert.equal(recovered.receipt.paidAt, paidAt.toISOString());
  assert.equal(recovered.status, 'confirmed');
  assert.equal((await getVisit(patient, id)).receipt.number, recovered.receipt.number);
});

async function confirm(days) {
  const { patient, id } = await reserve(days);
  const doctor = await signIn('doctor');
  await pay(patient, id);
  return { patient, id, doctor };
}
test('only the assigned doctor can release a visit, amendments replace future reminders and keep old signatures', async () => {
  const { patient, id, doctor } = await confirm(3);
  const admin = await signIn('admin');
  const start = await act(doctor, id, 'start').expect(200);
  const date = nextDate(clinicDate(), 1);
  const note = {
    summary: 'Synthetic consultation completed',
    instructions: 'Review the shared plan',
    followUp: date,
    medicines: [
      {
        name: 'Example A',
        instructions: 'Example schedule',
        times: ['09:00', '18:30'],
        days: 2,
        start: date,
      },
    ],
  };
  await act(patient, id, 'draft', note).expect(403);
  const saved = (await act(doctor, id, 'draft', { ...note, revision: 0 }).expect(200)).body;
  assert.equal(start.body.status, 'in-progress');
  assert.equal(saved.draft.summary, note.summary);
  assert.equal((await getVisit(patient, id)).draft, undefined);
  await act(admin, id, 'sign', { revision: 1 }).expect(403);
  await act(doctor, id, 'sign', { revision: 0 }).expect(409);
  await act(doctor, id, 'sign', { revision: 1 }).expect(200);
  const released = await getVisit(patient, id);
  assert.equal(released.status, 'completed');
  assert.equal(released.records[0].summary, note.summary);
  assert.equal(released.doses.length, 4);
  assert.equal(released.followUp.status, 'due');
  assert.equal((await getVisit(admin, id)).records, undefined);
  await act(patient, id, 'dose', { id: released.doses[0].id, status: 'taken' }).expect(409);
  await act(doctor, id, 'draft', { ...note, revision: 1, medicines: [], summary: 'Amended' }).expect(200);
  await act(doctor, id, 'sign', { revision: 2 }).expect(200);
  const revised = await getVisit(patient, id);
  assert.equal(revised.records.length, 2);
  assert.equal(revised.records[0].summary, note.summary);
  assert.equal(revised.records[1].summary, 'Amended');
  assert.equal(revised.doses.length, 0);
  await act(patient, id, 'dose', { id: released.doses[0].id, status: 'taken' }).expect(404);
});

test('inbox reflects active reminder schedule, status changes, opt-out and follow-up linkage', async (t) => {
  const { patient, id, doctor } = await confirm(4);
  await act(doctor, id, 'start').expect(200);
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() });
  const now = new Date(Date.now() + 19800000).toISOString();
  const followUp = nextDate(clinicDate(), 6);
  const med = {
    name: 'Sample B',
    instructions: 'Synthetic instructions',
    times: [now.slice(11, 16)],
    days: 2,
    start: now.slice(0, 10),
  };
  await act(doctor, id, 'draft', {
    revision: 0,
    summary: 'Demo',
    instructions: 'Reviewed',
    medicines: [med],
    followUp,
  }).expect(200);
  await act(doctor, id, 'sign', { revision: 1 }).expect(200);
  t.mock.timers.reset();
  const inbox = async () => (await api.get('/api/notifications').set(patient).expect(200)).body;
  const due = await eventually(async () => (await inbox()).find((e) => e.kind === 'medicine'));
  assert.ok(due);
  await api
    .post('/api/notifications/read')
    .set(patient)
    .send({ ids: [due.id] })
    .expect(200);
  assert.equal((await inbox()).find((e) => e.id === due.id).read, true);
  const preferences = {
    phone: '',
    emergencyContact: '',
    allergies: [],
    conditions: [],
    medicalHistory: '',
  };
  const pref = (reminderOptIn) =>
    api
      .put('/api/auth/profile')
      .set(patient)
      .send({ ...preferences, reminderOptIn })
      .expect(200);
  await pref(false);
  assert.equal(
    (await inbox()).some((e) => e.kind === 'medicine'),
    false,
  );
  await pref(true);
  assert.equal((await inbox()).find((e) => e.id === due.id).read, true);
  const { doses } = await getVisit(patient, id);
  const snoozed = await act(patient, id, 'dose', { id: doses[0].id, status: 'snooze' }).expect(200);
  assert.ok(Date.parse(snoozed.body.doses[0].remindAt) > Date.now() + 9 * 60000);
  assert.equal(
    (await inbox()).some((e) => e.kind === 'medicine'),
    false,
  );
  await act(patient, id, 'dose', { id: doses[0].id, status: 'taken' }).expect(200);
  assert.equal(
    (await inbox()).some((e) => e.kind === 'medicine'),
    false,
  );
  const nextSlot = await selection(patient, 6);
  const next = (await book(patient, { ...nextSlot, followUpOf: id }).expect(201)).body.appointment;
  await pay(patient, next.id);
  assert.equal((await getVisit(patient, id)).followUp.status, 'scheduled');
  await api
    .patch('/api/appointments/' + next.id + '/cancel')
    .set(patient)
    .expect(200);
  assert.equal((await getVisit(patient, id)).followUp.status, 'due');
});

test('administration can manage access and schedules, without seeing patient notes, transcripts or chats', async () => {
  const { patient, doctor, id } = await confirm(7);
  const admin = await signIn('admin');
  await act(patient, id, 'messages', { body: 'Private reminder' }).expect(200);
  assert.equal((await getVisit(doctor, id)).messages[0].body, 'Private reminder');
  await api.get('/api/admin').set(patient).expect(403);
  const info = (await api.get('/api/admin').set(admin).expect(200)).body;
  assert.ok(info.users.length >= 5);
  assert.equal(JSON.stringify(info).includes('Private reminder'), false);
  assert.equal(JSON.stringify(await getVisit(admin, id)).includes('Private reminder'), false);
  const appointment = await getVisit(patient, id);
  const doctorId = appointment.doctor.id;
  const hours = { opens: '09:00', closes: '17:00', days: [0, 1, 2, 3, 4, 5, 6], leave: [appointment.date] };
  await api
    .put('/api/doctors/' + doctorId + '/hours')
    .set(doctor)
    .send(hours)
    .expect(409);
  const patientId = appointment.patient.id;
  await api
    .patch('/api/admin/users/' + patientId)
    .set(admin)
    .send({ enabled: false })
    .expect(200);
  await api.get('/api/appointments').set(patient).expect(401);
  await api
    .patch('/api/admin/users/' + patientId)
    .set(admin)
    .send({ enabled: true })
    .expect(200);
  await api.get('/api/appointments').set(patient).expect(401);
  await api
    .post('/api/auth/register')
    .send({
      firstName: 'Test',
      lastName: 'New',
      email: 'new@example.test',
      password: 'password123',
      role: 'admin',
    })
    .expect(400);
});

test('a visit controls call eligibility, transcript consent, and private AI drafts', async () => {
  const { patient, id, doctor } = await confirm(8);
  const admin = await signIn('admin');
  await api.post('/api/video/create-room').set(admin).send({ appointmentId: id }).expect(403);
  const room = await api
    .post('/api/video/create-room')
    .set(patient)
    .send({ appointmentId: id })
    .expect(200);
  assert.equal(room.body.id, id);
  assert.deepEqual(room.body.iceServers, [{ urls: 'stun:rtc.example.test:3478' }]);
  const config = await api.get('/api/config').expect(200);
  assert.equal(config.body.iceServers, undefined);
  await act(doctor, id, 'start').expect(200);
  const upload = () =>
    api
      .post('/api/appointments/' + id + '/speech')
      .set(doctor)
      .set('Content-Type', 'application/octet-stream')
      .send(Buffer.alloc(32000));
  await upload().expect(403);
  await act(doctor, id, 'consent', { enabled: true }).expect(403);
  await act(patient, id, 'consent', { enabled: true }).expect(200);
  if (process.env.TEST_ASSISTANT) {
    await upload().expect(200);
    const draft = await act(doctor, id, 'prepare').expect(200);
    assert.match(draft.body.summary, /Synthetic visit/);
    assert.deepEqual(draft.body.references, ['intake']);
    const note = {
      summary: draft.body.summary,
      instructions: 'Synthetic',
      medicines: [],
      followUp: '',
      source: 'assisted',
      revision: 0,
    };
    await act(doctor, id, 'draft', { ...note, references: ['turn:400'] }).expect(400);
    const saved = await act(doctor, id, 'draft', { ...note, references: draft.body.references }).expect(
      200,
    );
    assert.deepEqual(saved.body.draft.references, ['intake']);
    assert.equal((await getVisit(patient, id)).draft, undefined);
    const answer = await api
      .post('/api/ai/chat')
      .set(patient)
      .send({ message: 'Show my receipts' })
      .expect(200);
    assert.equal(answer.body.sources[0].id, id);
    const other = await register();
    const empty = await api
      .post('/api/ai/chat')
      .set(other)
      .send({ message: 'Show my receipts' })
      .expect(200);
    assert.deepEqual(empty.body.sources, []);
  } else {
    await act(doctor, id, 'prepare').expect(503);
  }
  await act(patient, id, 'consent', { enabled: false }).expect(200);
  await upload().expect(403);
  await act(admin, id, 'prepare').expect(403);
});

test('notification history distinguishes delivery to a sandbox inbox, reads and reported medication', async () => {
  const { patient, doctor, id } = await confirm(9);
  const admin = await signIn('admin');
  const status = await api.get('/api/admin/deliveries').set(admin).expect(200);
  const receipt = status.body.find((d) => d.visitId === id && d.kind === 'Payment verified');
  assert.ok(receipt);
  assert.ok(['queued', 'sending', 'accepted', 'unavailable'].includes(receipt.status));
  await api.get('/api/admin/deliveries').set(doctor).expect(403);
  await api.get('/api/admin/deliveries').set(patient).expect(403);
});

async function eventually(read) {
  const end = Date.now() + 14000;
  while (Date.now() < end) {
    const result = await read();
    if (result) return result;
    await delay(250);
  }
  assert.fail('Expected the background worker to finish');
}

test('a changed appointment moves the reminder and clears a previous arrival', async () => {
  const { patient, doctor, id } = await confirm(11);
  const admin = await signIn('admin');
  const newTime = await selection(patient, 12);
  const move = await api
    .patch('/api/appointments/' + id + '/reschedule')
    .set(doctor)
    .send(newTime)
    .expect(200);
  const rows = (await api.get('/api/admin/deliveries').set(admin).expect(200)).body;
  const reminders = rows.filter((r) => r.visitId === id && r.kind === 'Appointment reminder');
  assert.equal(reminders.filter((r) => r.status === 'queued').length, 1);
  assert.equal(
    reminders.find((r) => r.status === 'queued').due,
    new Date(Date.parse(move.body.start) - 3600000).toISOString(),
  );
  assert.equal(reminders.filter((r) => r.status === 'cancelled').length, 1);
  const reserved = await reserve(13);
  await act(reserved.patient, reserved.id, 'check-in').expect(409);
  await act(patient, id, 'check-in').expect(200);
  await act(doctor, id, 'check-in').expect(403);
  const again = await act(patient, id, 'check-in').expect(200);
  assert.equal(again.body.events.filter((e) => e.action === 'Patient checked in').length, 1);
  const arrival = (await getVisit(doctor, id)).checkedInAt;
  assert.ok(Date.parse(arrival));
  assert.equal((await getVisit(admin, id)).checkedInAt, arrival);
  const moved = await api
    .patch('/api/appointments/' + id + '/reschedule')
    .set(patient)
    .send(await selection(patient, 14))
    .expect(200);
  assert.equal(moved.body.checkedInAt, undefined);
  await act(admin, id, 'missed').expect(409);
  await act(patient, id, 'missed').expect(403);
});

test('no-show is explicit, preserves the receipt and closes the room', async (t) => {
  const { patient, doctor, id } = await confirm(15);
  const visit = await getVisit(patient, id);
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse(visit.start) + 31 * 60000 });
  const staff = await signIn('doctor');
  const result = await act(staff, id, 'missed').expect(200);
  assert.equal(result.body.status, 'missed');
  assert.equal(result.body.receipt.number, visit.receipt.number);
  await act(staff, id, 'start').expect(409);
  await api
    .get('/api/video/room/' + id)
    .set(staff)
    .expect(409);
  t.mock.timers.reset();
  assert.equal((await getVisit(doctor, id)).status, 'missed');
});

test(
  'the sandbox SMTP service accepts a specific payment notice only once',
  { skip: !process.env.TEST_SMTP },
  async () => {
    const { id } = await confirm(16);
    const admin = await signIn('admin');
    const delivered = await eventually(async () => {
      const result = (await api.get('/api/admin/deliveries').set(admin).expect(200)).body;
      return result.find(
        (d) => d.kind === 'Payment verified' && d.visitId === id && d.status === 'accepted',
      );
    });
    assert.equal(delivered.tries, 1);
    assert.ok(Date.parse(delivered.acceptedAt));
    await api
      .post('/api/admin/deliveries/' + delivered.id + '/retry')
      .set(admin)
      .expect(409);
  },
);

test(
  'assistant distinguishes a review queue, receipts and prescriptions from broad activity',
  { skip: !process.env.TEST_ASSISTANT },
  async () => {
    const { patient, doctor, id } = await confirm(18);
    const admin = await signIn('admin');
    const pending = await book(patient, await selection(patient, 19)).expect(201);
    const pendingId = pending.body.appointment.id;
    await act(patient, pendingId, 'pay', { scenario: 'delayed', requestId: randomUUID() }).expect(200);
    const ask = async (user, message) =>
      (await api.post('/api/ai/chat').set(user).send({ message }).expect(200)).body;
    const guidance = await ask(patient, 'Unresolved payments');
    assert.match(guidance.text, /Check payment.*Do not pay again/);
    assert.doesNotMatch(guidance.text, /awaiting checkout/);
    const review = await ask(admin, 'Unresolved payments');
    assert.ok(review.sources.some((s) => s.id === pendingId));
    assert.ok(!review.sources.some((s) => s.id === id));
    assert.ok(review.sources.every((s) => /pending|review|failed/.test(s.label)));
    assert.deepEqual(
      (await ask(patient, 'My receipts')).sources.map((s) => s.id),
      [id],
    );
    await act(doctor, id, 'start').expect(200);
    await act(doctor, id, 'draft', {
      revision: 0,
      summary: 'Note without a prescription',
      instructions: 'Review',
      medicines: [],
      followUp: '',
    }).expect(200);
    await act(doctor, id, 'sign', { revision: 1 }).expect(200);
    assert.deepEqual((await ask(patient, 'Last prescription')).sources, []);
    assert.equal((await ask(patient, 'My records')).sources[0].id, id);
    assert.equal((await ask(doctor, 'Payment activity')).topic, 'billing');
    assert.equal((await ask(admin, 'Show prescriptions')).topic, 'unknown');
  },
);

test(
  'assistant uses the requested appointment day and verified money movement dates',
  { skip: !process.env.TEST_ASSISTANT },
  async () => {
    const { patient, id } = await confirm(1);
    const future = (await book(patient, await selection(patient, 24)).expect(201)).body.appointment;
    await act(patient, future.id, 'pay', { scenario: 'delayed', requestId: randomUUID() }).expect(200);
    const ask = async (message) =>
      (await api.post('/api/ai/chat').set(patient).send({ message }).expect(200)).body;
    const tomorrow = await ask('Appointments tomorrow');
    assert.deepEqual(
      tomorrow.sources.map((s) => s.id),
      [id],
    );
    assert.match(tomorrow.text, new RegExp(nextDate(clinicDate(), 1)));
    assert.deepEqual((await ask('Appointments today')).sources, []);
    const paid = await ask('How much did I pay today?');
    assert.deepEqual(
      paid.sources.map((s) => s.id),
      [id],
    );
    assert.match(paid.text, /Paid ₹650\.00/);
    assert.deepEqual((await ask('What did I pay yesterday?')).sources, []);
    await api
      .patch('/api/appointments/' + id + '/cancel')
      .set(patient)
      .expect(200);
    const after = await ask('How much did I pay?');
    assert.match(after.text, /Refunded ₹650\.00/);
    assert.match(after.text, /Net ₹0\.00/);
    assert.deepEqual((await ask('Appointments tomorrow')).sources, []);
  },
);

test('a second signature preserves reports already made in the current minute', async (t) => {
  const { patient, id, doctor } = await confirm(20);
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() });
  const now = new Date(Date.now() + 19800000).toISOString();
  const med = {
    name: 'Sample amendment',
    instructions: 'Synthetic instructions',
    times: [now.slice(11, 16)],
    days: 2,
    start: now.slice(0, 10),
  };
  const form = { summary: 'Example', instructions: 'Example only', medicines: [med], followUp: '' };
  await act(doctor, id, 'start').expect(200);
  await act(doctor, id, 'draft', { ...form, revision: 0 }).expect(200);
  const signed = (await act(doctor, id, 'sign', { revision: 1 }).expect(200)).body;
  await act(patient, id, 'dose', { id: signed.doses[0].id, status: 'taken' }).expect(200);
  await act(doctor, id, 'draft', { ...form, revision: 1, summary: 'Amended' }).expect(200);
  const updated = (await act(doctor, id, 'sign', { revision: 2 }).expect(200)).body;
  assert.equal(updated.doses.filter((d) => d.at === signed.doses[0].at).length, 1);
  assert.equal(updated.doses.find((d) => d.id === signed.doses[0].id).status, 'taken');
  await act(patient, id, 'dose-correction', {
    id: signed.doses[0].id,
    previous: 'taken',
    status: 'scheduled',
  }).expect(409);
  assert.equal(updated.doses.filter((d) => d.status === 'scheduled').length, 1);
});

test('room networking is optional and invalid configurations fail before a call', () => {
  assert.deepEqual(readIceServers(undefined), []);
  const sample = [
    {
      urls: ['stun:rtc.example.test:3478', 'turns:rtc.example.test:443'],
      username: 'sample',
      credential: 'temporary',
    },
  ];
  assert.deepEqual(readIceServers(JSON.stringify(sample)), sample);
  for (const invalid of [
    'invalid',
    '[] trailing',
    '[{"urls":"https://example.test"}]',
    '[{"urls":"turn:rtc.example.test"}]',
  ]) {
    assert.throws(() => readIceServers(invalid), /Invalid CLINIC_ICE_SERVERS/);
  }
});

test('reception registers, reserves, checks out and checks in on behalf of one patient', async () => {
  const admin = await signIn('admin'),
    doctor = await signIn('doctor');
  const person = {
    firstName: 'Nia',
    lastName: 'Jain',
    email: randomUUID() + '@example.test',
    password: 'ExampleForTest1',
  };
  const registerPatient = (user) => api.post('/api/admin/patients').set(user).send(person);
  await registerPatient(doctor).expect(403);
  const { body: profile } = await registerPatient(admin).expect(201);
  assert.equal(profile.role, 'patient');
  assert.equal(profile.password, undefined);
  await registerPatient(admin).expect(409);
  const patient = auth(
    (await api.post('/api/auth/login').send({ email: person.email, password: person.password }).expect(200))
      .body.token,
  );
  const slot = await selection(patient, 26);
  const { symptoms, ...details } = slot;
  await book(doctor, { ...details, patientId: profile.id }).expect(403);
  await book(admin, details).expect(400);
  await book(patient, { ...slot, patientId: profile.id }).expect(403);
  await book(admin, { ...details, patientId: details.doctorId }).expect(404);
  const payload = { ...details, patientId: profile.id };
  const row = (await book(admin, payload).expect(201)).body.appointment;
  assert.equal(row.patient.id, profile.id);
  assert.equal(row.events[0].by.role, 'admin');
  assert.equal(row.symptoms, undefined);
  assert.equal((await book(admin, payload).expect(200)).body.appointment.id, row.id);
  const otherId = (await api.get('/api/doctors').set(admin)).body[1].id;
  const slotsFor = (who, id) =>
    api
      .get('/api/doctors/' + otherId + '/availability')
      .query({ date: slot.date, patientId: id })
      .set(who);
  assert.ok(!(await slotsFor(admin, profile.id).expect(200)).body.slots.includes(slot.time));
  await slotsFor(doctor, profile.id).expect(403);
  await book(admin, { ...payload, doctorId: otherId, requestId: randomUUID() }).expect(409);
  await act(admin, row.id, 'check-in').expect(409);
  await pay(admin, row.id);
  const arrived = await act(admin, row.id, 'check-in').expect(200);
  assert.ok(arrived.body.checkedInAt);
  assert.equal(arrived.body.events.at(-1).by.role, 'admin');
  const shared = await getVisit(patient, row.id);
  assert.equal(shared.receipt.amount, 65000);
  assert.equal(shared.receipt.number, arrived.body.receipt.number);
  const intake = (who) =>
    api
      .patch('/api/appointments/' + row.id + '/intake')
      .set(who)
      .send({ symptoms: 'Fictional visit question' });
  await intake(admin).expect(403);
  await intake(patient).expect(200);
  assert.equal((await getVisit(doctor, row.id)).symptoms, 'Fictional visit question');
  assert.ok(!JSON.stringify(await getVisit(admin, row.id)).includes('Fictional visit question'));
  await act(doctor, row.id, 'start').expect(200);
  await intake(patient).expect(409);
});

test('closed days offer the next free time for this patient, including leave and existing visits', async () => {
  const patient = await register(),
    doctor = await signIn('doctor', 2);
  const me = (await api.get('/api/auth/me').set(doctor)).body;
  const date = (days) => nextDate(clinicDate(), days);
  const plan = { ...me.hours, leave: [date(28), date(29)] };
  const set = (body) =>
    api
      .put('/api/doctors/' + me.id + '/hours')
      .set(doctor)
      .send(body)
      .expect(200);
  await set(plan);
  try {
    const slot = await selection(patient, 30);
    await book(patient, slot).expect(201);
    const list = async (d) =>
      (
        await api
          .get('/api/doctors/' + me.id + '/availability')
          .set(patient)
          .query({ date: date(d) })
          .expect(200)
      ).body;
    const closed = await list(28);
    assert.deepEqual(closed.slots, []);
    const next = await list(30);
    assert.ok(!next.slots.includes(slot.time));
    assert.deepEqual(closed.nextAvailable, { date: date(30), time: next.slots[0] });
    assert.equal(next.nextAvailable, undefined);
    await set({ ...plan, leave: [date(90)] });
    assert.equal((await list(90)).nextAvailable, null);
  } finally {
    await set(me.hours);
  }
});

test('patients and doctors can replace initial passwords and end other sessions without changing sandbox logins', async () => {
  const email = randomUUID() + '@example.test',
    password = 'SyntheticPassword31!',
    newPassword = 'UpdatedPass74!';
  const first = (
    await api
      .post('/api/auth/register')
      .send({ firstName: 'Fictional', lastName: 'Patient', email, password })
      .expect(201)
  ).body;
  const session = auth(first.token);
  const login = (secret) => api.post('/api/auth/login').send({ email, password: secret });
  const other = auth((await login(password).expect(200)).body.token);
  const change = (who, currentPassword, next) =>
    api.put('/api/auth/password').set(who).send({ currentPassword, newPassword: next });
  await change(await signIn('doctor'), password, newPassword).expect(403);
  await change(session, 'incorrect password', newPassword).expect(400);
  await change(session, password, password).expect(400);
  await change(session, password, newPassword).expect(200);
  await api.get('/api/auth/me').set(session).expect(200);
  await api.get('/api/auth/me').set(other).expect(401);
  await login(password).expect(401);
  await login(newPassword).expect(200);
});

async function releaseForReview(days, date = clinicDate()) {
  const actors = await confirm(days);
  const { doctor, id } = actors;
  await act(doctor, id, 'start').expect(200);
  await act(doctor, id, 'draft', {
    revision: 0,
    summary: 'Private signed summary',
    instructions: 'Private instructions',
    medicines: [],
    followUp: date,
  }).expect(200);
  await act(doctor, id, 'sign', { revision: 1 }).expect(200);
  return actors;
}
test('follow-up requests reach one worklist, require deliberate staff outreach and reopen on cancellation', async () => {
  const { doctor, patient, id } = await releaseForReview(32);
  const admin = await signIn('admin'),
    other = await signIn('doctor', 1);
  const update = (actor, action, extra = {}) => act(actor, id, 'outreach', { action, ...extra });
  const inbox = async (actor) =>
    (await api.get('/api/notifications').set(actor).expect(200)).body.filter((a) => a.visitId === id);
  const due = await getVisit(admin, id);
  assert.equal(due.followUp.status, 'due');
  assert.equal(due.followUp.kind, 'review');
  assert.equal(due.records, undefined);
  assert.ok(!JSON.stringify(due).includes('Private instructions'));
  await update(other, 'claim').expect(404);
  await update(patient, 'claim').expect(403);
  await update(admin, 'request').expect(403);
  await update(patient, 'request').expect(200);
  assert.ok((await inbox(admin)).some((a) => a.title === 'Booking help requested'));
  const needsHelp = async () =>
    (await api.post('/api/ai/chat').set(admin).send({ message: 'Who needs booking help?' }).expect(200))
      .body;
  if (process.env.TEST_ASSISTANT) assert.ok((await needsHelp()).sources.some((s) => s.id === id));
  const owner = (await update(admin, 'claim').expect(200)).body.followUp.outreach.owner;
  assert.equal(owner.role, 'admin');
  await update(doctor, 'claim').expect(409);
  await update(doctor, 'invite').expect(409);
  await update(admin, 'invite', { message: 'Anything else' }).expect(400);
  const sent = (await update(admin, 'invite').expect(200)).body;
  assert.equal(sent.followUp.outreach.attempts, 1);
  assert.equal(sent.followUp.outreach.state, 'waiting');
  if (process.env.TEST_ASSISTANT) assert.ok(!(await needsHelp()).sources.some((s) => s.id === id));
  assert.equal(sent.followUp.outreach.nextCheck, nextDate(clinicDate(), 1));
  await update(admin, 'invite').expect(409);
  const alert = (await inbox(patient)).find((a) => a.title === 'Follow-up invitation');
  assert.equal(alert.body, due.followUp.invitation);
  await update(patient, 'decline').expect(200);
  assert.equal((await getVisit(admin, id)).followUp.status, 'declined');
  assert.ok(!(await inbox(patient)).some((a) => a.title === 'Follow-up due'));
  await update(admin, 'reopen').expect(403);
  const { symptoms, ...slot } = await selection(patient, 33);
  const params = { ...slot, followUpOf: id, patientId: due.patient.id };
  await book(admin, params).expect(409);
  await update(patient, 'reopen').expect(200);
  const child = (await book(admin, params).expect(201)).body.appointment;
  await update(admin, 'invite').expect(409);
  await pay(patient, child.id);
  assert.equal((await getVisit(patient, id)).followUp.status, 'scheduled');
  await api
    .patch('/api/appointments/' + child.id + '/cancel')
    .set(admin)
    .send({})
    .expect(200);
  const reopened = (await getVisit(doctor, id)).followUp;
  assert.equal(reopened.status, 'due');
  assert.equal(reopened.lastIssue, 'cancelled');
  assert.equal(reopened.outreach.state, 'open');
  await update(admin, 'release').expect(200);
  await update(doctor, 'claim').expect(200);
  await update(doctor, 'close').expect(400);
  await update(doctor, 'close', { reason: 'arranged-elsewhere' }).expect(200);
  assert.equal((await getVisit(patient, id)).followUp.status, 'closed');
  await update(patient, 'request').expect(200);
  assert.equal((await getVisit(admin, id)).followUp.outreach.state, 'requested');
});
test('a missed visit can be rebooked and a missed linked review only reopens its original work item', async (t) => {
  const { patient, id } = await confirm(34);
  const markMissed = async (ref) => {
    const row = await getVisit(patient, ref);
    t.mock.timers.enable({ apis: ['Date'], now: Date.parse(row.start) + 31 * 60000 });
    try {
      await act(await signIn('admin'), ref, 'missed').expect(200);
    } finally {
      t.mock.timers.reset();
    }
  };
  await markMissed(id);
  assert.equal((await getVisit(patient, id)).followUp.kind, 'missed');
  const rebook = async (day) =>
    (await book(patient, { ...(await selection(patient, day)), followUpOf: id }).expect(201)).body
      .appointment;
  const first = await rebook(35);
  await pay(patient, first.id);
  await markMissed(first.id);
  const reopened = await getVisit(patient, id);
  assert.equal(reopened.followUp.lastIssue, 'missed');
  assert.equal((await visits(patient)).filter((v) => v.followUp?.status === 'due').length, 1);
  const next = await rebook(36);
  assert.equal((await getVisit(patient, id)).followUp.visitId, next.id);
});

test(
  'visit history quotes only the latest signed sources in this patient and doctor relationship',
  { skip: !process.env.TEST_ASSISTANT },
  async () => {
    const { doctor, patient, id } = await releaseForReview(41);
    const otherDoctor = await signIn('doctor', 1),
      admin = await signIn('admin');
    const prior = {
      revision: 1,
      summary: 'The patient kept an evening journal.',
      instructions: 'Review the fictional journal before the visit.',
      medicines: [],
      followUp: '',
    };
    await act(doctor, id, 'draft', prior).expect(200);
    await act(doctor, id, 'sign', { revision: 2 }).expect(200);
    await act(doctor, id, 'draft', { ...prior, summary: 'Journal draft only', revision: 2 }).expect(200);
    const { id: otherId } = (await api.get('/api/auth/me').set(otherDoctor).expect(200)).body;
    const directory = (await api.get('/api/doctors').set(patient).expect(200)).body;
    assert.ok(directory.some((d) => d.id === otherId && d.name === 'Ishaan Mehta'));
    const extra = (
      await book(patient, { ...(await selection(patient, 42)), doctorId: otherId }).expect(201)
    ).body.appointment;
    await pay(patient, extra.id);
    await act(otherDoctor, extra.id, 'start').expect(200);
    await act(otherDoctor, extra.id, 'draft', {
      ...prior,
      revision: 0,
      summary: 'Journal at a different practice',
    }).expect(200);
    await act(otherDoctor, extra.id, 'sign', { revision: 1 }).expect(200);
    const next = (await book(patient, await selection(patient, 43)).expect(201)).body.appointment;
    const search = (actor, question, visitId = next.id) =>
      api
        .post('/api/appointments/' + visitId + '/history-search')
        .set(actor)
        .send({ question });
    await search(doctor, 'journal').expect(409);
    await pay(patient, next.id);
    await search(doctor, 'journal', extra.id).expect(404);
    await search(otherDoctor, 'journal').expect(404);
    await search(admin, 'journal').expect(403);
    await search(patient, 'journal').expect(403);
    const result = (await search(doctor, 'What did we discuss about the evening journal?').expect(200))
      .body;
    assert.equal(result.total, 1);
    assert.equal(result.sources[0].text, prior.summary);
    assert.ok(result.sources.every((row) => row.revision === 2 && row.id === id));
    assert.ok(!JSON.stringify(result).includes('Journal draft only'));
    assert.deepEqual((await search(doctor, 'Private signed summary').expect(200)).body.sources, []);
    assert.deepEqual((await search(doctor, 'Should I double my dose?').expect(200)).body.sources, []);
    const chat = async (user, message) =>
      (await api.post('/api/ai/chat').set(user).send({ message }).expect(200)).body;
    const instructions = await chat(patient, 'My latest instructions');
    assert.equal(instructions.quote, prior.instructions);
    assert.equal(instructions.sources[0].id, extra.id);
    assert.equal((await chat(admin, 'My latest instructions')).topic, 'unknown');
    assert.equal((await chat(patient, 'How do I book an appointment?')).destination, 'book');
    assert.equal((await chat(patient, 'How do I join a video call?')).destination, 'appointments');
    assert.equal((await chat(patient, 'Change reminder settings')).destination, 'profile');
  },
);

test(
  'message follow-up is scoped, changes on reply and never includes the message body in assistant results',
  { skip: !process.env.TEST_ASSISTANT },
  async () => {
    const { patient, doctor, id } = await confirm(47);
    const ask = async (actor) =>
      (
        await api
          .post('/api/ai/chat')
          .set(actor)
          .send({ message: 'Which conversations need a reply?' })
          .expect(200)
      ).body;
    const listed = async (actor) => (await ask(actor)).sources.some((s) => s.id === id);
    const admin = await signIn('admin');
    const other = await signIn('doctor', 1);
    const body = 'My private conversation.';
    await act(patient, id, 'messages', { body }).expect(200);
    const result = await ask(doctor);
    assert.equal(result.topic, 'replies');
    assert.ok(result.sources.some((s) => s.id === id));
    assert.equal(JSON.stringify(result).includes(body), false);
    assert.equal(await listed(other), false);
    assert.equal(await listed(patient), false);
    assert.equal((await ask(admin)).topic, 'unknown');
    assert.equal((await getVisit(admin, id)).messages, undefined);
    await act(admin, id, 'messages', { body }).expect(403);
    await act(doctor, id, 'messages', { body: 'Thanks!' }).expect(200);
    assert.equal(await listed(doctor), false);
    assert.equal(await listed(patient), true);
    await api
      .patch('/api/appointments/' + id + '/cancel')
      .set(patient)
      .expect(200);
    assert.equal(await listed(patient), false);
    await act(patient, id, 'messages', { body }).expect(409);
  },
);

test('the patient must review a private visit document before sharing it and only until consultation starts', async () => {
  const { patient, doctor, id } = await confirm(50);
  const [admin, other, outsider] = await Promise.all([signIn('admin'), signIn('doctor', 1), register()]);
  const document = {
    title: 'Prior referral',
    reference: 'RF-DEMO-47',
    documentDate: '2024-08-31',
    body: 'A private note from a previous appointment.',
    reviewed: true,
  };
  const send = (actor, data = document) => act(actor, id, 'preparation', data);
  const remove = (actor, filedAt) =>
    api
      .delete('/api/appointments/' + id + '/preparation')
      .set(actor)
      .send({ filedAt });
  await send(doctor).expect(403);
  await send(admin).expect(403);
  await send(outsider).expect(404);
  for (const override of [
    { reviewed: false },
    { body: ' ' },
    { documentDate: '2024-02-30' },
    { body: 'Q'.repeat(8001) },
  ])
    await send(patient, { ...document, ...override }).expect(400);
  const { body: shared } = await send(patient).expect(200);
  const { filedAt } = shared.preparation;
  assert.ok(filedAt);
  assert.equal(shared.preparation.title, document.title);
  assert.equal((await getVisit(doctor, id)).preparation.body, document.body);
  assert.equal((await getVisit(doctor, id)).records.length, 0);
  await api
    .get('/api/appointments/' + id)
    .set(other)
    .expect(404);
  const activity = (await api.get('/api/notifications').set(admin).expect(200)).body;
  const adminView = await getVisit(admin, id);
  assert.equal(adminView.preparation, undefined);
  for (const text of [document.body, document.reference, document.title]) {
    assert.ok(!JSON.stringify([activity, adminView]).includes(text));
  }
  await send(patient).expect(409);
  await remove(doctor, filedAt).expect(403);
  await remove(patient, '2022-07-01T00:00:00.000Z').expect(409);
  await remove(patient, filedAt).expect(200);
  assert.equal((await getVisit(doctor, id)).preparation, undefined);
  const file = await send(patient, { ...document, reference: '', documentDate: '' }).expect(200);
  await act(doctor, id, 'start').expect(200);
  await remove(patient, file.body.preparation.filedAt).expect(409);
  await send(patient).expect(409);
  assert.equal((await getVisit(doctor, id)).preparation.body, document.body);
});

test('correcting a note retains a snooze and the original recheck even after its date passes', async (t) => {
  const { patient, id, doctor } = await confirm(61);
  const start = nextDate(clinicDate(), -1);
  const at = Date.parse(start + 'T23:00:14+05:30');
  t.mock.timers.enable({ apis: ['Date'], now: at });
  const med = { name: 'Example R', instructions: 'Sample only', times: ['23:00'], days: 1, start };
  const contents = { instructions: 'Sample instructions', medicines: [med], followUp: start };
  async function release(revision, changes = {}, expected = 200) {
    const draft = { ...contents, summary: 'Note version ' + (revision + 1), revision, ...changes };
    await act(doctor, id, 'draft', draft).expect(200);
    return (await act(doctor, id, 'sign', { revision: revision + 1 }).expect(expected)).body;
  }
  await act(doctor, id, 'start').expect(200);
  const initial = await release(0);
  const entry = initial.doses[0];
  await act(patient, id, 'dose', { id: entry.id, status: 'snooze' }).expect(200);
  const corrected = await release(1);
  assert.equal(corrected.doses.length, 1);
  assert.equal(corrected.doses[0].id, entry.id);
  assert.equal(corrected.doses[0].remindAt, new Date(at + 10 * 60000).toISOString());
  assert.equal(corrected.doses[0].revision, 2);
  t.mock.timers.setTime(at + 2 * 3600000);
  const later = await release(2);
  assert.equal(later.followUp.date, start);
  assert.equal(later.doses[0].id, entry.id);
  assert.equal(later.doses[0].at, entry.at);
  assert.equal(later.records.length, 3);
  await release(3, { followUp: nextDate(start, -1) }, 400);
  await release(4, { medicines: [{ ...med, name: 'A different expired item' }] }, 400);
  const unchanged = await getVisit(patient, id);
  assert.equal(unchanged.records.length, 3);
  assert.equal(unchanged.doses[0].id, entry.id);
  const fresh = await release(5, { medicines: [{ ...med, start: nextDate(start, 3) }] });
  assert.equal(fresh.doses.length, 1);
  assert.notEqual(fresh.doses[0].id, entry.id);
});

test('directory times respect both calendars and reveal only openings to the patient or reception', async () => {
  const [patient, other, admin, doctor] = await Promise.all([
    register(),
    register(),
    signIn('admin'),
    signIn('doctor'),
  ]);
  const day = nextDate(clinicDate(), 71);
  const openings = (actor, query = {}) =>
    api
      .get('/api/directory/openings')
      .set(actor)
      .query({ date: day, ...query });
  const before = (await openings(patient).expect(200)).body;
  const [a, b] = before;
  const time = a.slots.find((t) => b.slots.includes(t));
  assert.ok(time);
  const {
    body: { appointment },
  } = await book(patient, {
    doctorId: a.doctorId,
    date: day,
    time,
    symptoms: 'Private fictional note',
    requestId: randomUUID(),
  }).expect(201);
  const own = (await openings(patient).expect(200)).body;
  const theirs = (await openings(other).expect(200)).body;
  for (const entry of own) {
    assert.deepEqual(Object.keys(entry).sort(), ['doctorId', 'slots']);
    assert.ok(!entry.slots.includes(time));
    const response = await api
      .get('/api/doctors/' + entry.doctorId + '/availability')
      .set(patient)
      .query({ date: day })
      .expect(200);
    assert.deepEqual(response.body.slots, entry.slots);
  }
  assert.ok(!theirs.find((r) => r.doctorId === a.doctorId).slots.includes(time));
  assert.ok(theirs.find((r) => r.doctorId === b.doctorId).slots.includes(time));
  const patientId = appointment.patient.id;
  assert.deepEqual((await openings(admin, { patientId }).expect(200)).body, own);
  await openings(other, { patientId }).expect(403);
  await openings(admin, { patientId: a.doctorId }).expect(404);
  await openings(admin).expect(400);
  await openings(doctor).expect(403);
  await openings(patient, { date: nextDate(clinicDate(), 91) }).expect(400);
  await openings(patient, { date: '2027-02-30' }).expect(400);
  await api
    .patch('/api/appointments/' + appointment.id + '/cancel')
    .set(patient)
    .expect(200);
  assert.deepEqual((await openings(patient).expect(200)).body, before);
});

test(
  'patient assistant offers real times and never holds a slot or guesses a different request',
  { skip: !process.env.TEST_ASSISTANT },
  async () => {
    const patient = await register();
    const date = nextDate(clinicDate(), 75);
    const message = 'Find a slot with Aditi Rao on ' + date;
    const ask = async (question, actor = patient) =>
      (await api.post('/api/ai/chat').set(actor).send({ message: question }).expect(200)).body;
    const first = await ask(message);
    assert.equal(first.topic, 'openings');
    assert.equal(first.date, date);
    assert.equal(first.destination, 'book');
    assert.equal(first.openings.length, 1);
    const [slot] = first.openings;
    assert.deepEqual(slot, {
      doctorId: slot.doctorId,
      name: 'Aditi Rao',
      specialty: 'General medicine',
      fee: 65000,
      time: '09:00',
    });
    assert.equal((await visits(patient)).length, 0);
    const other = (await api.get('/api/doctors').set(patient)).body.find((d) => d.id !== slot.doctorId);
    await book(patient, {
      date,
      time: slot.time,
      doctorId: other.id,
      requestId: randomUUID(),
      symptoms: 'Other visit',
    }).expect(201);
    assert.equal((await ask(message)).openings[0].time, '09:30');
    assert.deepEqual((await ask(message + ' at 09:00')).openings, []);
    assert.equal((await ask('Is Dr. Rao free on ' + date + ' after 3 pm?')).openings[0].time, '15:30');
    const afternoon = await ask('Which doctors are available tomorrow afternoon?');
    assert.equal(afternoon.date, nextDate(clinicDate(), 1));
    assert.ok(afternoon.openings.length > 0 && afternoon.openings.length <= 4);
    assert.ok(afternoon.openings.every((o) => o.time >= '12:00' && o.time < '17:00'));
    assert.deepEqual((await ask('Is Dr. Nobody available tomorrow?')).openings, []);
    assert.deepEqual((await ask('Who has openings next Friday?')).openings, []);
    assert.deepEqual((await ask('Is Dr. Rao free tomorrow after 3?')).openings, []);
    assert.equal((await ask(message, await signIn('doctor'))).openings, undefined);
    assert.equal((await visits(patient)).length, 1);
  },
);

test(
  'a visit question stays with the patient, signed revision, self-reports and linked recheck',
  { skip: !process.env.TEST_ASSISTANT },
  async () => {
    const { patient, id } = await reserve(79);
    const [doctor, admin, other] = await Promise.all([signIn('doctor'), signIn('admin'), register()]);
    const ask = (user, message, revision = 1) => act(user, id, 'ask', { message, revision });
    const question = 'What did my doctor prescribe?';
    await ask(patient, question).expect(409);
    await pay(patient, id);
    await act(doctor, id, 'start').expect(200);
    const date = nextDate(clinicDate(), 4);
    const note = {
      summary: 'Review the sample journal',
      instructions: 'Bring the fictional journal.',
      followUp: date,
      medicines: [
        {
          name: 'Example AM',
          instructions: 'Synthetic reminder',
          times: ['09:00'],
          start: nextDate(clinicDate(), 1),
          days: 2,
        },
      ],
    };
    await act(doctor, id, 'draft', { ...note, revision: 0 }).expect(200);
    await ask(patient, question).expect(409);
    await act(doctor, id, 'sign', { revision: 1 }).expect(200);
    await ask(other, question).expect(404);
    await ask(doctor, question).expect(403);
    await ask(admin, question).expect(403);
    const result = async (message, rev = 1) => (await ask(patient, message, rev).expect(200)).body;
    const prescription = await result(question);
    assert.equal(prescription.visitId, id);
    assert.equal(prescription.revision, 1);
    assert.equal(prescription.section, 'prescription');
    assert.equal(prescription.quote, 'Example AM');
    assert.equal((await result('What were my instructions?')).quote, note.instructions);
    assert.equal((await result('Show my visit summary')).quote, note.summary);
    assert.match((await result('When is my follow-up?')).text, /No time is booked/);
    assert.equal((await result('Which medicines did I mark as taken today?')).entries.length, 0);
    for (const message of [
      'Should I change my dose?',
      'My receipts',
      'Is Dr. Rao free tomorrow after 3 pm?',
    ]) {
      const response = await result(message);
      assert.equal(response.section, 'unsupported');
      assert.equal(response.quote, undefined);
      assert.equal(response.entries, undefined);
    }
    await act(doctor, id, 'draft', {
      ...note,
      revision: 1,
      instructions: 'Unreleased',
      medicines: [],
    }).expect(200);
    assert.equal((await result('What were my instructions?')).quote, note.instructions);
    await act(doctor, id, 'sign', { revision: 2 }).expect(200);
    await ask(patient, question, 1).expect(409);
    assert.equal((await result(question, 2)).quote, undefined);
    const slot = await selection(patient, 4);
    const {
      body: { appointment: next },
    } = await book(patient, { ...slot, followUpOf: id }).expect(201);
    assert.match((await result('When is my follow-up?', 2)).text, /reserved/i);
    await pay(patient, next.id);
    const linked = await result('When is my follow-up?', 2);
    assert.match(linked.text, /scheduled/i);
    assert.ok(linked.text.includes(date) && linked.text.includes(slot.time));
    assert.equal((await visits(patient)).length, 2);
  },
);
