// Run on a Linux Docker host. Only the disposable database below is restarted.
import { execFileSync } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import request from 'supertest';
import { createClinic } from '../src/clinic/app.js';
import { clinicDate, nextDate } from '../src/clinic/common.js';

const id = 'healthsync-restart-' + randomUUID();
const docker = (...args) => execFileSync('docker', args, { encoding: 'utf8' }).trim();
const accessCode = randomBytes(16).toString('hex');
const access = { 'X-Clinic-Access': accessCode };
let container, network, clinic;

async function open() {
  const ip = docker(
    'inspect',
    '--format',
    '{{range .NetworkSettings.Networks}}{{.IPAddress}}{{end}}',
    container,
  );
  assert.ok(ip);
  await mongoose.connect('mongodb://' + ip + ':27017/clinic_restart_test', {
    serverSelectionTimeoutMS: 20000,
  });
  clinic = await createClinic({ sandbox: true, accessCode });
  return request(clinic.server);
}
async function close() {
  if (clinic) await clinic.close();
  clinic = undefined;
  await mongoose.disconnect();
}
try {
  network = docker('network', 'create', '--internal', id);
  container = docker(
    'run',
    '--detach',
    '--network',
    id,
    '--name',
    id,
    'mongo:7.0',
    'mongod',
    '--bind_ip_all',
    '--wiredTigerCacheSizeGB',
    '0.25',
  );
  const before = await open();
  await before.post('/api/auth/demo').send({ role: 'patient' }).expect(403);
  await before.post('/api/auth/register').send({}).expect(403);
  const patient = (await before.post('/api/auth/demo').set(access).send({ role: 'patient' }).expect(200))
    .body;
  const headers = { Authorization: 'Bearer ' + patient.token };
  const [doctor] = (await before.get('/api/doctors').set(headers).expect(200)).body;
  const booking = {
    doctorId: doctor.id,
    date: nextDate(clinicDate(), 2),
    time: '10:30',
    requestId: randomUUID(),
    symptoms: 'Restart test only',
  };
  const visit = (await before.post('/api/appointments').set(headers).send(booking).expect(201)).body
    .appointment;
  const path = '/api/appointments/' + visit.id;
  const attempt = { scenario: 'delayed', requestId: randomUUID() };
  const initial = (
    await before
      .post(path + '/pay')
      .set(headers)
      .send(attempt)
      .expect(200)
  ).body;
  assert.equal(initial.paymentStatus, 'review');
  assert.equal(initial.receipt, undefined);
  await close();
  docker('restart', container);
  const after = await open();
  const rows = (await after.get('/api/appointments').set(headers).expect(200)).body;
  assert.equal(rows.length, 1);
  assert.equal(rows[0].id, visit.id);
  assert.equal(rows[0].paymentStatus, 'review');
  const settled = (
    await after
      .post(path + '/reconcile')
      .set(headers)
      .send({})
      .expect(200)
  ).body;
  assert.equal(settled.paymentStatus, 'paid');
  const retry = (
    await after
      .post(path + '/pay')
      .set(headers)
      .send(attempt)
      .expect(200)
  ).body;
  assert.equal(retry.receipt.number, settled.receipt.number);
  assert.equal(retry.events.filter((e) => e.action === 'Payment verified').length, 1);
  const doctorLogin = (await after.post('/api/auth/demo').set(access).send({ role: 'doctor' }).expect(200))
    .body;
  const staff = { Authorization: 'Bearer ' + doctorLogin.token };
  await after
    .post(path + '/start')
    .set(staff)
    .send({})
    .expect(200);
  await after
    .post(path + '/prepare')
    .set(staff)
    .send({})
    .expect(503);
  await after
    .post(path + '/draft')
    .set(staff)
    .send({ summary: 'Synthetic', instructions: 'Example', followUp: '', medicines: [], revision: 0 })
    .expect(200);
  await after
    .post(path + '/sign')
    .set(staff)
    .send({ revision: 1 })
    .expect(200);
  const released = (await after.get(path).set(headers).expect(200)).body;
  assert.equal(released.records[0].summary, 'Synthetic');
  console.log(
    'Passed access gate, application and database restart, durable reconciliation, and manual care during assistant outage.',
  );
} finally {
  try {
    await close();
  } finally {
    if (container) {
      docker('container', 'stop', container);
      docker('container', 'remove', '--volumes', container);
    }
    if (network) docker('network', 'remove', network);
  }
}
