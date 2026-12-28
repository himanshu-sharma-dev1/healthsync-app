import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import mongoose from 'mongoose';
import request from 'supertest';
import { createClinic } from '../src/clinic/app.js';
import { Visit } from '../src/clinic/visits.js';
import { atClinic, nextDate, clinicDate } from '../src/clinic/common.js';

test('reports scope by practice and count only paired waits, decided attendance and dated cash movements', async (t) => {
  const dbName = 'clinic_reports_' + randomUUID().replaceAll('-', '');
  await mongoose.connect(process.env.TEST_MONGO, { dbName });
  const clinic = await createClinic({ sandbox: true, assistantUrl: process.env.TEST_ASSISTANT });
  t.after(async () => {
    await clinic.close();
    if (mongoose.connection.name === dbName) await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  });
  const api = request(clinic.server);
  const signIn = async (role, index = 0) => {
    const { body } = await api.post('/api/auth/demo').send({ role, index }).expect(200);
    return { user: body.user, headers: { Authorization: 'Bearer ' + body.token } };
  };
  const [admin, patient, doctor, other] = await Promise.all([
    signIn('admin'),
    signIn('patient'),
    signIn('doctor'),
    signIn('doctor', 1),
  ]);
  const day = clinicDate(),
    yesterday = nextDate(day, -1),
    tomorrow = nextDate(day, 1);
  const add = (status, time, fields = {}) =>
    Visit.create({
      doctor: doctor.user,
      patient: patient.user,
      status,
      time,
      date: day,
      start: atClinic(day, time),
      requestId: randomUUID(),
      symptoms: 'Private complaint',
      ...fields,
    });
  const events = [{ action: 'Consultation started', at: atClinic(day, '11:00') }];
  await add('completed', '11:00', {
    checkedInAt: atClinic(day, '10:48'),
    events,
    followUp: { date: day, status: 'due' },
    receipt: { amount: 65000, paidAt: atClinic(yesterday, '20:30') },
  });
  await add('completed', '12:00', { events, receipt: { amount: 65000, paidAt: atClinic(day, '09:00') } });
  await add('missed', '13:00');
  await add('cancelled', '13:30', {
    receipt: { amount: 60000, paidAt: atClinic(yesterday, '20:00'), refundedAt: atClinic(day, '00:15') },
  });
  await add('confirmed', '14:00', { checkedInAt: atClinic(day, '13:52') });
  await add('reserved', '14:30', { paymentStatus: 'review' });
  await add('expired', '15:00');
  await add('completed', '16:00', { doctor: other.user, events, checkedInAt: atClinic(day, '11:02') });
  const report = (who, query = {}) =>
    api
      .get('/api/reports')
      .set(who.headers)
      .query({ from: day, to: day, ...query });
  await report(patient).expect(403);
  await report(admin, { from: tomorrow }).expect(400);
  await report(doctor, { doctorId: other.user.id }).expect(403);
  const all = (await report(admin).expect(200)).body;
  assert.equal(all.days.length, 1);
  assert.equal(all.totals.completed, 3);
  assert.equal(all.totals.missed, 1);
  assert.equal(all.totals.cancelled, 1);
  assert.equal(all.totals.noShowPercent, 25);
  assert.equal(all.totals.waitSamples, 1);
  assert.equal(all.totals.meanWait, 12);
  assert.equal(all.totals.paid, 65000);
  assert.equal(all.totals.refunded, 60000);
  assert.equal(all.totals.net, 5000);
  assert.equal(all.totals.checkedIn, 1);
  assert.equal(all.totals.review, 1);
  assert.equal(all.totals.held, 1);
  assert.equal(all.totals.openFollowUps, 2);
  assert.equal(all.totals.unassigned, 2);
  for (const value of [patient.user.name, patient.user.id, 'Private complaint', patient.user.email])
    assert.ok(!JSON.stringify(all).includes(value));
  const mine = (await report(doctor).expect(200)).body;
  assert.deepEqual((await report(admin, { doctorId: doctor.user.id }).expect(200)).body, mine);
  assert.equal(mine.totals.noShowPercent, 33.3);
  const yesterdayOnly = (await report(admin, { from: yesterday, to: yesterday }).expect(200)).body;
  assert.equal(yesterdayOnly.totals.net, 125000);
  assert.equal(yesterdayOnly.totals.noShowPercent, null);
  assert.equal(yesterdayOnly.totals.meanWait, null);
  const range = (await report(admin, { from: yesterday, to: tomorrow }).expect(200)).body;
  assert.equal(range.days.length, 3);
  assert.equal(range.totals.paid, 190000);
  if (process.env.TEST_ASSISTANT) {
    const ask = async (who) =>
      (
        await api
          .post('/api/ai/chat')
          .set(who.headers)
          .send({ message: 'Show wait times and no-shows today' })
          .expect(200)
      ).body;
    const ops = await ask(admin);
    assert.equal(ops.destination, 'reports');
    assert.match(ops.text, /12 min/);
    assert.match(ops.text, /1 of 4/);
    assert.ok(!ops.text.includes(patient.user.name));
    assert.deepEqual(ops.sources, []);
    assert.equal((await ask(patient)).topic, 'unknown');
  }
});
