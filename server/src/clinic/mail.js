import { randomBytes } from 'node:crypto';
import nodemailer from 'nodemailer';
import { Schema } from 'mongoose';

export const envelope = new Schema(
  {
    id: String,
    kind: String,
    due: Date,
    createdAt: Date,
    tries: Number,
    status: String,
    acceptedAt: Date,
    attemptedAt: Date,
    deferred: Boolean,
    doseId: String,
    slot: Date,
    revision: Number,
  },
  { _id: false },
);
export function enqueue(v, kind, extras = {}) {
  v.outbox.push({
    id: randomBytes(12).toString('hex'),
    kind,
    due: new Date(),
    createdAt: new Date(),
    tries: 0,
    status: 'queued',
    ...extras,
  });
}
export function scheduleMail(v, event) {
  // Cancel pending work for the previous slot in the same save as the visit.
  if (
    [
      'Rescheduled',
      'Appointment cancelled',
      'Consultation started',
      'Missed appointment recorded',
      'Patient checked in',
    ].includes(event)
  ) {
    for (const job of v.outbox) if (job.slot && job.status === 'queued') job.status = 'cancelled';
  }
  if (event === 'Visit summary amended') {
    for (const job of v.outbox)
      if ((job.doseId || job.revision) && job.status === 'queued') job.status = 'cancelled';
  }
  if (
    [
      'Payment verified',
      'Pay at reception selected',
      'Collection recorded at reception',
      'Reception recorded refund',
      'Razorpay test refund verified',
      'Lab order reviewed',
      'Sandbox refund issued',
      'Appointment cancelled',
      'Rescheduled',
      'Visit summary signed',
      'Visit summary amended',
    ].includes(event)
  )
    enqueue(v, event);
  if (
    ['Payment verified', 'Pay at reception selected', 'Rescheduled'].includes(event) &&
    v.start > Date.now() &&
    (v.paymentStatus === 'paid' || v.paymentMethod === 'desk')
  ) {
    enqueue(v, 'Appointment reminder', { due: new Date(v.start - 3600000), slot: v.start });
  }
  if (event.startsWith('Visit summary') && v.followUp) {
    enqueue(v, 'Follow-up reminder', {
      due: new Date(v.followUp.date + 'T09:00:00+05:30'),
      revision: v.revision,
    });
  }
}
export function localMail({ sandbox, captureMail, smtpHost }) {
  if ((!sandbox && !captureMail) || !smtpHost) return null;
  const transport = nodemailer.createTransport({
    host: smtpHost,
    port: 1025,
    secure: false,
    connectionTimeout: 4000,
    greetingTimeout: 4000,
    socketTimeout: 8000,
  });
  return async (to, subject, text, id) => {
    const info = await transport.sendMail({
      from: 'HealthSync <clinic@healthsync.example.test>',
      to,
      subject,
      text,
      messageId: id ? '<' + id + '@healthsync.example.test>' : undefined,
    });
    if (!info.accepted.length) throw new Error('Sandbox mail not accepted');
  };
}
