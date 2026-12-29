import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import mongoose from 'mongoose';
import request from 'supertest';
import { createClinic } from '../src/clinic/app.js';
import { clinicDate, nextDate } from '../src/clinic/common.js';

const dbName = 'clinic_practice_' + randomUUID().replaceAll('-', '');
const passwords = Object.fromEntries(
  ['maya', 'aditi', 'vikram', 'neel', 'kavya'].map((key) => [key, randomUUID()]),
);
const options = {
  sandbox: false,
  sampleVisits: true,
  practiceAccounts: passwords,
  publicUrl: 'https://example.test',
};
let clinic, api;
async function boot(extra = {}) {
  if (clinic) await clinic.close();
  clinic = await createClinic({ ...options, ...extra });
  api = request(clinic.server);
}
before(async () => {
  assert.ok(process.env.TEST_MONGO);
  await mongoose.connect(process.env.TEST_MONGO, { dbName });
  await boot();
});
after(async () => {
  if (clinic) await clinic.close();
  if (mongoose.connection.name === dbName) await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
});
async function auth(name) {
  const { body } = await api
    .post('/api/auth/login')
    .send({ email: name + '@practice.example.test', password: passwords[name] })
    .expect(200);
  assert.equal(body.user.demo, false);
  return { Authorization: 'Bearer ' + body.token };
}
const get = (who, path) => api.get('/api/' + path).set(who);
const post = (who, path, body = {}) =>
  api
    .post('/api/' + path)
    .set(who)
    .send(body);
async function appointment(day) {
  const patient = await auth('maya'),
    admin = await auth('vikram');
  const {
    body: [doctor],
  } = await get(patient, 'doctors').expect(200);
  const {
    body: { appointment },
  } = await post(patient, 'appointments', {
    doctorId: doctor.id,
    date: nextDate(clinicDate(), day),
    time: '11:00',
    symptoms: 'Private appointment reason',
    requestId: randomUUID(),
  }).expect(201);
  return { appointment, patient, admin, path: 'appointments/' + appointment.id };
}
test('private accounts use passwords, no shared identities, no sample bookings and no simulated payments', async () => {
  const cfg = (await api.get('/api/config')).body;
  assert.equal(cfg.sandbox, false);
  assert.equal(cfg.onlinePayment, false);
  await api.post('/api/auth/demo').send({ role: 'admin' }).expect(404);
  for (const name of Object.keys(passwords)) await auth(name);
  const admin = await auth('vikram');
  assert.deepEqual((await get(admin, 'appointments')).body, []);
  const { patient, path } = await appointment(2);
  await post(patient, path + '/pay', { scenario: 'approved', requestId: randomUUID() }).expect(503);
  await post(patient, path + '/checkout').expect(503);
  const visit = (await get(patient, path)).body;
  assert.equal(visit.paymentStatus, 'pending');
  assert.equal(visit.receipt, undefined);
});
test('an unpaid desk booking is explicit, only reception can record collection and refunds need separate evidence', async () => {
  const { patient, admin, path } = await appointment(3);
  const { body: visit } = await post(patient, path + '/at-desk').expect(200);
  assert.equal(visit.status, 'confirmed');
  assert.equal(visit.paymentStatus, 'pending');
  assert.equal(visit.paymentMethod, 'desk');
  assert.equal(visit.receipt, undefined);
  const payment = { method: 'upi', reference: 'SYNTHETIC-' + randomUUID(), received: true };
  for (const who of [patient, await auth('aditi')])
    await post(who, path + '/collection', payment).expect(403);
  await post(admin, path + '/collection', { ...payment, received: false }).expect(400);
  const paid = (await post(admin, path + '/collection', payment).expect(200)).body;
  assert.equal(paid.receipt.transaction, payment.reference);
  assert.equal(paid.receipt.amount, visit.amount);
  assert.equal(paid.receipt.sandbox, false);
  assert.equal(paid.paymentStatus, 'paid');
  assert.equal(
    (await post(admin, path + '/collection', payment).expect(200)).body.receipt.number,
    paid.receipt.number,
  );
  await post(admin, path + '/collection', { ...payment, reference: 'changed' }).expect(409);
  await api
    .patch('/api/' + path + '/cancel')
    .set(patient)
    .expect(409);
  await post(patient, path + '/refund-request').expect(200);
  const reversal = { reference: 'RF-' + randomUUID(), returned: true };
  await post(patient, path + '/refund', reversal).expect(403);
  const refund = (await post(admin, path + '/refund', reversal).expect(200)).body;
  assert.equal(refund.status, 'cancelled');
  assert.equal(refund.paymentStatus, 'refunded');
  assert.equal(refund.receipt.refundReference, reversal.reference);
  await boot();
  assert.equal((await get(patient, path)).body.receipt.refundReference, reversal.reference);
});

