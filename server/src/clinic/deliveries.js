import { allow, check, route, validId } from './common.js';
import { Visit, linkRechecks } from './visits.js';
import User from '../models/User.js';
import { followUpFor } from './follow-ups.js';
import { allowsReminder, alertTime, reminderFields } from './reminders.js';

async function validReminder(visit, job, patient) {
  if (!patient?.enabled) return false;
  if (!job.kind.includes('reminder')) return true;
  if (!allowsReminder(patient, 'mail')) return false;
  if (job.slot)
    return (
      visit.status === 'confirmed' &&
      !visit.checkedInAt &&
      visit.start > Date.now() &&
      +job.slot === +visit.start
    );
  if (job.doseId)
    return visit.doses.some((d) => d.id === job.doseId && d.status === 'scheduled' && d.notifiedAt);
  await linkRechecks([visit]);
  return followUpFor(visit)?.status === 'due' && visit.records.at(-1)?.revision === job.revision;
}

async function attempt(v, job, send) {
  const query = { _id: v._id, outbox: { $elemMatch: { id: job.id, status: 'queued' } } };
  const current = await Visit.findOneAndUpdate(
    query,
    {
      $set: { 'outbox.$.status': 'sending', 'outbox.$.attemptedAt': new Date() },
      $inc: { 'outbox.$.tries': 1 },
    },
    { new: true },
  );
  if (!current) return;
  const item = current.outbox.find((d) => d.id === job.id);
  const result = { deferred: false };
  try {
    const patient = await User.findById(current.patient.id).select('email ' + reminderFields);
    const now = new Date();
    const available = alertTime(patient, now);
    if (!(await validReminder(current, item, patient))) result.status = 'cancelled';
    else if (item.kind.includes('reminder') && available > now) {
      result.status = item.slot && available >= item.slot ? 'cancelled' : 'queued';
      result.deferred = result.status === 'queued';
      result.due = available;
      result.tries = item.tries - 1;
    } else if (!send) result.status = 'unavailable';
    else {
      // Do not put patient details, medication names or report text in notifications.
      const hindi = patient.reminderLanguage === 'hi' && item.kind.includes('reminder');
      await send(
        patient.email,
        hindi ? 'HealthSync · क्लिनिक की सूचना' : 'HealthSync · Clinic notification',
        hindi
          ? 'आपके HealthSync सैंडबॉक्स में नई सूचना है। देखने के लिए साइन इन करें।'
          : 'There is an update in your private HealthSync sandbox. Sign in to review your notifications.',
        item.id,
      );
      result.status = 'accepted';
      result.acceptedAt = new Date();
    }
  } catch (e) {
    // Only an unambiguous connection failure is retried automatically.
    if (e.code === 'ECONNREFUSED' && item.tries < 3) {
      result.status = 'queued';
      result.due = new Date(Date.now() + 30000 * item.tries);
    } else result.status = 'review';
  }
  await Visit.updateOne(
    { _id: v._id, 'outbox.id': item.id },
    { $set: Object.fromEntries(Object.entries(result).map(([key, value]) => ['outbox.$.' + key, value])) },
  );
}
export async function deliverMail(send) {
  const now = new Date();
  const stalled = { status: 'sending', attemptedAt: { $lt: new Date(Date.now() - 120000) } };
  await Visit.updateMany(
    { outbox: { $elemMatch: stalled } },
    { $set: { 'outbox.$[job].status': 'review' } },
    { arrayFilters: [{ 'job.status': stalled.status, 'job.attemptedAt': stalled.attemptedAt }] },
  );
  const rows = await Visit.find({ outbox: { $elemMatch: { status: 'queued', due: { $lte: now } } } })
    .select('outbox')
    .limit(25);
  for (const v of rows)
    for (const job of v.outbox) if (job.status === 'queued' && job.due <= now) await attempt(v, job, send);
}
export function deliveryRoutes(api) {
  api.get(
    '/admin/deliveries',
    allow('admin'),
    route(async (req, res) => {
      const item = req.query.item === undefined ? undefined : validId(req.query.item);
      const rows = await Visit.find(item ? { 'outbox.id': item } : {})
        .select('outbox')
        .lean();
      const deliveries = rows.flatMap((v) =>
        (v.outbox || [])
          .filter((d) => !item || d.id === item)
          .map(({ id, kind, status, createdAt, acceptedAt, tries, due }) => ({
            id,
            visitId: v._id,
            kind: kind === 'Medication reminder' ? 'Personal reminder' : kind,
            status,
            createdAt,
            acceptedAt,
            tries,
            due,
          })),
      );
      res.json(deliveries.sort((a, b) => b.createdAt - a.createdAt).slice(0, 200));
    }),
  );
  api.post(
    '/admin/deliveries/:id/retry',
    allow('admin'),
    route(async (req, res) => {
      const changed = await Visit.updateOne(
        {
          outbox: {
            $elemMatch: { id: validId(req.params.id), status: { $in: ['review', 'unavailable'] } },
          },
        },
        {
          $set: { 'outbox.$.status': 'queued', 'outbox.$.due': new Date() },
          $push: {
            events: {
              action: 'Delivery retry requested',
              at: new Date(),
              by: { id: req.user.id, name: req.user.firstName, role: 'admin' },
            },
          },
        },
      );
      check(changed.modifiedCount, 409, 'Refresh to check the latest delivery state');
      res.json({ status: 'queued' });
    }),
  );
}
