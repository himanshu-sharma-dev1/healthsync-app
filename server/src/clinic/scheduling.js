import { z } from 'zod';
import User from '../models/User.js';
import {
  allow,
  route,
  check,
  clinicDate,
  atClinic,
  displayUser,
  dateOnly,
  slotTime,
  validId,
  nextDate,
} from './common.js';
import { Visit, view, scope, loadVisit, audit, linkRechecks } from './visits.js';
import { followUpFor, outreachUpdate } from './follow-ups.js';

const slot = z.object({ date: dateOnly, time: slotTime });
const booking = slot.extend({
  followUpOf: z.string().optional(),
  doctorId: z.string(),
  symptoms: z.string().trim().min(1).max(1200),
  requestId: z.uuid(),
});
const receptionBooking = booking.omit({ symptoms: true }).extend({ patientId: z.string() }).strict();

async function receptionPatient(id) {
  const patient = await User.findOne({ _id: validId(id), role: 'patient', enabled: true });
  check(patient, 404, 'This patient is unavailable. Choose an active patient.');
  return patient;
}

export function publicDoctor(doctor) {
  return {
    ...displayUser(doctor),
    specialty: doctor.specialty,
    experience: doctor.experience,
    language: doctor.language,
    fee: doctor.consultationFee * 100,
    hours: doctor.hours,
  };
}
async function getDoctor(id) {
  const doc = await User.findOne({ _id: validId(id), enabled: true, role: 'doctor', isVerified: true });
  check(doc, 404, 'Doctor unavailable');
  return doc;
}
function bookingDate(date) {
  const today = clinicDate();
  check(date >= today && date <= nextDate(today, 90), 400, 'Choose a date within 90 days');
}
function schedule(doctor, date) {
  const { opens, closes, days, leave } = doctor.hours;
  bookingDate(date);
  if (!days.includes(new Date(date).getUTCDay()) || leave.includes(date)) return [];
  const slots = [];
  for (let i = 0; i < 48; i++) {
    const time = String(Math.floor(i / 2)).padStart(2, '0') + (i % 2 ? ':30' : ':00');
    if (time >= opens && time < closes && atClinic(date, time) > new Date()) slots.push(time);
  }
  return slots;
}

export async function nextOpening(doctor, date, overlap) {
  const end = nextDate(clinicDate(), 90);
  if (date >= end) return null;
  const taken = await Visit.find({ ...overlap, date: { $gt: date, $lte: end } })
    .select('date time')
    .lean();
  const busy = new Set(taken.map((v) => v.date + ' ' + v.time));
  for (let day = nextDate(date, 1); day <= end; day = nextDate(day, 1)) {
    const time = schedule(doctor, day).find((t) => !busy.has(day + ' ' + t));
    if (time) return { date: day, time };
  }
  return null;
}
const lapsedHold = (now) => ({
  status: 'reserved',
  expiresAt: { $lte: now },
  paymentStatus: { $in: ['pending', 'failed'] },
});

// A directory search and a single-doctor check use the same two calendars.
// Ignore lapsed holds even between cleanup ticks without writing from the assistant.
async function appointmentsForDay(doctors, date, patientId) {
  const taken = await Visit.find({
    date,
    activeSlot: true,
    $nor: [lapsedHold(new Date())],
    $or: [{ 'doctor.id': { $in: doctors.map((d) => d.id) } }, { 'patient.id': patientId }],
  })
    .select('doctor.id patient.id time -_id')
    .lean();
  const patientBusy = new Set();
  const doctorBusy = new Set();
  for (const visit of taken) {
    if (visit.patient.id === patientId) patientBusy.add(visit.time);
    doctorBusy.add(visit.doctor.id + '/' + visit.time);
  }
  return doctors.map((doctor) => ({
    doctor,
    slots: schedule(doctor, date).filter(
      (time) => !patientBusy.has(time) && !doctorBusy.has(doctor.id + '/' + time),
    ),
  }));
}

