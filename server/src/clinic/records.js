import { randomUUID } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { z } from 'zod';
import {
  allow,
  atClinic,
  check,
  clinicDate,
  dateOnly,
  hhmm,
  nextDate,
  route,
  short,
  text,
} from './common.js';
import { audit, loadVisit, view, Visit } from './visits.js';
import User from '../models/User.js';

const med = z.object({
  name: short,
  instructions: z.string().trim().min(1).max(500),
  times: z
    .array(hhmm)
    .min(1)
    .max(6)
    .refine((t) => new Set(t).size === t.length),
  start: dateOnly,
  days: z.number().int().min(1).max(90),
});
const revision = z.object({ revision: z.number().int().nonnegative() });
const preparation = z.strictObject({
  title: short,
  reference: z.string().trim().max(120),
  documentDate: z.union([dateOnly, z.literal('')]),
  body: z.string().trim().min(1).max(8000),
  reviewed: z.literal(true),
});

async function openIntake(req) {
  const v = await loadVisit(req.user, req.params.id);
  check(
    ['reserved', 'confirmed'].includes(v.status),
    409,
    'The intake has closed. Use a visit message for further updates.',
  );
  return v;
}
const draft = revision.extend({
  summary: text,
  instructions: text,
  medicines: z.array(med).max(10),
  followUp: z.union([dateOnly, z.literal('')]),
  source: z.enum(['manual', 'assisted']).default('manual'),
  references: z
    .array(z.string().regex(/^(intake|turn:\d{1,3})$/))
    .max(301)
    .default([]),
});

function checkRevision(v, body) {
  check(
    v.revision === body.revision,
    409,
    'This note has changed. Reload the latest version before editing.',
  );
}
export function plannedDoses(record, reported, now) {
  const doses = [];
  const key = (name, at) => name.trim().toLowerCase() + '|' + at.getTime();
  const completed = new Set(reported.map((d) => key(d.name, d.at)));
  const scheduled = new Set();
  for (const m of record.medicines) {
    const previous = doses.length;
    let alreadyReported = false;
    for (let day = 0; day < m.days; day++) {
      for (const time of m.times) {
        const at = atClinic(nextDate(m.start, day), time);
        // A signed amendment replaces only outstanding work. Keep self-reports
        // even if a revision lands in the very minute the dose was reported.
        const slot = key(m.name, at);
        if (completed.has(slot)) {
          alreadyReported = true;
          continue;
        }
        if (at.getTime() < now - 59999) continue;
        check(!scheduled.has(slot), 400, 'The same medicine and time are listed twice');
        scheduled.add(slot);
        doses.push({
          id: randomUUID(),
          name: m.name,
          instructions: m.instructions,
          at,
          status: 'scheduled',
          remindAt: at,
          revision: record.revision,
        });
      }
    }
    check(
      alreadyReported || doses.length > previous,
      400,
      'Choose at least one upcoming time for each medicine',
    );
  }
  check(doses.length <= 1200, 400, 'Schedule exceeds the clinic limit of 1,200 dose times');
  return doses.sort((a, b) => a.at - b.at);
}
export function scheduleNext(v) {
  v.nextReminder = v.doses
    .filter((d) => d.status === 'scheduled' && d.remindAt)
    .map((d) => d.remindAt)
    .sort((a, b) => a - b)[0];
}

