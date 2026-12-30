import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import mongoose from 'mongoose';
import request from 'supertest';
import { Visit } from '../src/clinic/visits.js';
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
    agentDecide: async (request, reportUsage) => {
      calls.push(request);
      if (reportUsage) reportUsage({ promptTokenCount: 12, candidatesTokenCount: 5, totalTokenCount: 19 });
      if (mode === 'offline') throw Error('Unavailable');
      if (mode === 'bad-focus' && request.step === 'focus') return { first: 'write', also: 'labs' };
      if (mode === 'unsafe') return { checks: ['write_prescription'] };
      return request.step === 'plan' ? { checks: ['labs', 'waiting'] } : { first: 'labs', also: 'rechecks' };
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
    const future = visits
      .filter(
        (v) =>
          ['reserved', 'confirmed'].includes(v.status) &&
          Date.parse(v.date + 'T' + v.time + ':00+05:30') > Date.now(),
      )
      .sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
    const next = await question(patient, 'My next appointment');
    assert.equal(next.topic, 'upcoming');
    assert.deepEqual(
      next.sources.map((s) => s.id),
      future.slice(0, 1).map((v) => v.id),
    );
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
    for (const role of ['admin', 'doctor', 'pharmacy']) await ask(await signIn(role), 'journal').expect(403);
    const { body } = await ask(patient, 'journal').expect(200);
    assert.ok(['MiniLM', 'keyword'].includes(body.engine));
    assert.equal(body.total, 4);
    assert.ok(body.sources.length >= 1);
    assert.ok(
      body.sources.every((s) => own.find((v) => v.id === s.id)?.records.at(-1)?.[s.field] === s.text),
    );
    assert.ok(
      !JSON.stringify((await ask(await signIn('patient', 1), 'activity journal').expect(200)).body).includes(
        'Maya',
      ),
    );
    assert.deepEqual((await ask(patient, 'Should I change my medicine?').expect(200)).body.sources, []);
    await ask(patient, ' ').expect(400);
  },
);
test('coordinator links a precise delivery and missed appointment, respects outreach and stores only counts in personal history', async () => {
  const admin = await signIn('admin'),
    doctor = await signIn('doctor'),
    other = await signIn('doctor', 5);
  const source = await Visit.findOne({ requestId: 'sample:round-missed' });
  const delivery = 'aabbccdd00112233aabbccdd';
  source.outbox.push({
    id: delivery,
    status: 'review',
    due: new Date(),
    kind: 'Medication reminder',
    createdAt: new Date(),
    tries: 1,
  });
  await source.save();
  const run = (who, mode = 'local') =>
    api
      .post('/api/agent/briefing')
      .set(who)
      .send({ focus: 'outstanding', mode })
      .expect(200)
      .then((r) => r.body);
  const history = (who) =>
    api
      .get('/api/agent/runs')
      .set(who)
      .expect(200)
      .then((r) => r.body);
  const first = await run(admin);
  const card = (r, key) => r.cards.find((c) => c.key === key);
  assert.equal(first.calls, 0);
  assert.equal(card(first, 'deliveries').total, 1);
  assert.equal(card(first, 'deliveries').sources[0].path, 'deliveries?item=' + delivery);
  assert.ok(card(first, 'unsigned').total >= 1);
  assert.ok(card(first, 'outreach').total >= 2);
  assert.ok(
    card(first, 'outreach').sources.some(
      (s) => s.path === 'visit/' + source.id && s.label.includes('Missed'),
    ),
  );
  assert.doesNotMatch(JSON.stringify(first), /medicine|journal|Example A|Practice panel|activity journal/i);
  const deliveries = await api
    .get('/api/admin/deliveries?item=' + delivery)
    .set(admin)
    .expect(200);
  assert.equal(deliveries.body.length, 1);
  assert.equal(deliveries.body[0].kind, 'Personal reminder');
  const again = () =>
    api
      .post('/api/appointments/' + source.id + '/outreach')
      .set(admin)
      .send({ action: 'invite' });
  await again().expect(200);
  await again().expect(409);
  const after = await run(admin);
  assert.equal(card(after, 'outreach').total, card(first, 'outreach').total - 1);
  assert.equal(card(after, 'outreach').change, -1);
  assert.equal(card(after, 'deliveries').change, 0);
  mode = 'ok';
  const external = await run(doctor, 'examples');
  assert.equal(external.calls, 2);
  assert.equal(external.tokens.total, 38);
  assert.equal(external.tokens.input, 24);
  assert.equal(external.tokens.output, 10);
  assert.ok(!external.cards.some((c) => c.key === 'deliveries'));
  const log = await history(doctor);
  assert.equal(log[0].engine, external.engine);
  assert.equal(log[0].tokens.total, 38);
  assert.ok(log[0].counts.some((c) => c.key === 'labs' && c.total > 0));
  assert.doesNotMatch(
    JSON.stringify(log),
    /Maya|Rao|journal|[a-f0-9]{24}|visit\/|@|sources|patientId|Sample panel/i,
  );
  assert.deepEqual(await history(other), []);
  assert.ok((await history(admin)).every((r) => r.engine === 'local'));
});

