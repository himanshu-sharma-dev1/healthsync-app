import { allow, atClinic, clinicDate, nextDate, route } from './common.js';
import { Visit, scope, linkRechecks } from './visits.js';
import { followUpFor } from './follow-ups.js';
import { medicineRows } from './dispensing.js';

// Rebuild from the same persisted handoffs at every check. No second task store.
export function coordinationRoute(api) {
  api.get(
    '/agent/coordination',
    allow('doctor', 'admin'),
    route(async (req, res) => {
      const admin = req.user.role === 'admin';
      const yesterday = nextDate(clinicDate(), -1);
      const rows = await Visit.find({
        ...scope(req.user),
        ...(req.query.day === 'yesterday' ? { date: yesterday } : {}),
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
        const add = (issue, owner, action, path = 'visit/' + v.id) =>
          items.push({ issue, owner, action, path });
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
        for (const m of medicineRows(v, req.user.role)) {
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
        if (items.length)
          cases.push({
            id: v.id,
            patient: v.patient.name,
            date: v.date,
            time: v.time,
            items,
            canClaim: follow?.status === 'due' && !follow.outreach.owner,
            last: v.events.at(-1)?.action,
          });
      }
      res.json({ cases, yesterday, checkedAt: new Date() });
    }),
  );
}
