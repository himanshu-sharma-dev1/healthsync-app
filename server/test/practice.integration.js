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

test('Stripe test Checkout requires an exact paid session, recovers after return and prevents an extra order', async () => {
  const { stripeTest } = await import('../src/clinic/stripe.js');
  const sessions = new Map();
  const calls = [];
  const origin = 'https://clinic.example.test';
  const config = { secretKey: 'sk_test_Example1234', origin };
  assert.throws(() => stripeTest({ ...config, secretKey: 'sk_live_DemoOnly' }));
  let fail = false;
  const stripe = stripeTest(config, {
    async create(input, opts) {
      assert.deepEqual(input.payment_method_types, ['card']);
      assert.ok(opts.idempotencyKey.includes(input.client_reference_id));
      assert.equal(input.success_url, origin + '/patient/billing?stripe=return');
      assert.equal(input.cancel_url, origin + '/patient/billing?stripe=cancel');
      assert.doesNotMatch(
        JSON.stringify(input),
        /[Mm]aya|practice\.example|@[a-z]+|[Pp]rivate appointment|Aditi|consultation/,
      );
      if (fail) throw Error('response lost');
      calls.push(input);
      const id = 'cs_test_demo' + calls.length;
      const price = input.line_items[0].price_data;
      const session = {
        id,
        mode: 'payment',
        livemode: false,
        client_reference_id: input.client_reference_id,
        url: 'https://checkout.stripe.com/c/pay/' + id,
        status: 'open',
        payment_status: 'unpaid',
        amount_total: price.unit_amount,
        currency: price.currency,
        payment_intent: null,
      };
      sessions.set(id, session);
      return session;
    },
    async retrieve(id, options) {
      assert.deepEqual(options.expand, ['payment_intent.latest_charge']);
      if (fail) throw Error('provider unavailable');
      return sessions.get(id);
    },
    async expire(id) {
      const s = sessions.get(id);
      assert.equal(s.status, 'open');
      s.status = 'expired';
      return s;
    },
  });
  const otherGateway = { create: async () => assert.fail('unexpected Razorpay call') };
  await boot({ stripe, razorpay: otherGateway, testPayments: true });
  assert.equal((await api.get('/api/config')).body.stripePayment, true);
  const { patient, admin, path, appointment: v } = await appointment(7);
  await post(admin, path + '/stripe').expect(403);
  const { body: redirect } = await post(patient, path + '/stripe').expect(200);
  const s = [...sessions.values()][0];
  assert.deepEqual(redirect, { url: s.url });
  assert.equal(s.amount_total, v.amount);
  assert.ok(!JSON.stringify(calls).includes(v.id));
  await post(patient, path + '/stripe').expect(200);
  assert.equal(calls.length, 1);
  await post(patient, path + '/checkout').expect(409);
  await post(patient, path + '/checkout/abandon').expect(409);
  await post(patient, path + '/pay', { requestId: randomUUID(), scenario: 'approved' }).expect(409);
  await post(patient, path + '/stripe/recover', { paid: true }).expect(409);
  fail = true;
  await post(patient, path + '/stripe/recover').expect(502);
  fail = false;
  assert.equal((await get(patient, path)).body.paymentStatus, 'review');
  const charge = {
    id: 'ch_A',
    payment_intent: 'pi_A',
    paid: true,
    captured: true,
    status: 'succeeded',
    amount: v.amount,
    amount_captured: v.amount,
    amount_refunded: 0,
    currency: 'inr',
    livemode: false,
  };
  const intent = {
    id: 'pi_A',
    amount_received: v.amount,
    currency: 'inr',
    status: 'succeeded',
    livemode: false,
    latest_charge: charge,
  };
  Object.assign(s, { status: 'complete', payment_status: 'paid', payment_intent: intent });
  for (const [target, key, wrong] of [
    [s, 'livemode', true],
    [s, 'client_reference_id', 'other'],
    [s, 'amount_total', 1],
    [s, 'currency', 'usd'],
    [intent, 'amount_received', 1],
    [intent, 'status', 'processing'],
    [charge, 'amount_refunded', 1],
    [charge, 'captured', false],
    [charge, 'payment_intent', 'pi_other'],
  ]) {
    const saved = target[key];
    target[key] = wrong;
    await post(patient, path + '/stripe/recover').expect(409);
    assert.equal((await get(patient, path)).body.receipt, undefined);
    target[key] = saved;
  }
  await post(patient, path + '/stripe/abandon').expect(409);
  const { body: paid } = await post(patient, path + '/stripe/recover').expect(200);
  assert.equal(paid.status, 'confirmed');
  assert.equal(paid.receipt.transaction, 'pi_A');
  assert.equal(paid.receipt.method, 'stripe');
  assert.equal(paid.receipt.sandbox, true);
  const replay = (await post(admin, path + '/stripe/recover').expect(200)).body;
  assert.equal(replay.events.filter((e) => e.action === 'Payment verified').length, 1);
  await post(patient, path + '/stripe').expect(409);
  await post(patient, path + '/refund-request').expect(200);
  charge.amount_refunded = v.amount;
  charge.refunded = true;
  const refunded = (await post(admin, path + '/stripe/recover').expect(200)).body;
  assert.equal(refunded.paymentStatus, 'refunded');
  assert.equal(refunded.status, 'cancelled');
  const b = await appointment(8);
  fail = true;
  await post(patient, b.path + '/stripe').expect(502);
  assert.equal((await get(patient, b.path)).body.receipt, undefined);
  fail = false;
  await post(patient, b.path + '/stripe').expect(200);
  const closed = await post(patient, b.path + '/stripe/abandon').expect(200);
  assert.equal(closed.body.paymentStatus, 'pending');
  assert.equal([...sessions.values()].at(-1).status, 'expired');
  assert.equal(closed.body.receipt, undefined);
});

test('local Stripe and Razorpay exercises keep their simulated evidence and never cross into merchant checkout', async () => {
  await boot({ testPayments: true });
  for (const [i, provider] of ['stripe', 'razorpay'].entries()) {
    const { patient, admin, path } = await appointment(9 + i);
    const failed = await post(patient, path + '/pay', {
      provider,
      requestId: randomUUID(),
      scenario: 'declined',
    }).expect(200);
    assert.equal(failed.body.paymentStatus, 'failed');
    const attempt = { provider, requestId: randomUUID(), scenario: 'delayed' };
    const submitted = await post(patient, path + '/pay', attempt).expect(200);
    assert.equal(submitted.body.paymentStatus, 'review');
    assert.equal(submitted.body.receipt, undefined);
    assert.equal(submitted.body.testProvider, provider);
    await post(patient, path + '/pay', {
      ...attempt,
      provider: provider === 'stripe' ? 'razorpay' : 'stripe',
    }).expect(409);
    const settle = (await post(admin, path + '/reconcile').expect(200)).body;
    assert.equal(settle.receipt.simulatedProvider, provider);
    assert.equal(settle.receipt.sandbox, true);
    assert.equal(settle.receipt.method, undefined);
    assert.ok(settle.receipt.providerReference.includes('demo'));
    const again = (await post(patient, path + '/pay', attempt).expect(200)).body;
    assert.equal(again.receipt.transaction, settle.receipt.transaction);
    await post(patient, path + '/stripe').expect(503);
    await post(patient, path + '/checkout').expect(503);
    const cancel = (
      await api
        .patch('/api/' + path + '/cancel')
        .set(patient)
        .send({})
        .expect(200)
    ).body;
    assert.equal(cancel.paymentStatus, 'refunded');
    assert.equal(cancel.receipt.simulatedProvider, provider);
  }
});