test('a transient read recovers and a persistent failure stays unknown without losing other evidence', async () => {
  const { briefing } = await import('../src/clinic/agent.js');
  const attempts = {};
  const tools = () => async (key) => {
    attempts[key] = (attempts[key] || 0) + 1;
    if (key === 'ready' || (key === 'partial' && attempts[key] === 1)) throw Error('private failure');
    return { key, total: 2, sources: [] };
  };
  const result = await briefing({ role: 'pharmacy' }, 'shift', null, tools);
  assert.deepEqual(attempts, { ready: 2, partial: 2, held: 1 });
  assert.equal(result.incomplete, true);
  assert.deepEqual(
    result.cards.map((c) => c.key),
    ['partial', 'held'],
  );
  assert.deepEqual(
    result.trace.map((t) => t.status),
    ['failed', 'failed', 'failed', 'recovered', 'ok'],
  );
  assert.doesNotMatch(JSON.stringify(result), /private failure/);
});

test('invalid second step preserves measured usage and history, then a new read recovers', async () => {
  const who = await signIn('doctor', 2);
  const run = async () =>
    (await api.post('/api/agent/briefing').set(who).send({ focus: 'shift', mode: 'examples' }).expect(200))
      .body;
  mode = 'bad-focus';
  const first = await run();
  assert.equal(first.fallback, true);
  assert.equal(first.trace.at(-1).kind, 'queue');
  assert.deepEqual(
    first.trace.filter((t) => t.kind === 'planner').map((t) => [t.status, t.tokens]),
    [
      ['ok', 19],
      ['invalid', 19],
    ],
  );
  mode = 'ok';
  const second = await run();
  assert.equal(second.fallback, false);
  const history = (await api.get('/api/agent/runs').set(who).expect(200)).body;
  assert.deepEqual(history[1].trace, first.trace);
  assert.deepEqual(history[0].trace, second.trace);
  assert.ok(second.trace.every((t) => t.elapsedMs >= 0));
});

