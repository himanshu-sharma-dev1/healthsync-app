import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import mongoose from 'mongoose';
import request from 'supertest';
import { createClinic } from '../src/clinic/app.js';

const dbName = 'clinic_briefing_' + randomUUID().replaceAll('-', '');
let clinic,
  api,
  mode = 'ok';
const calls = [];
before(async () => {
  assert.ok(process.env.TEST_MONGO);
  await mongoose.connect(process.env.TEST_MONGO, { dbName });
  clinic = await createClinic({
    sandbox: true,
    sampleVisits: true,
    assistantUrl: process.env.TEST_ASSISTANT,
    agentDecide: async (request) => {
      calls.push(request);
      if (mode === 'offline') throw Error('Unavailable');
      if (mode === 'unsafe') return { checks: ['write_prescription'] };
      return request.step === 'plan'
        ? { checks: ['labs', 'waiting'] }
        : { first: 'labs', also: 'rechecks' };
    },
  });
  api = request(clinic.server);
});
after(async () => {
  if (clinic) await clinic.close();
  if (mongoose.connection.name === dbName) await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
});
const ask = async (role, opts = {}) => {
  const { body } = await api.post('/api/auth/demo').send({ role }).expect(200);
  return api
    .post('/api/agent/briefing')
    .set('Authorization', 'Bearer ' + body.token)
    .send({ focus: 'shift', mode: 'examples', ...opts });
};
test('a demo briefing invokes bounded read tools and follows up on counts without sending clinical context', async () => {
  const { body, status } = await ask('doctor');
  assert.equal(status, 200);
  assert.equal(body.engine, 'gemini-3.5-flash-lite');
  assert.deepEqual(
    calls.map((x) => x.step),
    ['plan', 'focus'],
  );
  assert.equal(body.cards[0].key, 'labs');
  assert.ok(body.cards[0].total >= 1);
  assert.ok(body.cards.some((x) => x.key === 'rechecks'));
  assert.ok(body.steps.length >= 3);
  assert.equal(calls[1].totals.labs, body.cards[0].total);
  assert.ok(body.cards[0].sources.length >= 1);
  for (const c of calls) {
    assert.deepEqual(Object.keys(c).sort(), ['allowed', 'focus', 'role', 'step', 'totals']);
    assert.ok(Object.values(c.totals).every(Number.isInteger));
    assert.doesNotMatch(
      JSON.stringify(c),
      /Maya|Shah|Rao|Arjun|@|journal|routine|appointmentId|[0-9a-f]{24}/i,
    );
  }
  const n = calls.length;
  const all = await ask('doctor', { mode: 'local' });
  assert.equal(all.body.engine, 'local');
  assert.equal(all.body.sampleOnly, false);
  assert.ok(all.body.cards.some((c) => c.key === 'drafts'));
  assert.equal(calls.length, n);
  assert.equal((await ask('doctor', { text: 'free text must stay local' })).status, 400);
  const patient = await ask('patient');
  assert.equal(patient.body.engine, 'local');
  assert.equal(calls.length, n);
  assert.ok(patient.body.cards.every((c) => !['waiting', 'drafts', 'clinical_review'].includes(c.key)));
  const scheduled = patient.body.cards.find((card) => card.key === 'reminders');
  assert.ok(scheduled.total > 0);
  const { body: ownSession } = await api.post('/api/auth/demo').send({ role: 'patient' }).expect(200);
  const { body: ownVisits } = await api
    .get('/api/appointments')
    .set('Authorization', 'Bearer ' + ownSession.token)
    .expect(200);
  const doses = ownVisits.flatMap((v) => v.doses || []).filter((d) => d.status === 'scheduled');
  assert.ok(
    scheduled.sources.every((source) => doses.some((d) => source.path === 'medicines?entry=' + d.id)),
  );
  const reg = await api
    .post('/api/auth/register')
    .send({
      email: randomUUID() + '@example.test',
      password: randomUUID(),
      firstName: 'First',
      lastName: 'Demo',
    })
    .expect(201);
  const own = await api
    .post('/api/agent/briefing')
    .set('Authorization', 'Bearer ' + reg.body.token)
    .send({ focus: 'shift' })
    .expect(200);
  assert.ok(own.body.cards.every((c) => c.total === 0));
  assert.equal(calls.length, n);
});
test('an invalid tool or model outage falls back to scoped data without enabling writes', async () => {
  for (mode of ['unsafe', 'offline']) {
    const { body, status } = await ask('admin');
    assert.equal(status, 200);
    assert.equal(body.engine, 'local');
    assert.ok(body.fallback);
    assert.ok(body.cards.find((x) => x.key === 'payments').total >= 1);
    assert.doesNotMatch(JSON.stringify(body), /journal|Example A|Practice panel|write_prescription/i);
  }
});
async function signIn(role, index = 0) {
  const { body } = await api.post('/api/auth/demo').send({ role, index }).expect(200);
  return { Authorization: 'Bearer ' + body.token };
}
const question = (who, message) =>
  api
    .post('/api/ai/chat')
    .set(who)
    .send({ message })
    .expect(200)
    .then((r) => r.body);
