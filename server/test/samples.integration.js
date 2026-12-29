import { afterEach, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import mongoose from 'mongoose';
import request from 'supertest';
import { createClinic } from '../src/clinic/app.js';
import { clinicDate, nextDate } from '../src/clinic/common.js';

let clinic, api;
async function launch(options) {
  if (clinic) await clinic.close();
  clinic = await createClinic(options);
  api = request(clinic.server);
}
let dbName;
beforeEach(async () => {
  assert.ok(process.env.TEST_MONGO);
  dbName = 'clinic_samples_' + randomUUID().replaceAll('-', '');
  await mongoose.connect(process.env.TEST_MONGO, { dbName });
});
afterEach(async () => {
  if (clinic) await clinic.close();
  clinic = undefined;
  if (mongoose.connection.name === dbName) await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
});
async function login(role, index = 0) {
  const { body } = await api.post('/api/auth/demo').send({ role, index }).expect(200);
  return { Authorization: 'Bearer ' + body.token };
}
async function appointments(headers) {
  return (await api.get('/api/appointments').set(headers).expect(200)).body;
}
async function register() {
  const { body } = await api
    .post('/api/auth/register')
    .send({
      email: randomUUID() + '@example.test',
      password: randomUUID(),
      firstName: 'Riya',
      lastName: 'Example',
    })
    .expect(201);
  return { Authorization: 'Bearer ' + body.token };
}

test('a sandbox can start empty and a non-sandbox never provisions examples', async () => {
  await launch({ sandbox: true, sampleVisits: false });
  const patient = await login('patient');
  assert.deepEqual(await appointments(patient), []);
  await launch({ sandbox: false, sampleVisits: true });
  assert.deepEqual(await appointments(patient), []);
});

test('enabling examples leaves a practice with existing appointments untouched', async () => {
  await launch({ sandbox: true, sampleVisits: false });
  const own = await register();
  const {
    body: [doctor],
  } = await api.get('/api/doctors').set(own).expect(200);
  const date = nextDate(clinicDate(), 1);
  const { body } = await api
    .get('/api/doctors/' + doctor.id + '/availability')
    .query({ date })
    .set(own)
    .expect(200);
  const opening = body.nextAvailable || { date, time: body.slots[0] };
  const {
    body: { appointment },
  } = await api
    .post('/api/appointments')
    .set(own)
    .send({
      ...opening,
      doctorId: doctor.id,
      requestId: randomUUID(),
      symptoms: 'First registered visit',
    })
    .expect(201);
  await launch({ sandbox: true, sampleVisits: true });
  assert.deepEqual(
    (await appointments(await login('admin'))).map((v) => v.id),
    [appointment.id],
  );
  assert.deepEqual(await appointments(await login('patient')), []);
});

test('sample history belongs only to the shared personas, stays private and survives a restart', async () => {
  const config = { sandbox: true, sampleVisits: true };
  await launch(config);
  const patient = await login('patient');
  const initial = await appointments(patient);
  const completed = initial.filter((v) => v.status === 'completed');
  const maya = initial[0].patient.id;
  assert.equal(completed.length, 4);
  assert.ok(
    completed.every((v) => v.sample && v.records.length === 1 && v.records[0].signedBy === v.doctor.name),
  );
  assert.ok(
    completed.every(
      (v) => v.receipt?.sandbox && v.paymentStatus === 'paid' && v.receipt.amount === v.amount,
    ),
  );
  assert.ok(
    completed.some((v) => v.doses.some((d) => d.status === 'scheduled') && v.followUp?.status === 'due'),
  );
  for (const index of [0, 1, 2]) {
    const visits = await appointments(await login('doctor', index));
    assert.equal(
      visits.filter((v) => v.patient.id === maya && v.records?.length).length,
      index === 0 ? 2 : 1,
    );
    assert.equal(new Set(visits.map((v) => v.doctor.id)).size, 1);
  }
  const staff = await appointments(await login('admin'));
  assert.equal(staff.filter((v) => v.patient.id === maya).length, initial.length);
  assert.equal(new Set(staff.map((v) => v.doctor.id)).size, 12);
  assert.equal(new Set(staff.map((v) => v.patient.id)).size, 18);
  assert.ok(staff.filter((v) => v.date === clinicDate()).length >= 6);
  assert.ok(staff.some((v) => v.paymentStatus === 'review'));
  assert.ok(staff.some((v) => v.paymentStatus === 'refunded'));
  assert.ok(staff.some((v) => v.status === 'missed'));
  const lab = (
    await api
      .get('/api/care')
      .set(await login('lab'))
      .expect(200)
  ).body;
  assert.ok(
    ['ordered', 'collected', 'verified', 'reviewed'].every((status) =>
      lab.orders.some((o) => o.status === status),
    ),
  );
  const pharmacy = (
    await api
      .get('/api/care')
      .set(await login('pharmacy'))
      .expect(200)
  ).body;
  assert.ok(
    ['ready', 'partial', 'fulfilled'].every((status) =>
      pharmacy.medicines.some((m) => m.status === status),
    ),
  );
  const second = await appointments(await login('patient', 1));
  assert.ok(second.some((v) => v.messages.length >= 2 && v.records.length));
  assert.ok(second.every((v) => v.patient.id !== maya));
  assert.ok(
    staff.every(
      (v) => v.sample && !('records' in v) && !('symptoms' in v) && !('messages' in v) && !('doses' in v),
    ),
  );
  const own = await register();
  assert.deepEqual(await appointments(own), []);
  await api
    .get('/api/appointments/' + completed[0].id)
    .set(own)
    .expect(404);
  await launch(config);
  const reloaded = await appointments(patient);
  assert.equal((await appointments(await login('admin'))).length, staff.length);
  assert.deepEqual(reloaded.map((v) => v.id).sort(), initial.map((v) => v.id).sort());
  assert.equal(
    reloaded.find((v) => v.id === completed[0].id).records[0].signedAt,
    completed[0].records[0].signedAt,
  );
  assert.deepEqual(await appointments(own), []);
});

test('the upcoming sample holds a real slot and a cancelled example stays refunded after restart', async () => {
  const config = { sandbox: true, sampleVisits: true };
  await launch(config);
  const patient = await login('patient');
  const rows = await appointments(patient);
  const booked = rows.filter((v) => v.status === 'confirmed');
  assert.equal(booked.length, 1);
  const [visit] = booked;
  assert.ok(visit.sample && visit.receipt?.sandbox && new Date(visit.start) > new Date());
  const slots = async () =>
    (
      await api
        .get('/api/doctors/' + visit.doctor.id + '/availability')
        .query({ date: visit.date })
        .set(patient)
        .expect(200)
    ).body.slots;
  assert.ok(!(await slots()).includes(visit.time));
  const { body: cancelled } = await api
    .patch('/api/appointments/' + visit.id + '/cancel')
    .set(patient)
    .expect(200);
  assert.equal(cancelled.paymentStatus, 'refunded');
  assert.ok(cancelled.receipt.refundedAt);
  assert.ok((await slots()).includes(visit.time));
  await launch(config);
  const saved = await appointments(patient);
  assert.equal(saved.length, rows.length);
  assert.equal(saved.find((v) => v.id === visit.id).receipt.refundedAt, cancelled.receipt.refundedAt);
  assert.equal(saved.filter((v) => v.status === 'confirmed').length, 0);
});