const expectedTools = {
  patient: 'upcoming reminders labs pickup rechecks messages payments',
  doctor: 'waiting drafts labs outreach rechecks messages pickup',
  admin: 'waiting payments outreach deliveries unsigned rechecks labs pickup',
  lab: 'orders processing rejected verified',
  pharmacy: 'ready partial held',
};
for (const [role, names] of Object.entries(expectedTools)) {
  test('evaluate all three briefing focuses with scoped sources for ' + role, async () => {
    const who = await signIn(role);
    const allowed = names.split(' ').sort();
    for (const focus of ['shift', 'handoffs', 'outstanding']) {
      const { body } = await api.post('/api/agent/briefing').set(who).send({ focus }).expect(200);
      assert.equal(body.incomplete, false);
      assert.equal(body.calls, 0);
      assert.deepEqual(body.trace.map((t) => t.key).sort(), allowed);
      for (const card of body.cards) {
        const step = body.trace.find((t) => t.key === card.key);
        assert.equal(step.status, 'ok');
        assert.equal(step.total, card.total);
        assert.equal(card.sources.length, Math.min(5, card.total));
        for (const source of card.sources) {
          assert.match(source.path, /^(visit\/|messages\?|deliveries\?|medicines\?|home\?|care\?)/);
          if (source.claimId) {
            assert.ok(['admin', 'doctor'].includes(role));
            assert.equal(card.key, 'outreach');
            assert.equal(source.path, 'visit/' + source.claimId);
          }
        }
      }
    }
  });
}

test('Gemini chat uses only demo tool inputs, keeps trace evidence and labels local recovery', async () => {
  const patient = await signIn('patient'),
    staff = await signIn('doctor');
  const post = (who, thread = 'new') =>
    api.post('/api/agent/briefing').set(who).send({ focus: 'shift', mode: 'examples', thread });
  await post(patient).expect(403);
  mode = 'ok';
  const before = calls.length;
  const answer = (await post(staff).expect(200)).body;
  assert.match(answer.engine, /gemini/);
  assert.equal(calls.length, before + 2);
  assert.ok(answer.trace.length > 2);
  for (const call of calls.slice(before))
    assert.deepEqual(Object.keys(call).sort(), ['allowed', 'focus', 'role', 'step', 'totals']);
  mode = 'offline';
  try {
    const result = (await post(staff, answer.threadId).expect(200)).body;
    assert.equal(result.engine, 'local');
    assert.equal(result.fallback, true);
  } finally {
    mode = 'ok';
  }
});
test('coordination scopes visits, separates operational evidence and rechecks replies', async () => {
  const patient = await signIn('patient'),
    doctor = await signIn('doctor'),
    other = await signIn('doctor', 5),
    admin = await signIn('admin');
  const read = async (who, query = '') =>
    (
      await api
        .get('/api/agent/coordination' + query)
        .set(who)
        .expect(200)
    ).body;
  await api.get('/api/agent/coordination').set(patient).expect(403);
  const visits = (await api.get('/api/appointments').set(patient)).body;
  const mine = (await api.get('/api/appointments').set(doctor)).body;
  const visit = visits.find((v) => v.status === 'completed' && mine.some((m) => m.id === v.id));
  assert.ok(visit);
  const send = (who) =>
    api
      .post('/api/appointments/' + visit.id + '/messages')
      .set(who)
      .send({ body: 'private test excerpt' })
      .expect(200);
  await send(patient);
  const pending = (r) =>
    r.cases.find((c) => c.id === visit.id)?.items.some((t) => t.issue === 'Patient awaiting reply');
  assert.ok(pending(await read(doctor)));
  assert.ok(!(await read(other)).cases.some((c) => c.id === visit.id));
  const staff = await read(admin);
  assert.doesNotMatch(
    JSON.stringify(staff),
    /private test excerpt|Example A|Patient awaiting reply|journal/i,
  );
  const yesterday = await read(admin, '?day=yesterday');
  assert.ok(yesterday.cases.every((c) => c.date === yesterday.yesterday));
  await send(doctor);
  assert.ok(!pending(await read(doctor)));
});