export function careRoutes(api, { sandbox }) {
  // Only explicitly reviewed text reaches the clinic. A patient attachment is
  // separate from the doctor's note, record history and assistant context.
  api.post(
    '/appointments/:id/preparation',
    allow('patient'),
    route(async (req, res) => {
      const v = await openIntake(req);
      check(!v.preparation, 409, 'Remove the current document before sharing a different one.');
      const { title, documentDate, reference, body } = preparation.parse(req.body);
      v.preparation = { title, documentDate, reference, body, filedAt: new Date() };
      audit(v, req.user, 'Patient shared a document');
      await v.save();
      res.json(view(v, req.user));
    }),
  );
  api.delete(
    '/appointments/:id/preparation',
    allow('patient'),
    route(async (req, res) => {
      const v = await openIntake(req);
      const { filedAt } = z.object({ filedAt: z.iso.datetime() }).parse(req.body);
      check(
        v.preparation?.filedAt.toISOString() === filedAt,
        409,
        'The document changed. Reopen it before removing it.',
      );
      v.preparation = undefined;
      audit(v, req.user, 'Patient removed a document');
      await v.save();
      res.json(view(v, req.user));
    }),
  );
  api.patch(
    '/appointments/:id/intake',
    allow('patient'),
    route(async (req, res) => {
      const v = await openIntake(req);
      const { symptoms } = z.object({ symptoms: z.string().trim().min(1).max(1200) }).parse(req.body);
      if (v.symptoms !== symptoms) {
        v.symptoms = symptoms;
        audit(v, req.user, 'Patient updated visit intake');
        await v.save();
      }
      res.json(view(v, req.user));
    }),
  );
  api.post(
    '/appointments/:id/start',
    allow('doctor'),
    route(async (req, res) => {
      const v = await loadVisit(req.user, req.params.id);
      check(v.status === 'confirmed', 409, 'A confirmed visit is required');
      check(
        sandbox || Math.abs(v.start - Date.now()) < 3600000,
        409,
        'Visit outside the consultation window',
      );
      v.status = 'in-progress';
      audit(v, req.user, 'Consultation started');
      await v.save();
      res.json(view(v, req.user));
    }),
  );
  api.get(
    '/appointments/:id/background',
    allow('doctor'),
    route(async (req, res) => {
      const v = await loadVisit(req.user, req.params.id);
      check(['confirmed', 'in-progress', 'completed'].includes(v.status), 409, 'Visit unavailable');
      const patient = await User.findById(v.patient.id)
        .select('allergies conditions medicalHistory -_id')
        .lean();
      res.json(patient);
    }),
  );
  api.post(
    '/appointments/:id/draft',
    allow('doctor'),
    route(async (req, res) => {
      const v = await loadVisit(req.user, req.params.id);
      check(['in-progress', 'completed'].includes(v.status), 409, 'Start the consultation before drafting');
      const fields = draft.parse(req.body);
      checkRevision(v, fields);
      if (fields.source === 'manual') fields.references = [];
      check(
        fields.references.every((ref) =>
          ref === 'intake' ? !!v.symptoms : !!v.transcript[Number(ref.slice(5))],
        ),
        400,
        'A draft source does not belong to this visit.',
      );
      v.revision++;
      v.draft = { ...fields, revision: v.revision };
      audit(v, req.user, 'Draft saved');
      await v.save();
      res.json(view(v, req.user));
    }),
  );
  api.post(
    '/appointments/:id/sign',
    allow('doctor'),
    route(async (req, res) => {
      const v = await loadVisit(req.user, req.params.id);
      checkRevision(v, revision.parse(req.body));
      check(v.draft && ['in-progress', 'completed'].includes(v.status), 409, 'Save a draft first');
      check(
        v.draft.summary && v.draft.instructions,
        400,
        'Complete the summary and instructions before signing',
      );
      check(
        !v.draft.followUp || v.draft.followUp === v.followUp?.date || v.draft.followUp >= clinicDate(),
        400,
        'Choose a current or future recheck date',
      );
      if (v.followUp && v.followUp.date !== v.draft.followUp) {
        check(
          !(await Visit.exists({ followUpOf: v.id, activeSlot: true })),
          409,
          'Review the existing recheck appointment first',
        );
      }
      const record = { ...v.draft.toObject(), signedAt: new Date(), signedBy: v.doctor.name };
      const previous = v.records.at(-1)?.toObject();
      if (previous && isDeepStrictEqual(previous.medicines, record.medicines)) {
        // Amending a note must not undo a snooze or invalidate a patient's existing reminder link.
        // Keep reports on their original signed revision.
        for (const d of v.doses) if (d.status === 'scheduled') d.revision = record.revision;
      } else {
        const reported = v.doses.filter((d) => d.status !== 'scheduled');
        v.doses = [...reported, ...plannedDoses(record, reported, Date.now())];
        scheduleNext(v);
      }
      v.records.push(record);
      v.draft = undefined;
      v.consent = false;
      v.status = 'completed';
      if (v.followUp?.date !== record.followUp) {
        v.outreach = undefined;
        delete v.$locals.interruption;
        v.followUp = record.followUp
          ? { date: record.followUp, status: 'due', requestedAt: record.signedAt }
          : undefined;
      }
      audit(v, req.user, v.records.length === 1 ? 'Visit summary signed' : 'Visit summary amended');
      await v.save();
      res.json(view(v, req.user));
    }),
  );
  api.post(
    '/appointments/:id/dose',
    allow('patient'),
    route(async (req, res) => {
      const v = await loadVisit(req.user, req.params.id);
      const { id, status } = z
        .object({ id: z.uuid(), status: z.enum(['taken', 'skipped', 'snooze']) })
        .parse(req.body);
      const dose = v.doses.find((d) => d.id === id);
      check(dose, 404, 'This reminder is no longer active');
      check(dose.status === 'scheduled' && dose.at <= new Date(), 409, 'Only due doses can be recorded');
      if (status === 'snooze') {
        dose.remindAt = new Date(Date.now() + 10 * 60000);
        dose.notifiedAt = undefined;
      } else {
        dose.status = status;
        dose.reportedAt = new Date();
        dose.remindAt = undefined;
      }
      scheduleNext(v);
      await v.save();
      res.json(view(v, req.user));
    }),
  );
  api.post(
    '/appointments/:id/dose-correction',
    allow('patient'),
    route(async (req, res) => {
      const v = await loadVisit(req.user, req.params.id);
      const { id, previous, status } = z
        .object({
          id: z.uuid(),
          previous: z.enum(['taken', 'skipped']),
          status: z.enum(['taken', 'skipped', 'scheduled']),
        })
        .parse(req.body);
      const dose = v.doses.find((d) => d.id === id);
      check(dose, 404, 'This report is unavailable');
      check(
        previous === dose.status && status !== previous,
        409,
        'The medicine log changed. Refresh and check your report.',
      );
      if (status === 'scheduled')
        check(
          v.records.at(-1)?.revision === dose.revision,
          409,
          'A revised prescription replaced this schedule. You can still correct your report.',
        );
      const at = new Date();
      dose.changes.push({ from: previous, to: status, at });
      dose.reportedAt = status === 'scheduled' ? undefined : at;
      dose.notifiedAt = undefined;
      dose.status = status;
      await v.save();
      res.json(view(v, req.user));
    }),
  );
  api.post(
    '/appointments/:id/messages',
    allow('patient', 'doctor'),
    route(async (req, res) => {
      const v = await loadVisit(req.user, req.params.id);
      check(
        ['confirmed', 'in-progress', 'completed'].includes(v.status),
        409,
        'Messaging is unavailable for this visit',
      );
      const { body } = z.object({ body: z.string().trim().min(1).max(1500) }).parse(req.body);
      check(v.messages.length < 500, 409, 'Message limit reached');
      v.messages.push({ sender: req.user.role, name: v[req.user.role].name, body, at: new Date() });
      await v.save();
      res.json(view(v, req.user));
    }),
  );
}