export async function directoryOpenings(date, patientId) {
  bookingDate(date);
  const doctors = await User.find({ role: 'doctor', enabled: true, isVerified: true })
    .select('firstName lastName specialty language consultationFee hours')
    .sort({ firstName: 1 });
  return appointmentsForDay(doctors, date, patientId);
}

export async function expireReservations() {
  const now = new Date();
  await Visit.updateMany(lapsedHold(now), {
    $set: { status: 'expired', activeSlot: false },
    $inc: { __v: 1 },
    $push: {
      events: { at: now, action: 'Reservation expired', by: { name: 'HealthSync', role: 'system' } },
    },
  });
}
function replay(res, previous, signature, user) {
  check(
    previous.requestSignature === signature,
    409,
    'This booking reference was already used for different details',
  );
  res.json({ appointment: view(previous, user) });
}
export function schedulingRoutes(api, { sandbox }) {
  api.get(
    '/doctors',
    route(async (req, res) => {
      const doctors = await User.find({ role: 'doctor', enabled: true, isVerified: true }).sort({
        firstName: 1,
      });
      res.json(doctors.map(publicDoctor));
    }),
  );
  api.get(
    '/directory/openings',
    allow('patient', 'admin'),
    route(async (req, res) => {
      const date = dateOnly.parse(req.query.date);
      const reception = req.user.role === 'admin';
      check(
        reception || req.query.patientId === undefined,
        403,
        'Only reception may select another patient',
      );
      const patient = reception ? await receptionPatient(req.query.patientId) : req.user;
      const day = await directoryOpenings(date, patient.id);
      res.json(day.map(({ doctor, slots }) => ({ doctorId: doctor.id, slots })));
    }),
  );
  api.get(
    '/doctors/:id',
    route(async (req, res) => res.json(publicDoctor(await getDoctor(req.params.id)))),
  );
  api.get(
    '/doctors/:id/availability',
    route(async (req, res) => {
      const doctor = await getDoctor(req.params.id);
      const date = dateOnly.parse(req.query.date);
      let patientId = req.user.id;
      if (req.query.patientId !== undefined) {
        check(req.user.role === 'admin', 403, 'Only reception may select another patient');
        patientId = (await receptionPatient(req.query.patientId)).id;
      } else if (req.query.visitId !== undefined) {
        const current = await loadVisit(req.user, req.query.visitId);
        check(current.doctor.id === doctor.id, 400, 'Select the original doctor');
        patientId = current.patient.id;
      }
      await expireReservations();
      const [{ slots: available }] = await appointmentsForDay([doctor], date, patientId);
      const overlap = {
        activeSlot: true,
        $or: [{ 'doctor.id': doctor.id }, { 'patient.id': patientId }],
      };
      res.json({
        date,
        slots: available,
        nextAvailable: available.length ? undefined : await nextOpening(doctor, date, overlap),
      });
    }),
  );
  api.post(
    '/appointments',
    allow('patient', 'admin'),
    route(async (req, res) => {
      const reception = req.user.role === 'admin';
      check(reception || req.body.patientId === undefined, 403, 'Patients can only book their own visits');
      const data = (reception ? receptionBooking : booking).parse(req.body);
      const patient = reception ? await receptionPatient(data.patientId) : req.user;
      const key = { 'patient.id': patient.id, requestId: data.requestId };
      const signature = JSON.stringify(data);
      const previous = await Visit.findOne(key);
      if (previous) return replay(res, previous, signature, req.user);
      const doctor = await getDoctor(data.doctorId);
      await expireReservations();
      check(
        schedule(doctor, data.date).includes(data.time),
        409,
        'This time is unavailable. Please select another slot.',
      );
      if (data.followUpOf) {
        const parent = await loadVisit(req.user, data.followUpOf);
        check(
          followUpFor(parent)?.status === 'due' &&
            parent.patient.id === patient.id &&
            parent.doctor.id === doctor.id &&
            !parent.$locals.recheck,
          409,
          'This follow-up is not available',
        );
      }
      const visit = new Visit({
        followUpOf: data.followUpOf,
        patient: displayUser(patient),
        doctor: displayUser(doctor),
        specialty: doctor.specialty,
        amount: doctor.consultationFee * 100,
        date: data.date,
        time: data.time,
        symptoms: data.symptoms,
        requestId: data.requestId,
        requestSignature: signature,
        start: atClinic(data.date, data.time),
        activeSlot: true,
        expiresAt: new Date(Date.now() + 15 * 60000),
      });
      audit(visit, req.user, reception ? 'Slot reserved at reception' : 'Slot reserved');
      try {
        await visit.save();
      } catch (err) {
        if (err.code !== 11000) throw err;
        const existing = await Visit.findOne(key);
        if (existing) return replay(res, existing, signature, req.user);
        check(false, 409, 'That slot is taken. Please choose another time.');
      }
      res.status(201).json({ appointment: view(visit, req.user) });
    }),
  );
  api.get(
    '/appointments',
    route(async (req, res) => {
      const rows = await Visit.find(scope(req.user)).sort({ start: -1 });
      await linkRechecks(rows);
      res.json(rows.map((v) => view(v, req.user)));
    }),
  );
  api.get(
    '/appointments/:id',
    route(async (req, res) => {
      res.json(view(await loadVisit(req.user, req.params.id), req.user));
    }),
  );
  api.post(
    '/appointments/:id/outreach',
    route(async (req, res) => {
      const v = await loadVisit(req.user, req.params.id);
      const { action, detail } = outreachUpdate(v, req.user, req.body);
      audit(v, req.user, action, detail);
      await v.save();
      res.json(view(v, req.user));
    }),
  );
  api.post(
    '/appointments/:id/check-in',
    allow('patient', 'admin'),
    route(async (req, res) => {
      const visit = await loadVisit(req.user, req.params.id);
      check(visit.status === 'confirmed', 409, 'Check in to a confirmed visit');
      check(
        sandbox || Math.abs(visit.start - Date.now()) <= 3600000,
        409,
        'Check-in opens one hour before the visit',
      );
      if (!visit.checkedInAt) {
        visit.checkedInAt = new Date();
        audit(visit, req.user, 'Patient checked in');
        await visit.save();
      }
      res.json(view(visit, req.user));
    }),
  );
  api.post(
    '/appointments/:id/missed',
    allow('admin', 'doctor'),
    route(async (req, res) => {
      const visit = await loadVisit(req.user, req.params.id);
      check(
        visit.status === 'confirmed' && !visit.checkedInAt && visit.start.getTime() + 1800000 <= Date.now(),
        409,
        'Only an elapsed slot with no check-in can be marked missed',
      );
      visit.status = 'missed';
      visit.activeSlot = false;
      visit.consent = false;
      audit(visit, req.user, 'Missed appointment recorded');
      await visit.save();
      res.json(view(visit, req.user));
    }),
  );
  api.patch(
    '/appointments/:id/reschedule',
    route(async (req, res) => {
      const visit = await loadVisit(req.user, req.params.id);
      const { date, time } = slot.parse(req.body);
      check(
        ['reserved', 'confirmed'].includes(visit.status) && visit.paymentStatus !== 'review',
        409,
        'This appointment cannot be moved',
      );
      const doctor = await getDoctor(visit.doctor.id);
      check(schedule(doctor, date).includes(time), 409, 'This time is no longer available');
      const previous = visit.date + ' ' + visit.time;
      check(previous !== date + ' ' + time, 409, 'Select a new time');
      Object.assign(visit, {
        date,
        time,
        start: atClinic(date, time),
        checkedInAt: undefined,
        consent: false,
      });
      audit(visit, req.user, 'Rescheduled', previous + ' → ' + date + ' ' + time);
      await visit.save();
      res.json(view(visit, req.user));
    }),
  );
}