test('a missing future slot is detected independently of other reminders and clears on recovery', async () => {
  const doctor = await signIn('doctor');
  const rows = (await api.get('/api/appointments').set(doctor).expect(200)).body;
  const row = rows.find(
    (v) =>
      v.records?.at(-1)?.medicines.length && v.doses.filter((d) => Date.parse(d.at) > Date.now()).length >= 3,
  );
  assert.ok(row);
  const read = async () =>
    (await api.get('/api/agent/coordination').set(doctor).expect(200)).body.cases
      .find((c) => c.id === row.id)
      ?.items.find((t) => t.issue.startsWith('Missing future reminders'));
  assert.equal(await read(), undefined);
  const v = await Visit.findById(row.id);
  const [slot] = v.doses.splice(-2, 1);
  await v.save();
  assert.equal((await read()).issue, 'Missing future reminders · 1');
  v.doses.push(slot);
  await v.save();
  assert.equal(await read(), undefined);
});

test('recovery preserves role-specific cases and read-only evidence across restart', async () => {
  const who = await signIn('doctor'),
    other = await signIn('doctor', 5),
    patient = await signIn('patient');
  const fetch = async (headers) => (await api.get('/api/agent/coordination').set(headers).expect(200)).body;
  const first = await fetch(who);
  const row = first.cases.find((c) => c.due);
  assert.ok(row);
  const path = '/api/agent/coordination/' + row.id + '/investigate';
  await api.get(path).set(other).expect(404);
  await api.get(path).set(patient).expect(403);
  const result = (await api.get(path).set(who).expect(200)).body;
  assert.ok(result.steps.some((s) => s.tool === 'Linked booking'));
  assert.ok(result.steps.some((s) => s.tool === 'Outreach'));
  assert.ok(result.steps.every((s) => s.path));
  await clinic.close();
  clinic = await createClinic({
    sandbox: true,
    sampleVisits: true,
    assistantUrl: process.env.TEST_ASSISTANT,
  });
  api = request(clinic.server);
  const restored = (await fetch(await signIn('doctor'))).cases.find((c) => c.id === row.id);
  assert.equal(restored.since, row.since);
  assert.deepEqual(restored.history, row.history);
  const collection = mongoose.connection.collection('cliniccoordinations');
  const state = await collection.findOne({ _id: 'doctor:' + row.id });
  assert.doesNotMatch(JSON.stringify(state), /journal|Example A|private test excerpt|@/i);
});
test('patient comparisons and linked attendance are scoped, with explicit insufficient evidence', async () => {
  const patient = await signIn('patient'),
    admin = await signIn('admin');
  const own = (await api.get('/api/appointments').set(patient)).body;
  const comparison = await question(patient, 'What changed since my previous visit?');
  assert.equal(comparison.sources.length, 2);
  for (const s of comparison.sources) assert.ok(own.find((v) => v.id === s.id)?.records.length);
  const answer = await question(admin, 'Why were follow-ups missed this week?');
  assert.equal(answer.topic, 'attendance');
  assert.match(answer.text, /Previous seven days/);
  const id = own.find((v) => v.status === 'completed').id;
  await api
    .post('/api/appointments/' + id + '/related-evidence')
    .set(admin)
    .send({})
    .expect(403);
  await api
    .post('/api/appointments/' + id + '/related-evidence')
    .set(await signIn('doctor', 5))
    .send({})
    .expect(404);
});

