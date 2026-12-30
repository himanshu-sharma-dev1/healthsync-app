import mongoose from 'mongoose';
import { createHash, randomBytes } from 'node:crypto';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import User from '../models/User.js';
import { route, check, displayUser, short, text, validId, hhmm } from './common.js';
import { Visit } from './visits.js';

const Session = mongoose.model(
  'ClinicSession',
  new mongoose.Schema({
    digest: { type: String, unique: true },
    user: { type: mongoose.ObjectId, ref: 'User' },
    assistant: new mongoose.Schema(
      { role: String, topic: String, filter: String, day: String, visitId: String, at: Date },
      { _id: false },
    ),
    expiresAt: { type: Date, expires: 0 },
  }),
);
const Reset = mongoose.model(
  'ClinicReset',
  new mongoose.Schema({
    digest: String,
    user: { type: mongoose.ObjectId, unique: true },
    expiresAt: { type: Date, expires: 0 },
  }),
);
const digest = (token) => createHash('sha256').update(token).digest('hex');
const tokenFrom = (req) => req.get('Authorization')?.match(/^Bearer ([a-f0-9]{64})$/)?.[1];
const email = z.email().max(200).toLowerCase();
const password = z.string().min(8).max(72);
const credentials = z.object({ email, password });
const registration = credentials.extend({
  firstName: short,
  lastName: short,
  role: z.literal('patient').optional(),
});
const profile = z
  .object({
    phone: z.string().trim().max(30),
    emergencyContact: z.string().trim().max(150),
    allergies: z.array(short).max(20),
    conditions: z.array(short).max(20),
    medicalHistory: text,
    reminderOptIn: z.boolean(),
    reminderChannel: z.enum(['in-app', 'mail', 'both']).optional(),
    reminderLanguage: z.enum(['en', 'hi']).optional(),
    quietStart: z.union([hhmm, z.literal('')]).optional(),
    quietEnd: z.union([hhmm, z.literal('')]).optional(),
  })
  .refine(
    ({ quietStart, quietEnd }) =>
      (quietStart === undefined && quietEnd === undefined) ||
      (quietStart === '' && quietEnd === '') ||
      (!!quietStart && !!quietEnd && quietStart !== quietEnd),
    { path: ['quietHours'] },
  );

export const examples = [
  ['patient', 'Maya', 'Shah'],
  ['doctor', 'Aditi', 'Rao', 'General medicine', 650, 12, 'English, Hindi'],
  ['doctor', 'Ishaan', 'Mehta', 'Dermatology', 800, 9, 'English, Hindi, Marathi'],
  ['doctor', 'Leela', 'Nair', 'Paediatrics', 700, 11, 'English, Malayalam'],
  ['admin', 'Vikram', 'Das'],
  ['lab', 'Kavya', 'Singh'],
  ['pharmacy', 'Neel', 'Roy'],
  ['doctor', 'Anika', 'Kapoor', 'Cardiology', 1100, 14, 'English, Hindi'],
  ['doctor', 'Dev', 'Menon', 'Orthopaedics', 950, 10, 'English, Tamil, Malayalam'],
  ['doctor', 'Farah', 'Ali', 'Ophthalmology', 850, 8, 'English, Urdu, Hindi'],
  ['doctor', 'Kunal', 'Sen', 'ENT', 700, 7, 'English, Bengali'],
  ['doctor', 'Meera', 'Iyer', 'Nutrition', 550, 6, 'English, Tamil'],
  ['doctor', 'Nikhil', 'Joshi', 'Neurology', 1200, 16, 'English, Marathi'],
  ['doctor', 'Rhea', 'Bose', 'Family medicine', 650, 11, 'English, Bengali, Hindi'],
  ['doctor', 'Samar', 'Khan', 'Physiotherapy', 600, 9, 'English, Hindi'],
  ['doctor', 'Tara', 'Reddy', 'General medicine', 750, 13, 'English, Telugu'],
  ...[
    'Arjun Sethi',
    'Diya Batra',
    'Kabir Verma',
    'Nina Thomas',
    'Rohan Jain',
    'Siya Patel',
    'Vivaan Gupta',
    'Zoya Mir',
    'Amrita Bose',
    'Imran Aziz',
    'Priya Kumar',
    'Yash Pandey',
    'Ira Dutta',
    'Harsh Joshi',
    'Reva Suri',
    'Manav Rao',
    'Naina Das',
  ].map((name) => ['patient', ...name.split(' ')]),
].map(([role, firstName, lastName, specialty, consultationFee, experience, language]) => ({
  role,
  firstName,
  lastName,
  specialty,
  consultationFee,
  experience,
  language,
  email: firstName.toLowerCase() + '@clinic.example.test',
}));

