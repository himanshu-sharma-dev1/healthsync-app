import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import mongoose from 'mongoose';
import request from 'supertest';
import { clinicDate, nextDate, atClinic } from '../src/clinic/common.js';
import { createClinic } from '../src/clinic/app.js';
import { deliverDue } from '../src/clinic/notifications.js';
import { deliverMail } from '../src/clinic/deliveries.js';
import { Visit } from '../src/clinic/visits.js';

test('quiet hours delay reminders across midnight while signed times stay fixed and reports are correctable', async (t) => {
  const dbName = 'clinic_reminders_' + randomUUID().replaceAll('-', '');
  await mongoose.connect(process.env.TEST_MONGO, { dbName });
  const clinic = await createClinic({ sandbox: true });
  t.after(async () => {
    t.mock.timers.reset();
    await clinic.close();
    if (mongoose.connection.name === dbName) await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  });
  const day = nextDate(clinicDate(), 3),
    tomorrow = nextDate(day, 1);
  t.mock.timers.enable({ apis: ['Date'], now: atClinic(day, '22:00').getTime() });
  const at = (date, time) => t.mock.timers.setTime(atClinic(date, time).getTime());
  const api = request(clinic.server);
  const session = async (role) => ({
    Authorization: 'Bearer ' + (await api.post('/api/auth/demo').send({ role }).expect(200)).body.token,
  });
  const patient = await session('patient'),
    doctor = await session('doctor');
  const doctorId = (await api.get('/api/doctors').set(patient)).body[0].id;
  const prefs = {
    phone: '',
    emergencyContact: '',
    allergies: [],
    conditions: [],
    medicalHistory: '',
    reminderOptIn: true,
    reminderChannel: 'in-app',
    reminderLanguage: 'hi',
    quietStart: '22:00',
    quietEnd: '06:00',
  };
  const set = (fields = {}) =>
    api
      .put('/api/auth/profile')
      .set(patient)
      .send({ ...prefs, ...fields });
  await set({ quietEnd: '22:00' }).expect(400);
  await set({ quietStart: '' }).expect(400);
  await set({ reminderChannel: 'sms' }).expect(400);
  assert.equal((await set().expect(200)).body.quietEnd, '06:00');
  const { id } = (
    await api
      .post('/api/appointments')
      .set(patient)
      .send({ doctorId, date: tomorrow, time: '12:30', symptoms: 'Test', requestId: randomUUID() })
      .expect(201)
  ).body.appointment;
  const visit = '/api/appointments/' + id;
  const act = (who, action, data = {}) =>
    api
      .post(visit + '/' + action)
      .set(who)
      .send(data);
  await act(patient, 'pay', { requestId: randomUUID(), scenario: 'approved' }).expect(200);
  await act(doctor, 'start').expect(200);
  const medicine = {
    name: 'Synthetic example',
    instructions: 'Fictional entry',
    times: ['22:00'],
    days: 1,
    start: day,
  };
  const draft = {
    revision: 0,
    summary: 'Example',
    instructions: 'Example',
    followUp: '',
    medicines: [medicine, { ...medicine, start: tomorrow, times: ['06:30', '07:00'] }],
  };
  await act(doctor, 'draft', draft).expect(200);
  await act(doctor, 'sign', { revision: 1 }).expect(200);
  const alerts = async () =>
    (await api.get('/api/notifications').set(patient).expect(200)).body.filter(
      (a) => a.kind === 'medicine',
    );
  await deliverDue();
  const v = await Visit.findById(id);
  assert.equal(v.doses[0].at.toISOString(), atClinic(day, '22:00').toISOString());
  assert.equal(v.nextReminder.toISOString(), atClinic(tomorrow, '06:00').toISOString());
  assert.equal((await alerts()).length, 0);
  at(tomorrow, '05:59');
  await deliverDue();
  assert.equal((await alerts()).length, 0);
  at(tomorrow, '06:00');
  await deliverDue();
  assert.equal((await alerts())[0].title, 'दवा की याद');
  assert.equal((await alerts())[0].doseId, v.doses[0].id);
  assert.equal((await alerts())[0].scheduledAt, v.doses[0].at.toISOString());
  assert.ok(!(await api.get('/api/notifications').set(doctor).expect(200)).body.some((a) => a.doseId));
  assert.ok(!(await Visit.findById(id)).outbox.some((job) => job.doseId));
  const dose = v.doses[0].id;
  await act(patient, 'dose', { id: dose, status: 'taken' }).expect(200);
  const change = (who, previous, status) => act(who, 'dose-correction', { id: dose, previous, status });
  await change(doctor, 'taken', 'skipped').expect(403);
  await change(patient, 'skipped', 'taken').expect(409);
  await change(patient, 'taken', 'skipped').expect(200);
  const history = (await api.get(visit).set(doctor).expect(200)).body.doses[0];
  assert.equal(history.status, 'skipped');
  assert.equal(history.changes.at(-1).from, 'taken');
  assert.equal(history.changes.at(-1).to, 'skipped');
  await change(patient, 'skipped', 'scheduled').expect(200);
  assert.equal((await alerts()).length, 0);
  await set({ reminderChannel: 'mail', reminderLanguage: 'en' }).expect(200);
  at(tomorrow, '06:30');
  await deliverDue();
  assert.equal((await alerts()).length, 0);
  const deliveries = [];
  const send = async (...message) => deliveries.push(message);
  await deliverMail(send);
  const sent = (await Visit.findById(id)).outbox.filter((job) => job.doseId && job.status === 'accepted');
  assert.equal(sent.length, 1);
  assert.ok(!JSON.stringify(deliveries).includes(medicine.name));
  at(tomorrow, '07:00');
  await deliverDue();
  await set({ reminderOptIn: false }).expect(200);
  await deliverMail(send);
  assert.equal(
    (await Visit.findById(id)).outbox.filter((job) => job.doseId && job.status === 'cancelled').length,
    1,
  );
  const {
    body: { appointment },
  } = await api
    .post('/api/appointments')
    .set(patient)
    .send({ doctorId, date: tomorrow, time: '09:00', symptoms: 'Synthetic', requestId: randomUUID() })
    .expect(201);
  await api
    .post('/api/appointments/' + appointment.id + '/pay')
    .set(patient)
    .send({ requestId: randomUUID(), scenario: 'approved' })
    .expect(200);
  const appointmentAlert = async () =>
    (await Visit.findById(appointment.id)).outbox.find((job) => job.kind === 'Appointment reminder');
  const getUpcoming = async () =>
    (await api.get('/api/notifications').set(patient).expect(200)).body.filter(
      (a) => a.kind === 'appointment-reminder',
    );
  await set({ quietStart: '07:45', quietEnd: '08:30', reminderChannel: 'both' }).expect(200);
  at(tomorrow, '08:00');
  await deliverMail(send);
  const held = await appointmentAlert();
  assert.equal(held.deferred, true);
  assert.equal(held.tries, 0);
  assert.equal(held.due.toISOString(), atClinic(tomorrow, '08:30').toISOString());
  assert.equal((await getUpcoming()).length, 0);
  at(tomorrow, '08:15');
  await set({ quietStart: '07:45', quietEnd: '08:10', reminderChannel: 'both' }).expect(200);
  await deliverMail(send);
  assert.equal((await appointmentAlert()).status, 'accepted');
  assert.equal((await appointmentAlert()).tries, 1);
  assert.equal((await getUpcoming()).length, 1);
  await api
    .post('/api/appointments/' + appointment.id + '/check-in')
    .set(patient)
    .send({})
    .expect(200);
  assert.equal((await getUpcoming()).length, 0);
});
