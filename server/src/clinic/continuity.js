import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { allow, check, nameOf, route, short, validId } from './common.js';
import { audit, loadVisit, scope, Visit } from './visits.js';
import { medicineRows, dispense } from './dispensing.js';

const message = z.string().trim().min(1).max(1200);
const version = z.number().int().nonnegative();
const changeOrder = z.discriminatedUnion('action', [
  ...['accept', 'collect', 'process', 'reorder'].map((action) =>
    z.strictObject({ action: z.literal(action) }),
  ),
  z.strictObject({ action: z.literal('reject'), reason: short }),
  z.strictObject({ action: z.literal('verify'), text: message, version }),
  z.strictObject({ action: z.literal('amend'), version, text: message, reason: short }),
  z.strictObject({ action: z.literal('review'), version, comment: message }),
]);

export function newOrder(test, doctor, at = new Date()) {
  return {
    id: randomUUID(),
    test,
    status: 'ordered',
    orderedAt: at,
    updatedAt: at,
    reports: [],
    history: [{ at, status: 'ordered', by: doctor }],
  };
}

function taskInfo(v) {
  return { visitId: v.id, patient: v.patient.name, doctor: v.doctor.name, date: v.date, time: v.time };
}

function labRow(v, o, role) {
  const common = {
    ...taskInfo(v),
    id: o.id,
    orderedAt: o.orderedAt,
    updatedAt: o.updatedAt,
    status: o.status,
  };
  if (role === 'admin') return common;
  // Keep draft results and internal rejection notes out of the patient workspace.
  if (role === 'patient') return { ...common, test: o.test, reports: o.reports.filter((r) => r.review) };
  const reports =
    role === 'lab'
      ? o.reports.map(({ version, text, at, by, reason }) => ({ version, text, at, by, reason }))
      : o.reports;
  return { ...common, test: o.test, reports, reason: o.reason, history: o.history };
}

const transitions = {
  accept: [['ordered'], 'accepted'],
  collect: [['accepted'], 'collected'],
  process: [['collected'], 'processing'],
  verify: [['processing'], 'verified'],
  amend: [['verified', 'reviewed'], 'verified'],
  review: [['verified'], 'reviewed'],
  reject: [['ordered', 'accepted', 'collected', 'processing'], 'rejected'],
  reorder: [['rejected'], 'ordered'],
};

function advance(o, body, user) {
  const [from, to] = transitions[body.action];
  check(from.includes(o.status), 409, 'The order has changed. Refresh to check its current step.');
  if ('version' in body)
    check(body.version === o.reports.length, 409, 'The report changed. Review the latest version.');
  const by = nameOf(user),
    at = new Date();
  if (body.action === 'verify' || body.action === 'amend') {
    o.reports.push({ version: o.reports.length + 1, at, by, text: body.text, reason: body.reason });
  }
  if (body.action === 'review') o.reports.at(-1).review = { at, by, comment: body.comment };
  o.reason = body.action === 'reject' ? body.reason : undefined;
  o.history.push({ at, by, status: to, reason: body.reason });
  o.status = to;
  o.updatedAt = at;
}

export async function careTasks(user, sampleOnly = false) {
  const { role } = user;
  const match = ['patient', 'doctor'].includes(role) ? scope(user) : {};
  if (sampleOnly) match.sample = true;
  const visits = await Visit.find({
    ...match,
    $or: [{ 'orders.0': { $exists: true } }, { 'records.medicines.0': { $exists: true } }],
  })
    .select('patient doctor date time orders records.medicines records.revision records.signedAt fills')
    .sort({ start: -1 });
  const orders = role === 'pharmacy' ? [] : visits.flatMap((v) => v.orders.map((o) => labRow(v, o, role)));
  const medicines =
    role === 'lab'
      ? []
      : visits.flatMap((v) => medicineRows(v, role).map((row) => ({ ...taskInfo(v), ...row })));
  return { orders, medicines };
}

export function continuityRoutes(api) {
  api.get(
    '/care',
    allow('patient', 'doctor', 'admin', 'lab', 'pharmacy'),
    route(async (req, res) => {
      res.json(await careTasks(req.user));
    }),
  );
  api.post('/care/:id/medicines', allow('pharmacy'), route(dispense));
  api.post(
    '/care/:id/orders',
    allow('doctor'),
    route(async (req, res) => {
      const { test } = z.strictObject({ test: short }).parse(req.body);
      const v = await loadVisit(req.user, req.params.id);
      check(['in-progress', 'completed'].includes(v.status), 409, 'Start the consultation first.');
      check(
        !v.orders.some((o) => o.test.toLowerCase() === test.toLowerCase() && o.status !== 'reviewed'),
        409,
        'This test is already in the worklist.',
      );
      v.orders.push(newOrder(test, v.doctor.name));
      audit(v, req.user, 'Lab order placed');
      await v.save();
      res.status(201).json(labRow(v, v.orders.at(-1), req.user.role));
    }),
  );
  api.post(
    '/care/:id/orders/:order',
    allow('doctor', 'lab'),
    route(async (req, res) => {
      const body = changeOrder.parse(req.body);
      const doctor = ['review', 'reorder'].includes(body.action);
      check(req.user.role === (doctor ? 'doctor' : 'lab'), 403, 'This step belongs to another workspace.');
      const visit = doctor
        ? await loadVisit(req.user, req.params.id)
        : await Visit.findOne({ _id: validId(req.params.id), 'orders.id': req.params.order });
      const o = visit?.orders.find((r) => r.id === req.params.order);
      check(o, 404, 'Order not found');
      advance(o, body, req.user);
      audit(visit, req.user, body.action === 'amend' ? 'Lab report amended' : 'Lab order ' + o.status);
      await visit.save();
      res.json(labRow(visit, o, req.user.role));
    }),
  );
}
