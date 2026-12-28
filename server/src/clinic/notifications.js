import { enqueue } from './mail.js';
import { z } from 'zod';
import { Schema, model } from 'mongoose';
import { route, clinicDate } from './common.js';
import { Visit, scope, linkRechecks } from './visits.js';
import { scheduleNext } from './records.js';
import User from '../models/User.js';
import { followUpFor } from './follow-ups.js';

const Inbox = model('Inbox', new Schema({ user: { type: String, unique: true }, read: [String] }));

// Persist reminders in the same revision as their dose. A concurrent amendment
// wins via optimistic concurrency. A subsequent tick picks up outstanding work.
export async function deliverDue() {
  const now = new Date();
  const rows = await Visit.find({ nextReminder: { $lte: now } })
    .sort({ nextReminder: 1 })
    .limit(60);
  for (const visit of rows) {
    const patient = await User.findById(visit.patient.id).select('enabled reminderOptIn');
    for (const dose of visit.doses) {
      if (dose.status !== 'scheduled' || !dose.remindAt || dose.remindAt > now) continue;
      if (patient?.enabled && patient.reminderOptIn) {
        dose.notifiedAt = now;
        enqueue(visit, 'Medication reminder', { doseId: dose.id });
      }
      dose.remindAt = undefined;
    }
    scheduleNext(visit);
    try {
      await visit.save();
    } catch (e) {
      if (e.name !== 'VersionError') throw e;
    }
  }
}

function entries(visit, user) {
  const items = [];
  const add = (kind, key, at, title, body) =>
    items.push({ id: visit.id + '-' + key, visitId: visit.id, kind, at, title, body });
  const other = user.role === 'patient' ? 'Dr. ' + visit.doctor.name : visit.patient.name;
  const label = other + ' · ' + visit.date + ' at ' + visit.time + ' IST';
  visit.events.forEach((event, i) => {
    if (event.action === 'Draft saved' && user.role !== 'doctor') return;
    if (event.action === 'Follow-up invitation')
      return add('follow-up', 'log' + i, event.at, event.action, event.detail);
    add('visit', 'log' + i, event.at, event.action, label);
  });
  const follow = followUpFor(visit);
  if (
    follow?.status === 'due' &&
    user.role !== 'patient' &&
    follow.outreach.nextCheck <= clinicDate() &&
    follow.outreach.owner?.id === user.id
  ) {
    add(
      'follow-up',
      'retry' + follow.outreach.nextCheck,
      new Date(follow.outreach.nextCheck + 'T00:00:00+05:30'),
      'Check follow-up response',
      label,
    );
  }
  if (user.role === 'admin') return items;
  visit.messages.forEach((msg, i) => {
    if (msg.sender !== user.role) add('message', 'msg' + i, msg.at, 'New message', other);
  });
  if (user.role === 'patient' && user.reminderOptIn) {
    for (const dose of visit.doses) {
      if (dose.status === 'scheduled' && dose.notifiedAt)
        add(
          'medicine',
          dose.id + dose.notifiedAt.getTime(),
          dose.notifiedAt,
          'Medication reminder',
          dose.name + ' · View your schedule',
        );
    }
    if (
      visit.status === 'confirmed' &&
      !visit.checkedInAt &&
      visit.start > Date.now() &&
      visit.start - Date.now() <= 3600000
    )
      add(
        'visit',
        'soon' + visit.start.getTime(),
        new Date(visit.start - 3600000),
        'Appointment within one hour',
        label,
      );
  }
  if (
    (user.role === 'doctor' || user.reminderOptIn) &&
    visit.followUp &&
    follow?.status === 'due' &&
    visit.followUp.date <= clinicDate()
  )
    add(
      'follow-up',
      'due' + visit.followUp.date,
      visit.records.at(-1).signedAt,
      'Follow-up due',
      other + ' · ' + visit.followUp.date,
    );
  return items;
}

export function notificationRoutes(api) {
  api.get(
    '/notifications',
    route(async (req, res) => {
      const [visits, box] = await Promise.all([
        Visit.find(scope(req.user)),
        Inbox.findOne({ user: req.user.id }),
      ]);
      await linkRechecks(visits);
      const read = new Set(box?.read);
      res.json(
        visits
          .flatMap((v) => entries(v, req.user))
          .sort((a, b) => b.at - a.at)
          .slice(0, 150)
          .map((e) => ({ ...e, read: read.has(e.id) })),
      );
    }),
  );
  api.post(
    '/notifications/read',
    route(async (req, res) => {
      const { ids } = z.object({ ids: z.array(z.string().min(1).max(128)).max(150) }).parse(req.body);
      await Inbox.updateOne(
        { user: req.user.id },
        { $addToSet: { read: { $each: ids } } },
        { upsert: true },
      );
      res.json({ read: ids.length });
    }),
  );
}
