import { envelope, scheduleMail } from './mail.js';
import { careFields } from './care-schema.js';
import mongoose, { Schema } from 'mongoose';
import { check, validId } from './common.js';
import { followDate, followUpFor } from './follow-ups.js';

const actor = new Schema({ id: String, name: String, role: String }, { _id: false });
const event = new Schema({ at: Date, action: String, by: actor, detail: String }, { _id: false });
const schema = new Schema(
  {
    ...careFields,
    sample: Boolean,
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
    outreach: new Schema(
      {
        state: String,
        owner: actor,
        attempts: Number,
        updatedAt: Date,
        nextCheck: String,
        reason: String,
      },
      { _id: false },
    ),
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
    attempts: [new Schema({ id: String, key: String, scenario: String, provider: String }, { _id: false })],
    receipt: {
      type: new Schema(
        {
          number: String,
          transaction: String,
          simulatedProvider: String,
          providerReference: String,
          method: String,
          refundReference: String,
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
    paymentMethod: String,
    refundRequested: Date,
    checkout: new Schema({ attempt: String, session: String, startedAt: Date }, { _id: false }),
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
schema.index(
  { 'receipt.method': 1, 'receipt.transaction': 1 },
  { unique: true, partialFilterExpression: { 'receipt.method': { $type: 'string' } } },
);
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
  const pending = rows.filter(followDate);
  if (!pending.length) return;
  const rechecks = await Visit.find({ followUpOf: { $in: pending.map((v) => v.id) } })
    .select('followUpOf status activeSlot date time createdAt events.action events.at')
    .sort({ activeSlot: -1, createdAt: -1 })
    .lean();
  const latest = new Map();
  for (const r of rechecks) if (!latest.has(r.followUpOf)) latest.set(r.followUpOf, r);
  for (const v of pending) {
    const next = latest.get(v.id);
    // Mail delivery also changes updatedAt. Only a booking event can reopen outreach.
    if (next && !next.activeSlot && !(v.followUp?.requestedAt > next.createdAt)) {
      const event = next.events.findLast((e) =>
        ['Missed appointment recorded', 'Appointment cancelled', 'Reservation expired'].includes(e.action),
      );
      v.$locals.interruption = { status: next.status, at: event?.at ?? next.createdAt };
    }
    if (next?.activeSlot)
      v.$locals.recheck = {
        visitId: String(next._id),
        bookedDate: next.date,
        bookedTime: next.time,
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
    // Only the person who submitted this reservation needs to match a lost reply.
    ...(!visit.sample && user.id && events[0]?.by?.id === user.id && { bookingReference: visit.requestId }),
    ...(visit.sample && { sample: true }),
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
    paymentMethod: visit.paymentMethod,
    testProvider:
      visit.receipt?.simulatedProvider ||
      (visit.paymentStatus === 'review' && !visit.checkout ? visit.attempts?.at(-1)?.provider : undefined),
    refundRequested: visit.refundRequested,
    followUp: followUpFor(visit),
    followUpOf: visit.followUpOf,
  };
  if (user.role === 'admin') return row;
  const care = {
    ...row,
    symptoms: visit.symptoms,
    preparation: visit.preparation,
    records: visit.records,
    doses: visit.doses,
    messages: visit.messages,
    consent: visit.consent,
  };
  if (user.role === 'doctor')
    return { ...care, draft: visit.draft, revision: visit.revision, transcript: visit.transcript };
  return { ...care, events: events.filter((e) => e.action !== 'Draft saved') };
}