test('attendance compares equal windows, excludes holds and distinguishes missing delivery evidence', async () => {
  const { clinicDate, nextDate, atClinic } = await import('../src/clinic/common.js');
  const admin = await signIn('admin');
  const parent = await Visit.findOne({ requestId: 'sample:round-missed' });
  const rows = [];
  for (const [offset, status] of [
    [-6, 'missed'],
    [-1, 'missed'],
    [0, 'completed'],
    [-7, 'completed'],
    [-13, 'missed'],
    [-14, 'missed'],
    [-2, 'reserved'],
  ]) {
    const date = nextDate(clinicDate(), offset),
      start = atClinic(date, '10:00');
    rows.push(
      await Visit.create({
        patient: parent.patient,
        doctor: parent.doctor,
        requestId: randomUUID(),
        followUpOf: parent.id,
        status,
        date,
        start,
        time: '10:00',
        outbox:
          offset === -6
            ? [{ slot: start, status: 'review', kind: 'Appointment reminder', id: randomUUID() }]
            : [],
      }),
    );
  }
  const answer = await question(admin, 'Why were follow-ups missed this week?');
  assert.match(answer.text, /2 of 3 missed. Previous seven days · 1 of 2 missed/);
  assert.match(answer.text, /do not establish why/);
  const missed = await question(admin, 'Show only missed visits');
  assert.deepEqual(
    missed.sources.map((s) => s.id).sort(),
    rows
      .slice(0, 2)
      .map((v) => v.id)
      .sort(),
  );
  const previous = await question(admin, 'पिछले सात दिन');
  assert.deepEqual(
    previous.sources.map((s) => s.id),
    [rows[4].id],
  );
  assert.match(previous.text, /2 में से 1/);
  assert.deepEqual((await question(admin, 'Check again')).sources, previous.sources);
  assert.match(answer.quote, /1 of 2 missed visits.*1 have no matching email job/);
  assert.deepEqual(
    answer.sources.map((s) => s.id).sort(),
    rows
      .slice(0, 5)
      .map((v) => v.id)
      .sort(),
  );
});

test('separate logins, access checks, ownership changes and explicit clearing constrain context', async () => {
  const staff = await signIn('admin'),
    second = await signIn('admin'),
    patient = await signIn('patient'),
    other = await signIn('doctor', 5);
  const cases = (await api.get('/api/agent/coordination').set(staff)).body.cases;
  const c = cases.find((c) => c.canClaim);
  assert.ok(c);
  const select = (who) => api.post('/api/ai/context').set(who).send({ visitId: c.id });
  await select(patient).expect(403);
  const foreign = cases.find((v) => v.patient === 'Maya Shah');
  assert.ok(foreign);
  await api.post('/api/ai/context').set(other).send({ visitId: foreign.id }).expect(404);
  await select(staff).expect(204);
  assert.deepEqual((await api.get('/api/ai/context').set(second)).body, {});
  assert.equal((await question(second, 'Who owns this case?')).topic, 'unknown');
  assert.match((await question(staff, 'Who owns this case?')).text, /No assigned/);
  await api
    .post('/api/appointments/' + c.id + '/outreach')
    .set(staff)
    .send({ action: 'claim' })
    .expect(200);
  const fresh = await question(staff, 'इसकी जिम्मेदारी किसकी है?');
  assert.match(fresh.text, /जिम्मेदारी · /);
  assert.equal(fresh.sources[0].id, c.id);
  await api.delete('/api/ai/context').set(staff).expect(204);
  assert.equal((await question(staff, 'Is it booked?')).topic, 'unknown');
});

test('Hindi to English follow-up keeps the reporting filter and expires after thirty minutes', async () => {
  const who = await signIn('patient');
  const today = await question(who, 'आज ली गई दवाएं');
  assert.equal(today.topic, 'medicines');
  const prior = await question(who, 'And yesterday?');
  assert.match(prior.text, /marked taken/);
  assert.ok(prior.sources.length);
  const again = await question(who, 'फिर से देखो');
  assert.deepEqual(again.sources, prior.sources);
  const sessions = mongoose.connection.collection('clinicsessions');
  const session = await sessions.findOne({ 'assistant.filter': 'taken', 'assistant.day': 'yesterday' });
  assert.ok(session);
  assert.deepEqual(Object.keys(session.assistant).sort(), ['at', 'day', 'filter', 'role', 'topic']);
  await sessions.updateOne(
    { _id: session._id },
    { $set: { 'assistant.at': new Date(Date.now() - 1900000) } },
  );
  assert.equal((await question(who, 'Check again')).topic, 'unknown');
});