export async function initIdentity(sandbox, practiceAccounts) {
  await Promise.all([User.init(), Session.init(), Reset.init()]);
  if (!sandbox) {
    if (!practiceAccounts) return;
    const existing = new Set(await User.distinct('email'));
    for (const example of examples) {
      const key = example.firstName.toLowerCase();
      const email = key + '@practice.example.test';
      if (existing.has(email) || !Object.hasOwn(practiceAccounts, key)) continue;
      const password = z.string().min(16).max(72).parse(practiceAccounts[key]);
      await User.create({ ...example, email, password, isVerified: true, clinicDemo: false });
    }
    return;
  }
  const existing = new Set(await User.distinct('email', { email: { $in: examples.map((e) => e.email) } }));
  await Promise.all(
    examples
      .filter((e) => !existing.has(e.email))
      .map((example) =>
        User.create({
          ...example,
          password: randomBytes(32).toString('hex'),
          isVerified: true,
          clinicDemo: true,
        }),
      ),
  );
}

export function myProfile(user) {
  const fields =
    user.role === 'patient'
      ? [
          'phone',
          'emergencyContact',
          'allergies',
          'conditions',
          'medicalHistory',
          'reminderOptIn',
          'reminderChannel',
          'reminderLanguage',
          'quietStart',
          'quietEnd',
        ]
      : user.role === 'doctor'
        ? ['hours', 'specialty', 'consultationFee', 'language', 'experience']
        : [];
  return {
    ...displayUser(user),
    email: user.email,
    demo: user.clinicDemo,
    ...Object.fromEntries(fields.map((key) => [key, user[key]])),
  };
}
export async function identify(token) {
  if (!token || typeof token !== 'string') return null;
  const session = await Session.findOne({ digest: digest(token), expiresAt: { $gt: new Date() } }).lean();
  return session && User.findOne({ _id: session.user, enabled: true });
}
async function issue(res, user, status = 200) {
  check(
    user?.enabled && (user.role !== 'doctor' || user.isVerified),
    403,
    'Account unavailable. Contact the clinic.',
  );
  const token = randomBytes(32).toString('hex');
  await Session.create({
    digest: digest(token),
    user: user._id,
    expiresAt: new Date(Date.now() + 12 * 3600000),
  });
  res.status(status).json({ token, user: myProfile(user) });
}

