import { z } from 'zod';
import { check, nameOf, short, validId } from './common.js';
import { Visit, audit } from './visits.js';

const line = {
  requestId: z.uuid(),
  revision: z.number().int().positive(),
  index: z.number().int().min(0).max(9),
};
const request = z.discriminatedUnion('action', [
  z.strictObject({ ...line, action: z.literal('dispense'), units: z.number().int().positive().max(1200) }),
  z.strictObject({ ...line, action: z.literal('hold'), reason: short }),
  z.strictObject({ ...line, action: z.literal('resume') }),
]);

// The sandbox counts one practice unit per scheduled time. A wording-only
// amendment, or reordering the list, must never restore a filled balance.
export function medicineKey(m) {
  return JSON.stringify([m.name.trim().toLowerCase(), m.start, [...m.times].sort()]);
}
export function medicineRows(visit, role) {
  const current = visit.records.at(-1);
  if (!current) return [];
  return current.medicines.map((m, index) => {
    const history = visit.fills.filter((f) => f.key === medicineKey(m));
    const filled = history.reduce((n, f) => n + (f.units || 0), 0);
    const total = m.days * m.times.length;
    const remaining = Math.max(0, total - filled);
    const paused = history.at(-1)?.action === 'hold';
    const status = !remaining ? 'fulfilled' : paused ? 'on hold' : filled ? 'partial' : 'ready';
    const base = { signedAt: current.signedAt, revision: current.revision, index, status };
    if (role === 'admin') return base;
    return {
      ...base,
      name: m.name,
      instructions: m.instructions,
      times: m.times,
      start: m.start,
      days: m.days,
      total,
      filled,
      remaining,
      history: history.map(({ action, revision, by, at, units, reason }) => ({
        action,
        revision,
        by,
        at,
        units,
        reason,
      })),
    };
  });
}

export async function dispense(req, res) {
  const data = request.parse(req.body);
  const visit = await Visit.findById(validId(req.params.id));
  check(visit, 404, 'Prescription not found');
  const item = medicineRows(visit, 'pharmacy')[data.index];
  check(
    item && data.revision === item.revision,
    409,
    'The prescription changed. Refresh the signed version.',
  );
  const prior = visit.fills.find((f) => f.requestId === data.requestId);
  if (prior) {
    check(
      prior.action === data.action &&
        prior.line === data.index &&
        prior.revision === data.revision &&
        prior.units === data.units &&
        prior.reason === data.reason,
      409,
      'That handoff reference is already in use.',
    );
    return res.json(item);
  }
  check(item.remaining > 0, 409, 'This prescription has already been filled.');
  check(
    (item.status === 'on hold') === (data.action === 'resume'),
    409,
    'Check the current hold status before continuing.',
  );
  if (data.action === 'dispense')
    check(data.units <= item.remaining, 409, 'Quantity exceeds the signed balance.');
  visit.fills.push({
    ...data,
    key: medicineKey(item),
    line: data.index,
    at: new Date(),
    by: nameOf(req.user),
  });
  audit(
    visit,
    req.user,
    {
      dispense: 'Pharmacy handoff recorded',
      hold: 'Pharmacy handoff paused',
      resume: 'Pharmacy handoff resumed',
    }[data.action],
  );
  await visit.save();
  res.json(medicineRows(visit, 'pharmacy')[data.index]);
}