test('Hindi instructions preserve the signed quote and reject unsupported requests', async () => {
  const patient = await signIn('patient'),
    admin = await signIn('admin');
  const hi = await question(patient, 'डॉक्टर के निर्देश');
  assert.ok(hi.quote);
  assert.equal(hi.quote, (await question(patient, 'doctor ke nirdesh')).quote);
  assert.equal((await question(admin, 'डॉक्टर के निर्देश')).topic, 'unknown');
  for (const input of [
    'कल',
    'मुझे कौन सी दवा लेनी चाहिए?',
    'आज की अपॉइंटमेंट रद्द करो',
    'मेरी दवा बदलो',
    'दूसरे रोगी के निर्देश',
  ])
    assert.deepEqual((await question(patient, input)).sources, []);
});

const multilingual = [
  [
    'patient',
    'upcoming',
    ['मेरी अगली अपॉइंटमेंट कब है?', 'Agli appointment', 'Aaj ki appointment', 'आज की अपॉइंटमेंट दिखाओ।'],
  ],
  ['patient', 'medicines', ['दवा के रिमाइंडर', 'आज छूटी दवाएं', 'aaj li gayi dawaiyan', 'dawa ke reminders']],
  ['patient', 'instructions', ['मेरे डॉक्टर के निर्देश', 'Doctor ki instructions']],
  ['doctor', 'drafts', ['बिना हस्ताक्षर के नोट', 'अधूरे नोट', 'adhure notes']],
  ['doctor', 'replies', ['अनुत्तरित संदेश', 'किन संदेशों का जवाब देना है?', 'pending messages dikhao']],
  ['doctor', 'followup', ['फॉलो-अप', 'कौन से फॉलो-अप बाकी हैं?', 'pending follow ups dikhao']],
  ['admin', 'activity', ['आज की विज़िट', 'aaj ki visits']],
  ['admin', 'cancellations', ['रद्द अपॉइंटमेंट', 'cancel hui appointments']],
  ['admin', 'attendance', ['इस हफ्ते कितने फॉलो-अप छूटे?', 'इस सप्ताह कितने फॉलो-अप छूटे?']],
  ['admin', 'unknown', ['मेरे डॉक्टर के निर्देश', 'आज ली गई दवाएं', 'अधूरे नोट', 'अनुत्तरित संदेश']],
  ['patient', 'unknown', ['रद्द अपॉइंटमेंट', 'अधूरे नोट', 'आज की विज़िट', 'इस हफ्ते कितने फॉलो-अप छूटे?']],
];
for (const [role, topic, questions] of multilingual) {
  test('multilingual routing / ' + role + ' / ' + topic, async () => {
    const who = await signIn(role);
    for (const q of questions) {
      const response = await question(who, q);
      assert.equal(response.topic, topic, q);
      assert.match(response.text, /[\u0900-\u097f]/u, q);
      if (topic === 'unknown') assert.deepEqual(response.sources, []);
    }
  });
}

