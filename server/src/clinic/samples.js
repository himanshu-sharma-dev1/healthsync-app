import { randomUUID } from 'node:crypto';
import User from '../models/User.js';
import { Charge, sandboxReceipt } from './billing.js';
import { atClinic, clinicDate, displayUser, nextDate } from './common.js';
import { plannedDoses, scheduleNext } from './records.js';
import { nextOpening } from './scheduling.js';
import { Visit } from './visits.js';

const past = [
  {
    key: 'introduction',
    doctor: 'aditi',
    offset: -16,
    time: '10:30',
    reason: 'First appointment to discuss my daily routine.',
    summary: 'Maya described her usual workday and started a short activity journal.',
    instructions: 'Bring the journal and a list of questions to the next visit.',
  },
  {
    key: 'family',
    doctor: 'leela',
    offset: -10,
    time: '11:00',
    reason: 'Questions about arranging a family appointment.',
    summary:
      'Discussed how a parent can prepare for a first paediatric appointment. No child records were added.',
    instructions: 'Contact reception to arrange a separate appointment for a child.',
  },
  {
    key: 'skin',
    doctor: 'ishaan',
    offset: -6,
    time: '14:30',
    reason: 'Review the skin changes I noted while travelling.',
    summary:
      'Maya shared a timeline of the changes she noticed while travelling. No prescription was issued.',
    instructions: 'Keep the dates of any changes together for the next review.',
  },
  {
    key: 'review',
    doctor: 'aditi',
    offset: -2,
    time: '15:00',
    reason: 'Review my activity journal and set up reminders.',
    summary:
      'Reviewed the activity journal with Maya. We set up a practice reminder schedule and agreed on a follow-up.',
    instructions:
      'Bring the updated journal to the follow-up. The example medicine is fictional and is only for trying the reminder screen.',
  },
];

function paidVisit(patient, clinician, key, date, time, symptoms, createdAt) {
  const visit = new Visit({
    sample: true,
    patient,
    doctor: displayUser(clinician),
    specialty: clinician.specialty,
    requestId: 'sample:' + key,
    date,
    time,
    start: atClinic(date, time),
    symptoms,
    createdAt,
    activeSlot: true,
    amount: clinician.consultationFee * 100,
    status: 'confirmed',
    paymentStatus: 'paid',
  });
  const charge = new Charge({
    visit: visit.id,
    attempt: randomUUID(),
    amount: visit.amount,
    currency: visit.currency,
    result: 'settled',
    paidAt: new Date(+createdAt + 60000),
  });
  visit.attempts.push({ id: charge.attempt, key: randomUUID(), scenario: 'approved' });
  visit.receipt = sandboxReceipt(visit, charge);
  // Backdated events must not queue old booking emails.
  visit.events.push(
    { at: createdAt, by: patient, action: 'Fictional visit created' },
    { at: charge.paidAt, by: patient, action: 'Payment verified' },
  );
  return { visit, charge };
}

function complete(visit, item, today) {
  const { doctor, patient, start } = visit;
  const signedAt = new Date(+start + 20 * 60000);
  const record = {
    signedBy: doctor.name,
    signedAt,
    revision: 1,
    source: 'manual',
    summary: item.summary,
    instructions: item.instructions,
    medicines: [],
    followUp: '',
  };
  if (item.key === 'review') {
    record.followUp = nextDate(today, 6);
    visit.followUp = { date: record.followUp, status: 'due', requestedAt: signedAt };
    record.medicines.push({
      name: 'Example A',
      instructions: 'Practice reminder only. This is not a real medicine.',
      start: nextDate(today, -1),
      times: ['09:00', '21:30'],
      days: 7,
    });
    visit.doses = plannedDoses(record, [], +signedAt);
    // Yesterday has two reports. Leave today available for a visitor to try.
    for (const [i, status] of ['taken', 'skipped'].entries()) {
      const dose = visit.doses[i];
      dose.status = status;
      dose.reportedAt = new Date(+dose.at + 60000);
      dose.remindAt = undefined;
    }
    scheduleNext(visit);
    visit.messages.push({
      at: signedAt,
      sender: 'doctor',
      name: doctor.name,
      body: 'Your visit summary is ready. The follow-up date is in My records.',
    });
  }
  visit.revision = 1;
  visit.records.push(record);
  visit.status = 'completed';
  visit.checkedInAt = new Date(+start - 5 * 60000);
  visit.events.push(
    { at: visit.checkedInAt, by: patient, action: 'Patient checked in' },
    { at: start, by: doctor, action: 'Consultation started' },
    { at: signedAt, by: doctor, action: 'Visit summary signed' },
  );
}

export async function addSampleVisits() {
  // Never mix generated charges or bookings into a practice that is already in use.
  if (await Visit.exists({})) return;
  const personas = await User.find({ clinicDemo: true, enabled: true, isVerified: true });
  const find = (name, role) =>
    personas.find((u) => u.role === role && u.email === name + '@clinic.example.test');
  const maya = find('maya', 'patient');
  if (!maya) return;
  const patient = displayUser(maya);
  const today = clinicDate();
  const samples = [];
  for (const item of past) {
    const clinician = find(item.doctor, 'doctor');
    if (!clinician) continue;
    const date = nextDate(today, item.offset);
    const sample = paidVisit(
      patient,
      clinician,
      item.key,
      date,
      item.time,
      item.reason,
      atClinic(nextDate(date, -1), '10:00'),
    );
    complete(sample.visit, item, today);
    samples.push(sample);
  }
  const doctor = find('aditi', 'doctor');
  if (doctor) {
    const opening = await nextOpening(doctor, today, {
      activeSlot: true,
      $or: [{ 'patient.id': patient.id }, { 'doctor.id': doctor.id }],
    });
    if (opening)
      samples.push(
        paidVisit(
          patient,
          doctor,
          'upcoming',
          opening.date,
          opening.time,
          'I would like to discuss my travel schedule before the next review.',
          new Date(Date.now() - 5 * 60000),
        ),
      );
  }
  await Charge.insertMany(samples.map((s) => s.charge));
  await Visit.insertMany(samples.map((s) => s.visit));
}