test(
  'personal answers separate signed prescriptions, reported reminders and upcoming visits with sources',
  { skip: !process.env.TEST_ASSISTANT },
  async () => {
    const patient = await signIn('patient');
    const admin = await signIn('admin');
    const visits = (await api.get('/api/appointments').set(patient).expect(200)).body;
    const review = visits.find((v) => v.records?.at(-1)?.medicines.length);
    const rx = await question(patient, 'What did my doctor prescribe during my last consultation?');
    assert.equal(rx.topic, 'records');
    assert.equal(rx.sources[0].id, review.id);
    assert.equal(rx.quote, 'Example A');
    assert.doesNotMatch(JSON.stringify(rx), /journal/);
    assert.equal((await question(admin, 'Last prescription')).topic, 'unknown');
    assert.equal((await question(patient, 'Should I change my medication?')).topic, 'unknown');
    for (const [ask, status] of [
      ['Which medicines did I mark as taken yesterday?', 'taken'],
      ['What did I skip yesterday?', 'skipped'],
    ]) {
      const answer = await question(patient, ask);
      const dose = review.doses.find((d) => d.status === status);
      assert.equal(answer.topic, 'medicines');
      assert.deepEqual(
        answer.sources.map((s) => s.id),
        [dose.id],
      );
      assert.match(answer.sources[0].label, /Example A/);
      assert.ok(answer.text.includes(status));
    }
    const empty = await question(patient, 'Which medicines did I mark as taken today?');
    assert.equal(empty.sources.length, 0);
    assert.doesNotMatch(empty.text, /scheduled today/);
    assert.ok((await question(patient, 'When is my next follow-up?')).text.includes(review.followUp.date));
    assert.match((await question(patient, 'Which payments are outstanding?')).text, /Unresolved payments/);
  },
);
test(
  'personal passage search can only quote the latest signed versions belonging to the caller',
  { skip: !process.env.TEST_ASSISTANT },
  async () => {
    const ask = (who, question) => api.post('/api/ai/records/search').set(who).send({ question });
    const patient = await signIn('patient');
    const own = (await api.get('/api/appointments').set(patient)).body;
    for (const role of ['admin', 'doctor', 'pharmacy'])
      await ask(await signIn(role), 'journal').expect(403);
    const { body } = await ask(patient, 'journal').expect(200);
    assert.ok(['MiniLM', 'keyword'].includes(body.engine));
    assert.equal(body.total, 4);
    assert.ok(body.sources.length >= 1);
    assert.ok(
      body.sources.every((s) => own.find((v) => v.id === s.id)?.records.at(-1)?.[s.field] === s.text),
    );
    assert.ok(
      !JSON.stringify(
        (await ask(await signIn('patient', 1), 'activity journal').expect(200)).body,
      ).includes('Maya'),
    );
    assert.deepEqual((await ask(patient, 'Should I change my medicine?').expect(200)).body.sources, []);
    await ask(patient, ' ').expect(400);
  },
);
