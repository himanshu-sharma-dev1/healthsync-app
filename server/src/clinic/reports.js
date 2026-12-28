import { z } from 'zod';
import { allow, check, clinicDate, dateOnly, nextDate, route, validId } from './common.js';
import { Visit, linkRechecks, scope } from './visits.js';
import { followUpFor } from './follow-ups.js';

const range = z.object({ from: dateOnly, to: dateOnly, doctorId: z.string().optional() });
const empty = () => ({
  confirmed: 0,
  inProgress: 0,
  completed: 0,
  checkedIn: 0,
  missed: 0,
  cancelled: 0,
  held: 0,
  review: 0,
  waitSamples: 0,
  waitMs: 0,
  paid: 0,
  refunded: 0,
  openFollowUps: 0,
  unassigned: 0,
});
function summary(row) {
  const { waitMs, ...metrics } = row;
  const decided = row.completed + row.missed;
  return {
    ...metrics,
    meanWait: row.waitSamples ? Math.round(waitMs / row.waitSamples / 6000) / 10 : null,
    noShowPercent: decided ? Math.round((row.missed * 1000) / decided) / 10 : null,
    net: row.paid - row.refunded,
    booked: row.confirmed + row.inProgress + decided,
  };
}

// Scheduling, settlement and recheck obligations each have their own date.
export async function practiceReport(user, { from, to, doctorId }) {
  const count = 1 + (Date.parse(to) - Date.parse(from)) / 86400000;
  check(count >= 1 && count <= 366, 400, 'Choose a range of 1 to 366 days.');
  const filter = scope(user);
  if (doctorId) {
    check(user.role === 'admin' || user.id === doctorId, 403, 'Select your own practice.');
    filter['doctor.id'] = validId(doctorId);
  }
  const rows = await Visit.find(filter).select(
    'status date time doctor paymentStatus checkedInAt events.action events.at receipt.amount receipt.paidAt receipt.refundedAt followUp followUpOf outreach',
  );
  await linkRechecks(rows);
  const days = new Map(Array.from({ length: count }, (_, i) => [nextDate(from, i), empty()]));
  for (const v of rows) {
    const day = days.get(v.date);
    if (day) {
      if (v.status === 'confirmed') {
        day.confirmed++;
        if (v.checkedInAt) day.checkedIn++;
      } else if (v.status === 'in-progress') day.inProgress++;
      else if (v.status === 'reserved') {
        day.held++;
        if (v.paymentStatus === 'review') day.review++;
      } else if (['missed', 'completed', 'cancelled'].includes(v.status)) day[v.status]++;
      const started = v.events.find((e) => e.action === 'Consultation started')?.at;
      if (v.checkedInAt && started >= v.checkedInAt) {
        day.waitMs += started - v.checkedInAt;
        day.waitSamples++;
      }
    }
    const booking = followUpFor(v);
    if (booking?.status === 'due') {
      const due = days.get(booking.date);
      if (due) {
        due.openFollowUps++;
        if (!booking.outreach.owner) due.unassigned++;
      }
    }
    if (v.receipt) {
      for (const [field, at] of [
        ['paid', v.receipt.paidAt],
        ['refunded', v.receipt.refundedAt],
      ]) {
        const entry = at && days.get(clinicDate(at.getTime()));
        if (entry) entry[field] += v.receipt.amount;
      }
    }
  }
  const totals = empty();
  for (const row of days.values()) for (const key of Object.keys(totals)) totals[key] += row[key];
  return {
    from,
    to,
    totals: summary(totals),
    days: [...days].map(([date, row]) => ({ date, ...summary(row) })),
  };
}

export function reportRoutes(api) {
  api.get(
    '/reports',
    allow('admin', 'doctor'),
    route(async (req, res) => {
      res.json(await practiceReport(req.user, range.parse(req.query)));
    }),
  );
}
