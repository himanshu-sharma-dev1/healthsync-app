import { investigationRoutes } from './investigation.js';
import { reconcile } from './case-monitor.js';
import { allow, atClinic, clinicDate, nextDate, route } from './common.js';
import { Visit, scope, linkRechecks } from './visits.js';
import { followUpFor } from './follow-ups.js';
import { medicineRows } from './dispensing.js';

async function scan(user, day, scheduled) {
  const admin = user.role === 'admin';
  const yesterday = nextDate(clinicDate(), -1);
  const rows = await Visit.find({
    ...(scheduled ? {} : scope(user)),
    ...(day === 'yesterday' ? { date: yesterday } : {}),
  })
    .select(
      'patient doctor date time status followUp followUpOf outreach paymentStatus paymentMethod refundRequested orders.id orders.status records.medicines records.revision records.signedAt fills events.action events.at ' +
        (admin ? 'outbox.id outbox.status' : 'messages.sender doses.name doses.at'),
    )
    .sort({ start: -1 });
  await linkRechecks(rows);
  const cases = [];
  for (const v of rows) {
    const items = [];
    const doctor = 'Dr. ' + v.doctor.name;
    const add = (issue, owner, action, path = 'visit/' + v.id) => items.push({ issue, owner, action, path });
    const follow = followUpFor(v);
    if (follow?.status === 'due') {
      const { owner, nextCheck, state } = follow.outreach;
      add(
        'Follow-up · ' + follow.date,
        owner?.name || 'Reception',
        nextCheck > clinicDate()
          ? 'Check response on ' + nextCheck
          : state === 'requested'
            ? 'Review booking request'
            : 'Review booking options',
      );
      items.at(-1).ownerId = owner?.id;
    }
    for (const o of v.orders) {
      if (o.status === 'reviewed') continue;
      const review = ['verified', 'rejected'].includes(o.status);
      add(
        'Report · ' + o.status,
        review ? doctor : 'Laboratory',
        review ? 'Review order' : 'Track progress',
        'care?view=labs&item=' + o.id,
      );
    }
    for (const m of medicineRows(v, user.role)) {
      if (m.status !== 'fulfilled')
        add(
          'Pickup · ' + m.status,
          'Pharmacy',
          'Check fulfillment',
          'care?view=pharmacy&item=' + v.id + '-' + m.index,
        );
    }
    if (admin) {
      for (const d of v.outbox.filter((d) => ['review', 'unavailable'].includes(d.status)))
        add('Delivery · ' + d.status, 'Reception', 'Check delivery', 'deliveries?item=' + d.id);
      if (
        v.refundRequested ||
        v.paymentStatus === 'review' ||
        (['reserved', 'confirmed', 'in-progress', 'completed'].includes(v.status) &&
          ['pending', 'failed'].includes(v.paymentStatus))
      )
        add(
          v.refundRequested ? 'Refund requested' : 'Payment · ' + v.paymentStatus,
          'Billing',
          'Reconcile payment',
        );
    } else {
      const note = v.records.at(-1);
      if (note?.medicines.length) {
        const slots = new Set(v.doses.map((d) => d.name.trim().toLowerCase() + '|' + +d.at));
        const now = Date.now();
        let missing = 0;
        for (const m of note.medicines) {
          for (let day = 0; day < m.days; day++)
            for (const time of m.times) {
              const at = +atClinic(nextDate(m.start, day), time);
              if (at >= now && !slots.has(m.name.trim().toLowerCase() + '|' + at)) missing++;
            }
        }
        if (missing) add('Missing future reminders · ' + missing, doctor, 'Review signed instructions');
      }
      if (
        v.messages.at(-1)?.sender === 'patient' &&
        ['confirmed', 'in-progress', 'completed'].includes(v.status)
      )
        add('Patient awaiting reply', doctor, 'Read message', 'messages?visit=' + v.id);
    }
    cases.push({
      id: v.id,
      due: follow?.status === 'due' ? follow.date : undefined,
      patient: v.patient.name,
      date: v.date,
      time: v.time,
      items,
      canClaim: follow?.status === 'due' && !follow.outreach.owner,
      last: v.events.at(-1)?.action,
    });
  }

  return { ...(await reconcile(cases, user.role, new Date())), yesterday };
}

// Serialize scheduled and on-demand snapshots in this single clinic process.
let queue = Promise.resolve();
function checkCases(user, day, scheduled = false) {
  const result = queue.then(() => scan(user, day, scheduled));
  queue = result.catch(() => {});
  return result;
}
export function monitorCases() {
  let active;
  const tick = () => {
    if (active) return;
    active = Promise.allSettled(['doctor', 'admin'].map((role) => checkCases({ role }, undefined, true)))
      .then((results) => {
        if (results.some((r) => r.status === 'rejected'))
          console.error('Coordination scan incomplete. Retrying next minute.');
      })
      .finally(() => {
        active = undefined;
      });
  };
  tick();
  const timer = setInterval(tick, 60000);
  timer.unref();
  return async () => {
    clearInterval(timer);
    await active;
  };
}
export function coordinationRoute(api) {
  investigationRoutes(api);
  api.get(
    '/agent/coordination',
    allow('doctor', 'admin'),
    route(async (req, res) => {
      res.json(await checkCases(req.user, req.query.day));
    }),
  );
}
