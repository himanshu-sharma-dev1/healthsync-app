import { test } from 'node:test';
import assert from 'node:assert/strict';
import { briefing } from '../src/clinic/agent.js';
import { transition } from '../src/clinic/case-monitor.js';

const queues = {
  patient: ['upcoming', 'reminders', 'labs', 'pickup', 'rechecks', 'messages', 'payments'],
  doctor: ['waiting', 'drafts', 'labs', 'outreach', 'rechecks', 'messages', 'pickup'],
  admin: ['waiting', 'payments', 'outreach', 'deliveries', 'unsigned', 'rechecks', 'labs', 'pickup'],
  lab: ['orders', 'processing', 'rejected', 'verified'],
  pharmacy: ['ready', 'partial', 'held'],
};
const scenarios = [
  'normal',
  'temporary read',
  'failed read',
  'offline',
  'forbidden',
  'invalid priority',
  'duplicate',
  'missing usage',
  'second outage',
  'extra argument',
];
// 9 patient checks run locally. The provider stub is only used for staff.
for (const [role, allowed] of Object.entries(queues)) {
  for (const focus of ['shift', 'outstanding', 'handoffs']) {
    for (const scenario of role === 'patient' ? scenarios.slice(0, 3) : scenarios) {
      test('agent policy / ' + [role, focus, scenario].join(' / '), async () => {
        const calls = [],
          reads = [];
        const [first, also] = allowed;
        const tools = () => async (key) => {
          reads.push(key);
          if (
            key === first &&
            (scenario === 'failed read' ||
              (scenario === 'temporary read' && reads.filter((k) => k === first).length === 1))
          )
            throw Error('private exception');
          return { key, total: 1, sources: [{ path: 'visit/synthetic', label: 'private fixture' }] };
        };
        const decide = async (input, usage) => {
          calls.push(input);
          if (scenario === 'offline' || (scenario === 'second outage' && input.step === 'focus'))
            throw Error('provider down');
          if (scenario !== 'missing usage') usage({ totalTokenCount: 12 });
          if (input.step === 'focus') return { first: scenario === 'invalid priority' ? also : first, also };
          if (scenario === 'extra argument') return { checks: [first], patient: 'private' };
          return {
            checks:
              scenario === 'forbidden'
                ? ['send_message']
                : scenario === 'duplicate'
                  ? [first, first]
                  : [first],
          };
        };
        const result = await briefing({ role }, focus, role === 'patient' ? null : decide, tools);
        assert.equal(result.incomplete, scenario === 'failed read');
        assert.equal(
          result.fallback,
          role !== 'patient' &&
            [
              'failed read',
              'offline',
              'forbidden',
              'invalid priority',
              'second outage',
              'extra argument',
            ].includes(scenario),
        );
        assert.equal(result.sampleOnly, role !== 'patient');
        assert.ok(reads.every((k) => allowed.includes(k)));
        assert.doesNotMatch(JSON.stringify(calls), /private|synthetic|visit\//);
        assert.doesNotMatch(JSON.stringify(result.trace), /private|synthetic|visit\//);
        assert.equal(reads.filter((k) => k === first).length, scenario.includes('read') ? 2 : 1);
        const expected = (role === 'patient' || result.fallback ? allowed : [first, also]).filter(
          (k) => k !== first || !result.incomplete,
        );
        assert.deepEqual(result.cards.map((c) => c.key).sort(), [...expected].sort());
        assert.equal(result.calls, calls.length);
        if (role !== 'patient' && !result.fallback) {
          assert.equal(calls.length, 2);
          assert.deepEqual(calls[1].totals, { [first]: 1 });
          assert.equal(result.tokens?.total, scenario === 'missing usage' ? undefined : 24);
        }
      });
    }
  }
}
const now = new Date('2026-12-29T12:00:00Z');
const items = [{ issue: 'Pending', path: 'visit/fixture', action: 'Check' }];
for (const [name, due, elapsed, status] of [
  ['yesterday', '2026-12-28', 0, 'review'],
  ['today', '2026-12-29', 0, 'open'],
  ['future', '2026-12-30', 0, 'open'],
  ['before deadline', undefined, 86399999, 'open'],
  ['deadline', undefined, 86400000, 'review'],
  ['after deadline', undefined, 86400001, 'review'],
  ['clinic midnight', '2026-12-29', 23400000, 'review'],
]) {
  test('coordination lifecycle / ' + name, () => {
    const opened = transition(null, items, due, now);
    const checked = transition(opened, items, due, new Date(+now + elapsed));
    assert.equal(checked.status, status);
    const clear = transition(checked, [], undefined, new Date(+now + elapsed + 1));
    assert.equal(clear.status, 'clear');
    const again = transition(clear, [], undefined, new Date(+now + elapsed + 2));
    assert.equal(again.history.length, clear.history.length);
    const reopened = transition(again, items, undefined, new Date(+now + elapsed + 3));
    assert.equal(reopened.history.at(-1).action, 'Reopened');
    assert.equal(reopened.status, 'open');
  });
}

for (const [name, change] of Object.entries({
  owner: { ownerId: 'staff' },
  destination: { path: 'visit/other' },
  status: { issue: 'Reviewed' },
  action: { action: 'Review' },
})) {
  test('changed evidence / ' + name, () => {
    const original = transition(null, items, undefined, now);
    const updated = transition(original, [{ ...items[0], ...change }], undefined, new Date(+now + 1));
    assert.equal(updated.history.at(-1).action, 'Evidence changed');
    assert.equal(updated.since, original.since);
    assert.equal(
      transition(updated, [{ ...items[0], ...change }], undefined, new Date(+now + 2)).history.length,
      2,
    );
  });
}

test('an empty model selection expands to scoped queues and promotes nonempty evidence', async () => {
  const result = await briefing(
    { role: 'doctor' },
    'handoffs',
    async ({ step }) => (step === 'plan' ? { checks: ['waiting'] } : { first: 'waiting', also: 'drafts' }),
    () => async (key) => ({ key, total: key === 'outreach' ? 1 : 0, sources: [] }),
  );
  assert.equal(result.cards[0].key, 'outreach');
  assert.equal(result.sampleOnly, true);
  assert.equal(result.calls, 2);
  assert.equal(result.cards.length, queues.doctor.length);
  assert.ok(!result.cards.some((c) => c.key === 'deliveries'));
});
