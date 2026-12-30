import mongoose, { Schema } from 'mongoose';
import { clinicDate } from './common.js';

// Operational state only. Never persist excerpts, contact details or model output.
const schema = new Schema(
  {
    _id: String,
    status: String,
    since: Date,
    checked: Date,
    fingerprint: String,
    history: [new Schema({ at: Date, action: String, count: Number }, { _id: false })],
  },
  { versionKey: false },
);
const Case = mongoose.model('ClinicCoordination', schema);

export function transition(previous, items, followDate, now) {
  const open = items.length > 0;
  if (!open && !previous) return;
  const since = open && previous && previous.status !== 'clear' ? previous.since : now;
  const overdue = followDate && followDate < clinicDate(+now);
  const status = !open ? 'clear' : overdue || +now - Number(since) >= 86400000 ? 'review' : 'open';
  const fingerprint = JSON.stringify(items.map((i) => [i.issue, i.path, i.ownerId || '', i.action]));
  let action;
  if (!previous) action = 'Opened';
  else if (previous.status === 'clear' && open) action = 'Reopened';
  else if (previous.status !== status)
    action = status === 'clear' ? 'Cleared' : status === 'review' ? 'Review due' : 'Open';
  else if (previous.fingerprint !== fingerprint) action = 'Evidence changed';
  return {
    status,
    since: open ? since : previous.since,
    checked: now,
    fingerprint,
    history: action
      ? [...(previous?.history || []), { at: now, action, count: items.length }].slice(-20)
      : previous.history,
  };
}

export async function reconcile(rows, role, now) {
  const ids = rows.map((v) => role + ':' + v.id);
  const saved = await Case.find({ _id: { $in: ids } }).lean();
  const prior = new Map(saved.map((c) => [c._id, c]));
  const writes = [],
    closed = [],
    cases = [];
  for (const [i, row] of rows.entries()) {
    const id = ids[i],
      old = prior.get(id);
    const state = transition(old, row.items, row.due, now);
    if (!state) continue;
    const { status, history, since, checked } = state;
    if (status !== 'clear' || old?.status !== 'clear')
      writes.push({ updateOne: { filter: { _id: id }, update: { $set: state }, upsert: true } });
    if (status === 'clear') {
      closed.push({ id: row.id, patient: row.patient, date: row.date, at: history.at(-1).at });
    } else cases.push({ ...row, status, history, since, checked });
  }
  if (writes.length) await Case.bulkWrite(writes);
  cases.sort((a, b) => Number(b.status === 'review') - Number(a.status === 'review') || a.since - b.since);
  return { cases, closed: closed.sort((a, b) => b.at - a.at).slice(0, 10), checkedAt: now };
}