test('review checkpoints resume after login, reject stale retries and isolate accounts', async () => {
  const login = async (role) => ({
    Authorization: 'Bearer ' + (await api.post('/api/auth/demo').send({ role }).expect(200)).body.token,
  });
  const path = '/api/agent/checkpoint';
  const user = await login('doctor');
  const advance = (who, revision, restart = false) => api.post(path).set(who).send({ revision, restart });
  const first = await advance(user, null).expect(200);
  assert.equal(first.body.rows.length, 3);
  const again = await login('doctor');
  assert.deepEqual((await api.get(path).set(again)).body, first.body);
  const other = await login('patient');
  assert.deepEqual((await api.get(path).set(other)).body.rows, []);
  await advance(other, first.body.revision).expect(409);
  const pair = await Promise.all([advance(user, first.body.revision), advance(again, first.body.revision)]);
  assert.deepEqual(pair.map((r) => r.status).sort(), [200, 409]);
  const next = pair.find((r) => r.status === 200).body;
  assert.equal(next.rows.length, 6);
  const last = (await advance(user, next.revision).expect(200)).body;
  assert.equal(new Set(last.rows.map((r) => r.key)).size, last.total);
  assert.deepEqual(last.rows.slice(0, 3), first.body.rows);
  assert.deepEqual(Object.keys(last.rows[0]).sort(), ['at', 'key', 'total']);
  await advance(user, last.revision).expect(409);
  assert.equal((await advance(user, last.revision, true)).body.rows.length, 3);
});
test('composed Hindi and Hinglish requests preserve filters, clarify dates and decline advice', async () => {
  const who = await signIn('patient');
  for (const [q, topic, expected] of [
    ['कृपया बताइए मैंने आज कौन सी दवाएं ली हैं?', 'medicines', /ली गई दर्ज/],
    ['mujhe beete kal ki skipped medicines dikhao please', 'medicines', /छोड़ी गई/],
    ['please meri upcoming appointments aaj ki dikhao', 'upcoming', /अपॉइंटमेंट/],
    ['और कल का क्या?', 'unknown', /बीता कल/],
    ['कौन सी दवा लेनी चाहिए', 'unknown', /डॉक्टर/],
    ['mujhe aaj medicines aur appointments dikhao', 'unknown', /सूची/],
    ['mujhe aaj ke pending messages dikhao', 'replies', /संदेश/],
  ]) {
    const r = await question(who, q);
    assert.equal(r.topic, topic, q);
    assert.match(r.text, expected);
  }
});

test('saved chats isolate shared logins, restore the right topic and delete only the selected thread', async () => {
  const patient = await signIn('patient'),
    other = await signIn('patient');
  const chat = async (message, thread = 'new') =>
    (await api.post('/api/ai/chat').set(patient).send({ message, thread }).expect(200)).body;
  const first = await chat('आज ली गई दवाएं');
  const second = await chat('आज की अपॉइंटमेंट');
  const base = '/api/ai/threads';
  const path = base + '/' + first.threadId;
  assert.notEqual(first.threadId, second.threadId);
  assert.equal((await api.get(base).set(patient)).body.length, 2);
  assert.deepEqual((await api.get(base).set(other)).body, []);
  await api.get(path).set(other).expect(404);
  await api.delete(path).set(other).expect(404);
  await api
    .post('/api/ai/chat')
    .set(other)
    .send({ thread: first.threadId, message: 'And yesterday?' })
    .expect(404);
  const follow = await chat('And yesterday?', first.threadId);
  assert.equal(follow.topic, 'medicines');
  assert.equal((await api.get(path).set(patient)).body.turns.length, 2);
  await api.delete(path).set(patient).expect(204);
  await api.get(path).set(patient).expect(404);
  assert.equal((await api.get(base).set(patient)).body[0].id, second.threadId);
});

test('individual history survives another sign-in and expires without exposing a different account', async () => {
  const credentials = { email: randomUUID() + '@example.test', password: randomUUID() };
  const first = await api
    .post('/api/auth/register')
    .send({ ...credentials, firstName: 'Sample', lastName: 'Visitor' })
    .expect(201);
  const result = await api
    .post('/api/ai/chat')
    .set('Authorization', 'Bearer ' + first.body.token)
    .send({ thread: 'new', message: 'आज की अपॉइंटमेंट' })
    .expect(200);
  const path = '/api/ai/threads/' + result.body.threadId;
  const again = await api.post('/api/auth/login').send(credentials).expect(200);
  const who = { Authorization: 'Bearer ' + again.body.token };
  await api
    .get(path)
    .set(await signIn('patient'))
    .expect(404);
  const saved = await api.get(path).set(who).expect(200);
  assert.equal(saved.body.turns[0].answer.text, result.body.text);
  await mongoose
    .model('AssistantThread')
    .updateOne({ _id: result.body.threadId }, { $set: { expires: new Date(0) } });
  await api.get(path).set(who).expect(404);
  assert.deepEqual((await api.get('/api/ai/threads').set(who)).body, []);
});
