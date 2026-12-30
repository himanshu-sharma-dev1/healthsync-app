import { allow, check, clinicDate, nextDate, route } from './common.js';
import { loadVisit, Visit, scope } from './visits.js';
import { followUpFor } from './follow-ups.js';
import { directoryOpenings } from './scheduling.js';

export async function attendance(user, filter, hindi = false) {
  const today = clinicDate();
  const rows = await Visit.find({
    ...scope(user),
    followUpOf: { $exists: true, $ne: null },
    status: { $in: ['completed', 'missed'] },
    date: { $gte: nextDate(today, -13), $lte: today },
  })
    .select(
      'date patient.name status followUpOf' +
        (user.role === 'admin' ? ' outbox.slot outbox.status start' : ''),
    )
    .sort({ date: -1 });
  const split = nextDate(today, -6);
  const period = (items) => ({
    total: items.length,
    missed: items.filter((v) => v.status === 'missed').length,
  });
  const current = rows.filter((v) => v.date >= split),
    previous = rows.filter((v) => v.date < split);
  const describe = (items) => {
    const p = period(items);
    return p.total ? p.missed + ' of ' + p.total + ' missed' : 'no completed or missed follow-ups';
  };
  const missed = current.filter((v) => v.status === 'missed');
  const parents = missed.length
    ? await Visit.find({ ...scope(user), _id: { $in: missed.map((v) => v.followUpOf) } }).select(
        'outreach.state outreach.owner.id',
      )
    : [];
  if (filter === 'missed' || filter === 'previous') {
    const subset = filter === 'previous' ? previous : current;
    const selected = subset.filter((v) => v.status === 'missed');
    const range = filter === 'previous' ? [nextDate(today, -13), nextDate(today, -7)] : [split, today];
    return {
      topic: 'attendance',
      text:
        range.join(' – ') +
        ' IST · ' +
        (hindi
          ? subset.length
            ? subset.length + ' में से ' + selected.length + ' फॉलो-अप छूटे।'
            : 'कोई पूरा या छूटा हुआ फॉलो-अप नहीं मिला।'
          : describe(subset)),
      sources: selected.map((v) => ({ id: v.id, label: v.patient.name + ' · ' + v.date })),
    };
  }
  const evidence = [];
  if (user.role === 'admin' && missed.length) {
    const jobs = missed.map((v) => v.outbox.find((d) => d.slot && +d.slot === +v.start));
    const failed = jobs.filter((j) => ['review', 'unavailable'].includes(j?.status)).length;
    const absent = jobs.filter((j) => !j).length;
    evidence.push(
      failed +
        ' of ' +
        missed.length +
        ' missed visits have an appointment reminder exception. ' +
        absent +
        ' have no matching email job.',
    );
  }
  const assigned = parents.filter((v) => v.outreach?.owner?.id).length;
  return {
    topic: 'attendance',
    quote: evidence.join(' ') || undefined,
    text:
      split +
      ' to ' +
      today +
      ' IST · ' +
      describe(current) +
      '. Previous seven days · ' +
      describe(previous) +
      '. ' +
      (missed.length
        ? assigned +
          ' of ' +
          parents.length +
          ' linked parent visits currently have outreach owners. The records do not establish why someone missed a visit.'
        : ''),
    sources: rows.map((v) => ({ id: v.id, label: v.patient.name + ' · ' + v.date + ' · ' + v.status })),
  };
}

export function investigationRoutes(api) {
  api.get(
    '/agent/coordination/:id/investigate',
    allow('admin', 'doctor'),
    route(async (req, res) => {
      const v = await loadVisit(req.user, req.params.id);
      const follow = followUpFor(v);
      const steps = [];
      const add = (tool, finding, path = 'visit/' + v.id) => steps.push({ tool, finding, path });
      add('Visit', v.date + ' · ' + v.status);
      if (follow) {
        add(
          'Linked booking',
          follow.bookedDate
            ? follow.status + ' · ' + follow.bookedDate + ' ' + follow.bookedTime
            : follow.status + ' · requested ' + follow.date,
          'visit/' + (follow.visitId || v.id),
        );
        if (follow.status === 'due') {
          const o = follow.outreach;
          add(
            'Outreach',
            (o.owner?.name || 'Unassigned') +
              ' · ' +
              o.state +
              ' · ' +
              o.attempts +
              ' invitations' +
              (follow.lastIssue ? ' · Last booking ' + follow.lastIssue : ''),
          );
          const today = clinicDate();
          if (o.nextCheck > today) add('Waiting for response', 'Check again on ' + o.nextCheck);
          else {
            const day = follow.date < today ? today : follow.date;
            if (day > nextDate(today, 90)) add('Availability', 'Outside the scheduling window.');
            else
              try {
                const openings = await directoryOpenings(day, v.patient.id);
                const slots = openings.find((row) => row.doctor.id === v.doctor.id)?.slots || [];
                add(
                  'Both calendars',
                  day +
                    ' · ' +
                    (slots.length
                      ? slots.slice(0, 3).join(', ') + ' IST · Unreserved. Confirm before booking.'
                      : 'No shared opening found.'),
                );
              } catch {
                add('Availability', 'Check unavailable. Open the visit to check manually.');
              }
          }
        }
      }
      for (const order of v.orders.filter((o) => o.status !== 'reviewed'))
        add(
          'Report handoff',
          order.status +
            ' · ' +
            (['verified', 'rejected'].includes(order.status) ? 'Doctor review' : 'Laboratory processing'),
          'care?view=labs&item=' + order.id,
        );
      if (req.user.role === 'admin') {
        for (const d of v.outbox.filter((d) => ['unavailable', 'review'].includes(d.status)))
          add('Delivery', d.status, 'deliveries?item=' + d.id);
        add('Payment', v.refundRequested ? 'Refund requested' : v.paymentStatus);
      } else if (v.messages.length)
        add(
          'Last message',
          v.messages.at(-1).sender === 'patient' ? 'Patient awaiting reply' : 'Doctor replied',
          'messages?visit=' + v.id,
        );
      res.json({ steps, at: new Date() });
    }),
  );
}

// Only compare the two latest signed revisions inside the caller's scope.
export async function compareSigned(user, visitId) {
  const filter = scope(user);
  if (user.role === 'doctor') {
    check(visitId, 400, 'Choose a visit first.');
    const v = await loadVisit(user, visitId);
    filter['patient.id'] = v.patient.id;
    filter.start = { $lte: v.start };
  }
  const rows = await Visit.find({ ...filter, status: 'completed', 'records.0': { $exists: true } })
    .sort({ start: -1 })
    .limit(2)
    .select('date records')
    .slice('records', -1);
  const sources = rows.map((v) => ({
    id: v.id,
    label: v.date + ' · Signed revision ' + v.records[0].revision,
  }));
  if (rows.length < 2)
    return { topic: 'comparison', sources, text: 'Two signed visits are needed to compare records.' };
  const [a, b] = rows.map((v) => v.records[0]);
  const fields = ['instructions', 'summary', 'followUp', 'medicines'].filter(
    (k) => JSON.stringify(a[k]) !== JSON.stringify(b[k]),
  );
  return {
    topic: 'comparison',
    sources,
    text: fields.length
      ? 'Changed fields · ' +
        fields.map((k) => (k === 'followUp' ? 'follow-up' : k)).join(', ') +
        '. Compare the signed sources before drawing conclusions.'
      : 'The four signed fields match.',
    quote: rows.map((v) => v.date + ' · ' + v.records[0].instructions).join('\n'),
  };
}