export function identityRoutes(
  api,
  { sandbox, accessCode, send, hasDemo = false, agentDecide, razorpay, stripe, testPayments = false },
) {
  const limit = rateLimit({
    windowMs: 60000,
    limit: 60,
    standardHeaders: true,
    legacyHeaders: false,
    message: { message: 'Too many requests. Try again in a minute.' },
  });
  api.get('/config', (req, res) =>
    res.json({
      sandbox,
      hasDemo,
      agentPlanner: !!(sandbox && agentDecide),
      onlinePayment: !!razorpay,
      stripePayment: !!stripe,
      testPayments: sandbox || testPayments,
      zone: 'Asia/Kolkata',
      requiresAccess: !!accessCode,
      profiles:
        sandbox || hasDemo
          ? examples.map(({ role, firstName, lastName, specialty }) => ({
              role,
              name: firstName + ' ' + lastName,
              specialty,
            }))
          : [],
    }),
  );
  api.use(['/auth/demo', '/auth/register'], limit, (req, res, next) => {
    check(
      !accessCode || req.get('X-Clinic-Access') === accessCode,
      403,
      'Enter the private clinic access code',
    );
    next();
  });
  api.post(
    '/auth/demo',
    route(async (req, res) => {
      check(sandbox, 404, 'Sandbox is disabled');
      const { role, index } = z
        .object({
          role: z.enum(['patient', 'doctor', 'admin', 'lab', 'pharmacy']),
          index: z.number().int().min(0).default(0),
        })
        .parse(req.body);
      const example = examples.filter((e) => e.role === role)[index];
      check(example, 404, 'Example unavailable');
      await issue(res, await User.findOne({ email: example.email, role, clinicDemo: true }));
    }),
  );
  api.post(
    '/auth/register',
    route(async (req, res) => {
      const fields = registration.parse(req.body);
      check(!(await User.exists({ email: fields.email })), 400, 'Email already registered');
      await issue(res, await User.create({ ...fields, role: 'patient' }), 201);
    }),
  );
  api.post(
    '/auth/login',
    limit,
    route(async (req, res) => {
      const fields = credentials.parse(req.body);
      const user = await User.findOne({ email: fields.email }).select('+password');
      check(user && (await user.comparePassword(fields.password)), 401, 'Incorrect email or password');
      await issue(res, user);
    }),
  );
  api.post(
    ['/password-reset/request', '/auth/forgot-password'],
    limit,
    route(async (req, res) => {
      const address = email.parse(req.body.email);
      const user = await User.findOne({ email: address, enabled: true, clinicDemo: false });
      if (user && send) {
        const code = randomBytes(16).toString('hex');
        await Reset.findOneAndUpdate(
          { user: user._id },
          { digest: digest(code), expiresAt: new Date(Date.now() + 15 * 60000) },
          { upsert: true },
        );
        try {
          await send(
            address,
            'HealthSync · Sandbox sign-in recovery',
            'One-time code (valid for 15 minutes): ' + code,
          );
        } catch {
          await Reset.deleteOne({ user: user._id, digest: digest(code) });
        }
      }
      res.json({
        message: 'Eligible accounts use the private test mailbox. No external email is sent.',
      });
    }),
  );
  api.post(
    ['/password-reset/reset', '/auth/reset-password'],
    limit,
    route(async (req, res) => {
      const fields = z
        .object({ token: z.string().regex(/^[a-f0-9]{32}$/), newPassword: password })
        .parse(req.body);
      const record = await Reset.findOneAndDelete({
        digest: digest(fields.token),
        expiresAt: { $gt: new Date() },
      });
      check(record, 400, 'Invalid or expired code');
      const user = await User.findOne({ _id: record.user, enabled: true, clinicDemo: false });
      check(user, 400, 'Invalid or expired code');
      user.password = fields.newPassword;
      await user.save();
      await revokeSessions(user.id);
      res.json({ message: 'Password updated. Sign in again.' });
    }),
  );
  api.get(
    '/directory',
    route(async (req, res) => {
      // Only fictional clinicians are visible before sign-in.
      if (!sandbox && !hasDemo) return res.json([]);
      const directory = sandbox
        ? { clinicDemo: true }
        : {
            email: {
              $in: examples
                .filter((p) => p.role === 'doctor')
                .map((p) => p.firstName.toLowerCase() + '@practice.example.test'),
            },
          };
      const demo = await User.find({ role: 'doctor', ...directory, isVerified: true, enabled: true })
        .select('firstName lastName role specialty experience language consultationFee')
        .sort({ firstName: 1 });
      res.json(
        demo.map((d) => ({
          ...displayUser(d),
          specialty: d.specialty,
          experience: d.experience,
          language: d.language,
          fee: d.consultationFee * 100,
        })),
      );
    }),
  );
  api.get('/doctors/:id', (req, res, next) => {
    validId(req.params.id);
    next();
  });
  api.use((req, res, next) => {
    identify(tokenFrom(req))
      .then((user) => {
        if (!user) return res.status(401).json({ message: 'Sign in to continue' });
        req.user = user;
        next();
      })
      .catch(next);
  });
  api.get('/auth/me', (req, res) => res.json(myProfile(req.user)));
  api.put(
    '/auth/password',
    limit,
    route(async (req, res) => {
      check(!req.user.clinicDemo, 403, 'Shared sandbox accounts do not use passwords.');
      const fields = z.object({ currentPassword: password, newPassword: password.min(10) }).parse(req.body);
      check(fields.currentPassword !== fields.newPassword, 400, 'Choose a different password.');
      const user = await User.findById(req.user.id).select('+password');
      check(
        user && (await user.comparePassword(fields.currentPassword)),
        400,
        'The current password is incorrect.',
      );
      user.password = fields.newPassword;
      await user.save();
      await Promise.all([
        Session.deleteMany({ user: user._id, digest: { $ne: digest(tokenFrom(req)) } }),
        Reset.deleteMany({ user: user._id }),
      ]);
      res.json({ message: 'Password updated. Other sessions have been signed out.' });
    }),
  );
  api.post(
    '/auth/logout',
    route(async (req, res) => {
      await Session.deleteOne({ digest: digest(tokenFrom(req)) });
      res.sendStatus(204);
    }),
  );
  api.put(
    '/auth/profile',
    route(async (req, res) => {
      check(req.user.role === 'patient', 403, 'Only patients may update this profile');
      Object.assign(req.user, profile.parse(req.body));
      const changed = ['reminderOptIn', 'reminderChannel', 'quietStart', 'quietEnd'].some((key) =>
        req.user.isModified(key),
      );
      await req.user.save();
      if (changed) {
        const now = new Date();
        await Visit.updateMany(
          {
            'patient.id': req.user.id,
            doses: { $elemMatch: { status: 'scheduled', remindAt: { $lte: now } } },
          },
          { $set: { nextReminder: now } },
        );
        await Visit.updateMany(
          { 'patient.id': req.user.id, 'outbox.deferred': true },
          { $set: { 'outbox.$[job].due': now } },
          { arrayFilters: [{ 'job.status': 'queued', 'job.deferred': true }] },
        );
      }
      res.json(myProfile(req.user));
    }),
  );
}
export async function revokeSessions(user) {
  await Session.deleteMany({ user });
}

// Store only bounded navigation context on this login. Session revocation removes it.
export const loginScope = (req) => digest(tokenFrom(req));
export async function conversation(req, value) {
  if (req.thread) {
    if (value !== undefined) {
      req.thread.context = value ? { ...value, at: new Date() } : null;
      return;
    }
    const c = req.thread.context;
    if (c && Date.now() - new Date(c.at).getTime() < 1800000) return c;
    return;
  }
  const match = { digest: digest(tokenFrom(req)), user: req.user._id, expiresAt: { $gt: new Date() } };
  if (value !== undefined) {
    await Session.updateOne(
      match,
      value === null
        ? { $unset: { assistant: 1 } }
        : { $set: { assistant: { ...value, role: req.user.role, at: new Date() } } },
    );
    return;
  }
  const saved = (await Session.findOne(match).select('assistant').lean())?.assistant;
  if (saved?.role === req.user.role && Date.now() - saved.at.getTime() < 1800000) return saved;
}
