import { z } from 'zod';
import mongoose, { model, Schema } from 'mongoose';
import User from '../models/User.js';
import { allow, check, dateOnly, displayUser, route, short, slotTime, validId } from './common.js';
import { revokeSessions } from './identity.js';
import { Visit } from './visits.js';

const Change = model(
  'ClinicChange',
  new Schema({ who: String, subject: String, action: String, at: Date }),
);
const hours = z
  .object({
    opens: slotTime,
    closes: slotTime,
    days: z.array(z.number().int().min(0).max(6)).min(1).max(7),
    leave: z.array(dateOnly).max(180),
  })
  .refine((h) => h.opens < h.closes);
const doctorInfo = z.object({
  specialty: short,
  consultationFee: z.number().int().min(1).max(100000),
  language: short,
  experience: z.number().int().min(0).max(80),
});
const newDoctor = doctorInfo.extend({
  firstName: short,
  lastName: short,
  email: z.email().max(200).toLowerCase(),
  password: z.string().min(10).max(72),
});
const newPatient = newDoctor
  .pick({ firstName: true, lastName: true, email: true, password: true })
  .strict();
const log = (actor, subject, action) =>
  Change.create({ who: actor.id, subject: subject.id, action, at: new Date() });
function account(u) {
  return {
    ...displayUser(u),
    email: u.email,
    enabled: u.enabled,
    isVerified: u.isVerified,
    demo: u.clinicDemo,
    ...(u.role === 'doctor'
      ? {
          hours: u.hours,
          specialty: u.specialty,
          consultationFee: u.consultationFee,
          experience: u.experience,
          language: u.language,
        }
      : {}),
  };
}

export function administrationRoutes(api, options) {
  api.get(
    '/admin',
    allow('admin'),
    route(async (req, res) => {
      const [users, changes] = await Promise.all([
        User.find()
          .select(
            'email enabled isVerified firstName lastName role clinicDemo hours specialty consultationFee experience language',
          )
          .sort({ firstName: 1 }),
        Change.find().sort({ at: -1 }).limit(100).lean(),
      ]);
      res.json({
        users: users.map(account),
        changes,
        database: mongoose.connection.readyState === 1,
        sandbox: options.sandbox,
      });
    }),
  );
  api.post(
    '/admin/patients',
    allow('admin'),
    route(async (req, res) => {
      const fields = newPatient.parse(req.body);
      check(
        !(await User.exists({ email: fields.email })),
        409,
        'That email is already registered. Find the existing patient first.',
      );
      const patient = await User.create({ ...fields, role: 'patient' });
      await log(req.user, patient, 'Patient registered at reception');
      res.status(201).json(account(patient));
    }),
  );
  api.post(
    '/admin/doctors',
    allow('admin'),
    route(async (req, res) => {
      const fields = newDoctor.parse(req.body);
      check(!(await User.exists({ email: fields.email })), 409, 'Email already registered');
      const doc = await User.create({ ...fields, role: 'doctor', isVerified: false });
      await log(req.user, doc, 'Doctor added for review');
      res.status(201).json(account(doc));
    }),
  );
  api.patch(
    '/admin/users/:id',
    allow('admin'),
    route(async (req, res) => {
      const user = await User.findById(validId(req.params.id));
      check(user && user.role !== 'admin', 403, 'This account cannot be changed here');
      const fields = z
        .object({ enabled: z.boolean().optional(), isVerified: z.boolean().optional() })
        .strict()
        .parse(req.body);
      if (fields.enabled === false || fields.isVerified === false) {
        check(
          !(await Visit.exists({
            [user.role + '.id']: user.id,
            status: { $in: ['reserved', 'confirmed', 'in-progress'] },
          })) || user.role === 'patient',
          409,
          'Reassign or cancel upcoming visits first',
        );
      }
      if (fields.isVerified !== undefined) check(user.role === 'doctor', 400, 'Only doctors need review');
      Object.assign(user, fields);
      await user.save();
      if (!user.enabled || !user.isVerified) await revokeSessions(user.id);
      await log(
        req.user,
        user,
        fields.enabled !== undefined
          ? user.enabled
            ? 'Account restored'
            : 'Account suspended'
          : user.isVerified
            ? 'Doctor approved'
            : 'Doctor approval withdrawn',
      );
      res.json(account(user));
    }),
  );
  api.put(
    '/admin/doctors/:id',
    allow('admin'),
    route(async (req, res) => {
      const fields = doctorInfo.parse(req.body);
      const doc = await User.findOneAndUpdate(
        { _id: validId(req.params.id), role: 'doctor' },
        { $set: fields },
        { new: true },
      );
      check(doc, 404, 'Doctor unavailable');
      await log(req.user, doc, 'Practice details updated');
      res.json(account(doc));
    }),
  );
  api.put(
    '/doctors/:id/hours',
    allow('admin', 'doctor'),
    route(async (req, res) => {
      const doc = await User.findOne({ _id: validId(req.params.id), role: 'doctor' });
      check(doc && (doc.id === req.user.id || req.user.role === 'admin'), 403, 'Select your own schedule');
      const plan = hours.parse(req.body);
      const existing = await Visit.find({
        'doctor.id': doc.id,
        status: { $in: ['reserved', 'confirmed', 'in-progress'] },
        start: { $gte: new Date() },
      })
        .select('date time')
        .lean();
      const conflict = existing.find(
        (v) =>
          v.time < plan.opens ||
          v.time >= plan.closes ||
          !plan.days.includes(new Date(v.date).getUTCDay()) ||
          plan.leave.includes(v.date),
      );
      if (conflict)
        check(
          false,
          409,
          'Move the existing appointment on ' + conflict.date + ' at ' + conflict.time + ' first.',
        );
      doc.hours = plan;
      await doc.save();
      await log(req.user, doc, 'Practice hours updated');
      res.json(account(doc));
    }),
  );
}
