import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import User from '../models/User.js';
import { allow, check, nameOf, route, validId } from './common.js';
import { Visit, loadVisit } from './visits.js';
import { documents, bundle } from './fhir.js';

const request = z.strictObject({
  document: z.string().min(1).max(96),
  doctorId: z.string(),
  hours: z.union([z.literal(1), z.literal(24)]),
  approved: z.literal(true),
});

async function recipients(v) {
  const ids = await Visit.distinct('doctor.id', {
    'patient.id': v.patient.id,
    status: { $in: ['confirmed', 'in-progress', 'completed'] },
  });
  const clinicians = await User.find({
    _id: { $in: ids, $ne: v.doctor.id },
    role: 'doctor',
    isVerified: true,
    enabled: true,
  })
    .select('firstName lastName specialty')
    .sort({ firstName: 1 });
  return clinicians.map((d) => ({ id: d.id, name: nameOf(d), specialty: d.specialty }));
}
function current(docs, key) {
  const doc = docs.find((d) => d.key === key);
  check(doc, 409, 'This document is no longer current. Choose a signed version.');
  return doc;
}
function details(grant, docs, doctors) {
  const status = grant.revokedAt
    ? 'revoked'
    : grant.expiresAt <= new Date()
      ? 'expired'
      : !docs.some((d) => d.key === grant.document)
        ? 'superseded'
        : !doctors.some((d) => d.id === grant.doctorId)
          ? 'unavailable'
          : 'active';
  return { ...grant.toObject(), status };
}
function send(res, v, doc) {
  res.type('application/fhir+json').json(bundle(v, doc));
}
export function exchangeRoutes(api) {
  // This exercise shares one document between workspaces in this clinic.
  // A grant never grants access to the source appointment, account or chat.
  api.get(
    '/exchange/incoming',
    allow('doctor'),
    route(async (req, res) => {
      const me = req.user;
      if (!me.isVerified) return res.json([]);
      const patients = await Visit.distinct('patient.id', {
        'doctor.id': me.id,
        status: { $in: ['confirmed', 'in-progress', 'completed'] },
      });
      const results = await Visit.find({
        'patient.id': { $in: patients },
        grants: {
          $elemMatch: { doctorId: me.id, expiresAt: { $gt: new Date() }, revokedAt: { $exists: false } },
        },
      }).select(
        'patient.name doctor.name grants records.revision records.signedAt records.medicines.name status orders.id orders.test orders.status orders.reports.version orders.reports.review.at',
      );
      const visible = [];
      for (const v of results) {
        const docs = documents(v);
        for (const g of v.grants)
          if (g.doctorId === me.id && details(g, docs, [me]).status === 'active') {
            visible.push({
              id: g.id,
              patient: v.patient.name,
              author: v.doctor.name,
              title: g.title,
              version: g.version,
              expiresAt: g.expiresAt,
            });
          }
      }
      res.json(visible.sort((a, b) => a.expiresAt - b.expiresAt));
    }),
  );
  api.post(
    '/exchange/incoming/:grant/open',
    allow('doctor'),
    route(async (req, res) => {
      const v = await Visit.findOne({
        grants: { $elemMatch: { id: req.params.grant, doctorId: req.user.id } },
      });
      check(v, 404, 'Shared document not found.');
      const grant = v.grants.find((g) => g.id === req.params.grant && g.doctorId === req.user.id);
      const docs = documents(v);
      check(
        details(grant, docs, await recipients(v)).status === 'active',
        409,
        'This share has ended. Ask the patient for a new share.',
      );
      const doc = current(docs, grant.document);
      grant.lastOpenedAt = new Date();
      grant.opened += 1;
      await v.save();
      send(res, v, doc);
    }),
  );
  api.get(
    '/exchange/:id',
    allow('patient', 'doctor'),
    route(async (req, res) => {
      const v = await loadVisit(req.user, req.params.id);
      const docs = documents(v);
      if (req.user.role === 'doctor') return res.json({ documents: docs, recipients: [], grants: [] });
      const doctors = await recipients(v);
      res.json({
        documents: docs,
        recipients: doctors,
        grants: v.grants.map((g) => details(g, docs, doctors)).reverse(),
      });
    }),
  );
  api.get(
    '/exchange/:id/documents/:key',
    allow('patient', 'doctor'),
    route(async (req, res) => {
      const v = await loadVisit(req.user, req.params.id);
      send(res, v, current(documents(v), req.params.key));
    }),
  );
  api.post(
    '/exchange/:id/grants',
    allow('patient'),
    route(async (req, res) => {
      const body = request.parse(req.body);
      const v = await loadVisit(req.user, req.params.id);
      const docs = documents(v),
        doc = current(docs, body.document),
        doctors = await recipients(v);
      const recipient = doctors.find((d) => d.id === validId(body.doctorId));
      check(recipient, 409, 'Select another verified doctor you have a visit with.');
      check(
        !v.grants.some(
          (g) =>
            g.doctorId === recipient.id &&
            g.document === doc.key &&
            details(g, docs, doctors).status === 'active',
        ),
        409,
        'This document is already shared with that doctor.',
      );
      v.grants.push({
        id: randomUUID(),
        doctorId: recipient.id,
        doctor: recipient.name,
        title: doc.title,
        version: doc.version,
        document: doc.key,
        createdAt: new Date(),
        expiresAt: new Date(Date.now() + body.hours * 3600000),
      });
      await v.save();
      res.status(201).json(details(v.grants.at(-1), docs, doctors));
    }),
  );
  api.post(
    '/exchange/:id/grants/:grant/revoke',
    allow('patient'),
    route(async (req, res) => {
      const v = await loadVisit(req.user, req.params.id);
      const grant = v.grants.find((g) => g.id === req.params.grant);
      check(grant, 404, 'Share not found.');
      if (!grant.revokedAt) {
        grant.revokedAt = new Date();
        await v.save();
      }
      res.json(details(grant, documents(v), []));
    }),
  );
}
