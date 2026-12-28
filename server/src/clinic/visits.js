import { envelope, scheduleMail } from './mail.js';
import { careFields } from './care-schema.js';
import mongoose, { Schema } from 'mongoose';
import { check, validId } from './common.js';

const actor = new Schema({ id: String, name: String, role: String }, { _id: false });
const event = new Schema({ at: Date, action: String, by: actor, detail: String }, { _id: false });
const schema = new Schema(
  {
    ...careFields,
    outbox: [envelope],
    patient: { type: actor, required: true },
    doctor: { type: actor, required: true },
    specialty: String,
    date: String,
    time: String,
    start: Date,
    activeSlot: Boolean,
    amount: Number,
    currency: { type: String, default: 'INR' },
    symptoms: String,
    followUpOf: String,
    requestId: String,
    requestSignature: String,
    status: {
      type: String,
      enum: ['reserved', 'confirmed', 'in-progress', 'completed', 'cancelled', 'missed', 'expired'],
      default: 'reserved',
    },
    paymentStatus: {
      type: String,
      enum: ['pending', 'failed', 'review', 'paid', 'refunded'],
      default: 'pending',
    },
    attempts: [new Schema({ id: String, key: String, scenario: String }, { _id: false })],
    receipt: {
      type: new Schema(
        {
          number: String,
          transaction: String,
          sandbox: Boolean,
          amount: Number,
          currency: String,
          serviceDate: String,
          paidAt: Date,
          refundedAt: Date,
        },
        { _id: false },
      ),
    },
    checkedInAt: Date,
    expiresAt: Date,
    events: [event],
  },
  { timestamps: true, optimisticConcurrency: true },
);

for (const role of ['doctor', 'patient']) {
  schema.index(
    { [role + '.id']: 1, start: 1 },
    { unique: true, partialFilterExpression: { activeSlot: true } },
  );
}
schema.index(
  { followUpOf: 1 },
  { unique: true, partialFilterExpression: { activeSlot: true, followUpOf: { $type: 'string' } } },
);
schema.index({ nextReminder: 1 });
schema.index({ 'outbox.status': 1, 'outbox.due': 1 });
schema.index({ 'patient.id': 1, requestId: 1 }, { unique: true });
export const Visit = mongoose.model('ClinicVisit', schema);

export function audit(visit, by, action, detail = '') {
  scheduleMail(visit, action);
  visit.events.push({
    action,
    at: new Date(),
    by: { id: by.id, name: by.name || [by.firstName, by.lastName].join(' '), role: by.role },
    detail,
  });
}
export function scope(user) {
  return user.role === 'admin' ? {} : { [user.role + '.id']: user.id };
}
export async function loadVisit(user, id) {
  const visit = await Visit.findOne({ ...scope(user), _id: validId(id) });
  check(visit, 404, 'Visit not found');
  await linkRechecks([visit]);
  return visit;
}

export async function linkRechecks(rows) {
  const pending = rows.filter((v) => v.followUp);
  if (!pending.length) return;
  const rechecks = await Visit.find({ followUpOf: { $in: pending.map((v) => v.id) }, activeSlot: true })
    .select('followUpOf status')
    .lean();
  for (const v of pending) {
    const next = rechecks.find((r) => r.followUpOf === v.id);
    if (next)
      v.$locals.recheck = {
        visitId: String(next._id),
        date: v.followUp.date,
        status:
          next.status === 'completed' ? 'attended' : next.status === 'reserved' ? 'reserved' : 'scheduled',
      };
  }
}
export function view(visit, user) {
  const {
    id,
    patient,
    doctor,
    specialty,
    date,
    time,
    start,
    status,
    amount,
    currency,
    paymentStatus,
    expiresAt,
    events,
    createdAt,
  } = visit;
  const row = {
    id,
    patient,
    doctor,
    specialty,
    date,
    time,
    start,
    status,
    amount,
    currency,
    paymentStatus,
    expiresAt,
    events,
    createdAt,
    version: visit.__v,
    checkedInAt: visit.checkedInAt,
    receipt: visit.receipt,
  };
  if (user.role === 'admin') return row;
  const care = {
    ...row,
    symptoms: visit.symptoms,
    records: visit.records,
    doses: visit.doses,
    messages: visit.messages,
    followUp: visit.$locals.recheck || visit.followUp,
    followUpOf: visit.followUpOf,
    consent: visit.consent,
  };
  if (user.role === 'doctor')
    return { ...care, draft: visit.draft, revision: visit.revision, transcript: visit.transcript };
  return { ...care, events: events.filter((e) => e.action !== 'Draft saved') };
}