test('Razorpay accepts only test keys, verifies the stored order and captures once with recovery for a missing callback', async () => {
  const { createHmac } = await import('node:crypto');
  const { razorpayTest } = await import('../src/clinic/razorpay.js');
  const secret = randomUUID(),
    keyId = 'rzp_test_Synthetic1234';
  assert.throws(() => razorpayTest({ keyId: 'rzp_live_FakeTestOnly', secret }));
  const charges = new Map(),
    orders = [];
  const gateway = razorpayTest({ keyId, secret }, async (url, options) => {
    assert.equal(new URL(url).origin, 'https://api.razorpay.com');
    if (url.endsWith('/orders')) {
      const payload = JSON.parse(options.body);
      assert.deepEqual(Object.keys(payload).sort(), ['amount', 'currency', 'receipt']);
      const row = { ...payload, id: 'order_Demo' + orders.length };
      orders.push(row);
      return Response.json(row);
    }
    if (url.endsWith('/payments')) return Response.json({ items: [...charges.values()] });
    const found = charges.get(url.split('/').at(-1));
    return found ? Response.json(found) : Response.json({ error: 'unknown' }, { status: 404 });
  });
  await boot({ razorpay: gateway });
  const { patient, path, appointment: v } = await appointment(4);
  const { body: order } = await post(patient, path + '/checkout').expect(200);
  assert.equal(order.keyId, keyId);
  assert.equal(order.orderId, orders[0].id);
  assert.equal(order.amount, v.amount);
  assert.equal(order.currency, 'INR');
  assert.ok(!JSON.stringify(order).includes(secret));
  await post(patient, path + '/checkout').expect(200);
  assert.equal(orders.length, 1);
  const payment = {
    id: 'pay_TrialA',
    order_id: order.orderId,
    status: 'captured',
    captured: true,
    amount: v.amount,
    currency: 'INR',
    amount_refunded: 0,
  };
  const receipt = {
    razorpay_order_id: order.orderId,
    razorpay_payment_id: payment.id,
    razorpay_signature: createHmac('sha256', secret)
      .update(order.orderId + '|' + payment.id)
      .digest('hex'),
  };
  await post(patient, path + '/checkout/verify', { ...receipt, razorpay_signature: '0'.repeat(64) }).expect(
    400,
  );
  await post(patient, path + '/checkout/verify', { ...receipt, razorpay_order_id: 'order_Other' }).expect(
    400,
  );
  for (const change of [
    { status: 'authorized', captured: false },
    { amount: v.amount + 100 },
    { currency: 'USD' },
    { order_id: 'order_Other' },
    { amount_refunded: 100 },
  ]) {
    charges.set(payment.id, { ...payment, ...change });
    await post(patient, path + '/checkout/verify', receipt).expect(409);
    assert.equal((await get(patient, path)).body.receipt, undefined);
  }
  charges.set(payment.id, payment);
  const paid = (await post(patient, path + '/checkout/verify', receipt).expect(200)).body;
  assert.equal(paid.receipt.transaction, payment.id);
  assert.equal(paid.receipt.sandbox, true);
  assert.equal(paid.receipt.method, 'razorpay');
  assert.equal(paid.paymentStatus, 'paid');
  const replay = (await post(patient, path + '/checkout/verify', receipt).expect(200)).body;
  assert.equal(replay.events.filter((e) => e.action === 'Payment verified').length, 1);
  const another = await appointment(5);
  const next = (await post(patient, another.path + '/checkout').expect(200)).body;
  await post(patient, another.path + '/checkout/recover').expect(409);
  charges.set('pay_TrialB', { ...payment, id: 'pay_TrialB', order_id: next.orderId });
  const recovered = (await post(patient, another.path + '/checkout/recover').expect(200)).body;
  assert.equal(recovered.receipt.transaction, 'pay_TrialB');
  charges.set('pay_TrialB', {
    ...charges.get('pay_TrialB'),
    status: 'refunded',
    amount_refunded: v.amount,
  });
  const refunded = (await post(patient, another.path + '/checkout/recover').expect(200)).body;
  assert.equal(refunded.paymentStatus, 'refunded');
  assert.equal(refunded.status, 'cancelled');
});

test('gateway outages and dismissed checkouts never post a receipt or silently switch payment methods', async () => {
  const { razorpayTest } = await import('../src/clinic/razorpay.js');
  const secret = randomUUID();
  let available = false,
    items = [];
  const gateway = razorpayTest({ keyId: 'rzp_test_Offline', secret }, async (url, opts) => {
    if (!available) throw new Error('Timeout');
    if (url.endsWith('/orders'))
      return Response.json({ ...JSON.parse(opts.body), id: 'order_WaitForCheck' });
    return Response.json({ items });
  });
  await boot({ razorpay: gateway, testPayments: true });
  const { patient, admin, path, appointment: visit } = await appointment(6);
  await post(patient, path + '/checkout').expect(502);
  const failed = (await get(patient, path)).body;
  assert.equal(failed.status, 'reserved');
  assert.equal(failed.paymentStatus, 'failed');
  assert.equal(failed.receipt, undefined);
  available = true;
  const { body: order } = await post(patient, path + '/checkout').expect(200);
  available = false;
  await post(patient, path + '/checkout/recover').expect(502);
  await post(admin, path + '/checkout/abandon').expect(502);
  await post(patient, path + '/at-desk').expect(409);
  await post(patient, path + '/pay', { requestId: randomUUID(), scenario: 'approved' }).expect(409);
  const pending = (await get(patient, path)).body;
  assert.equal(pending.paymentStatus, 'review');
  assert.equal(pending.receipt, undefined);
  available = true;
  items = [
    {
      order_id: order.orderId,
      id: 'pay_WaitForCheck',
      status: 'authorized',
      currency: 'INR',
      amount: visit.amount,
    },
  ];
  await post(patient, path + '/checkout/abandon').expect(409);
  items[0].status = 'failed';
  const closed = (await post(patient, path + '/checkout/abandon').expect(200)).body;
  assert.equal(closed.paymentStatus, 'pending');
  assert.equal(closed.receipt, undefined);
  await post(patient, path + '/checkout/recover').expect(409);
  const desk = (await post(patient, path + '/at-desk').expect(200)).body;
  assert.equal(desk.paymentMethod, 'desk');
  assert.equal(desk.paymentStatus, 'pending');
  assert.equal(desk.receipt, undefined);
});
