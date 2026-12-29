import { randomUUID } from 'node:crypto';
import User from '../models/User.js';
import { Charge, sandboxReceipt } from './billing.js';
import { atClinic, clinicDate, displayUser, nextDate } from './common.js';
import { plannedDoses, scheduleNext } from './records.js';
import { nextOpening } from './scheduling.js';
import { Visit } from './visits.js';
import { examples } from './identity.js';
import { newOrder } from './continuity.js';
import { medicineKey } from './dispensing.js';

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
  if (item.key === 'review' || item.practice) {
    record.followUp = nextDate(today, 6);
    visit.followUp = { date: record.followUp, status: 'due', requestedAt: signedAt };
    record.medicines.push({
      name: item.medicine || 'Example A',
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

async function originalVisits(personas, today) {
  const find = (name, role) =>
    personas.find((u) => u.role === role && u.email === name + '@clinic.example.test');
  const maya = find('maya', 'patient');
  if (!maya) return [];
  const patient = displayUser(maya);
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
  return samples;
}

function sampleOrder(v, status) {
  const start = +v.records[0].signedAt;
  const order = newOrder('Practice panel', v.doctor.name, new Date(start));
  for (const step of ['accepted', 'collected', 'processing', 'verified', 'reviewed']) {
    if (order.status === status) break;
    const at = new Date(start + order.history.length * 60 * 60000);
    const by = step === 'reviewed' ? v.doctor.name : 'Kavya Singh';
    order.history.push({ status: step, at, by });
    order.status = step;
    order.updatedAt = at;
    if (step === 'verified')
      order.reports.push({
        version: 1,
        text: 'Sample report A. Fictional reference data for the review screen.',
        at,
        by,
      });
    if (step === 'reviewed')
      order.reports[0].review = { at, by, comment: 'Reviewed together during the practice handoff.' };
  }
  v.orders.push(order);
}

const scenarios = [
  ['daily routine', 'Bring your activity journal to the next visit.'],
  ['travel plans', 'Add your travel dates to your next message.'],
  ['sleep diary', 'Bring the diary and your list of questions.'],
  ['work schedule', 'Choose a follow-up time that fits your shift.'],
  ['exercise log', 'Share the dates you recorded before the next call.'],
  ['previous visit paperwork', 'Check the documents attached to this visit.'],
];

function historySample(patient, doctor, i, today) {
  const [subject, instructions] = scenarios[i % scenarios.length];
  const date = nextDate(today, -2 - (i % 6));
  const sample = paidVisit(
    patient,
    doctor,
    'round-history',
    date,
    i < 12 ? '11:30' : '14:00',
    'I have questions about my ' + subject + '.',
    atClinic(nextDate(date, -1), '10:00'),
  );
  const v = sample.visit;
  complete(
    v,
    {
      summary:
        'Reviewed the ' +
        subject +
        ' with ' +
        patient.name.split(' ')[0] +
        '. We agreed to revisit the notes at the next appointment.',
      instructions,
      practice: true,
      medicine: 'Example ' + String.fromCharCode(65 + (i % 4)),
    },
    today,
  );
  const ask = 'Can I bring the notes about my ' + subject + ' to the follow-up?';
  const at = new Date(+v.records[0].signedAt + 600000);
  v.messages.push({ sender: 'patient', name: patient.name, body: ask, at });
  if (i % 2 === 1)
    v.messages.push({
      sender: 'doctor',
      name: doctor.firstName + ' ' + doctor.lastName,
      body: 'Yes, please bring them along. You can also share a document before the visit.',
      at: new Date(+at + 120000),
    });
  sampleOrder(v, ['verified', 'ordered', 'accepted', 'collected', 'processing', 'reviewed'][i % 6]);
  const med = v.records[0].medicines[0];
  if (i % 4 !== 0)
    v.fills.push({
      key: medicineKey(med),
      line: 0,
      revision: 1,
      requestId: randomUUID(),
      at,
      by: 'Neel Roy',
      ...(i % 4 === 3
        ? { action: 'hold', reason: 'Awaiting sample stock' }
        : { action: 'dispense', units: i % 4 === 1 ? 4 : 14 }),
    });
  return sample;
}

function nextSample(patient, doctor, i, today) {
  const date = nextDate(today, 1 + (i % 5));
  const sample = paidVisit(
    patient,
    doctor,
    'round-booking',
    date,
    i < 12 ? '10:00' : '16:30',
    'Follow-up on my previous visit.',
    new Date(Date.now() - (i + 12) * 60000),
  );
  const v = sample.visit;
  if (i === 1 || i === 5) {
    v.paymentStatus = 'review';
    v.status = 'reserved';
    v.attempts[0].scenario = 'delayed';
    v.receipt = undefined;
    v.expiresAt = new Date(Date.now() + 900000);
    v.events[1].action = 'Payment submitted';
  } else if (i === 2) {
    v.activeSlot = false;
    v.paymentStatus = 'refunded';
    v.status = 'cancelled';
    v.receipt.refundedAt = new Date();
    v.events.push(
      { at: new Date(), action: 'Sandbox refund issued', by: patient },
      { at: new Date(), action: 'Appointment cancelled', by: patient },
    );
  }
  return sample;
}

export async function addSampleVisits() {
  // Only upgrade the original fictional practice. A single ordinary visit disables backfill.
  if (await Visit.exists({ $or: [{ sample: { $ne: true } }, { requestId: 'sample:round-history' }] }))
    return;
  const personas = await User.find({ clinicDemo: true, enabled: true, isVerified: true });
  const group = (role) =>
    examples
      .filter((p) => p.role === role)
      .map((p) => personas.find((u) => u.email === p.email && u.role === role));
  const patients = group('patient'),
    doctors = group('doctor');
  const today = clinicDate();
  const samples = (await Visit.exists({})) ? [] : await originalVisits(personas, today);
  for (const [i, p] of patients.slice(1).entries()) {
    const doctor = doctors[i % doctors.length];
    if (!doctor || !p) continue;
    const patient = displayUser(p);
    samples.push(historySample(patient, doctor, i, today), nextSample(patient, doctor, i, today));
    if (i < 10 && doctors[0]) {
      const time = String(10 + Math.floor(i / 2)).padStart(2, '0') + (i % 2 ? ':30' : ':00');
      const slot = paidVisit(
        patient,
        i < 6 ? doctors[0] : doctor,
        'round-arrival',
        today,
        time,
        'I have a question about the next appointment.',
        atClinic(nextDate(today, -1), '12:00'),
      );
      const v = slot.visit;
      if (i === 0 || i === 2 || i === 7) {
        v.checkedInAt = new Date(Date.now() - (20 - i) * 60000);
        v.events.push({ action: 'Patient checked in', at: v.checkedInAt, by: patient });
      }
      if (i === 0) {
        v.status = 'in-progress';
        v.draft = {
          summary: 'Discussed the activity journal. Awaiting review.',
          instructions: '',
          revision: 1,
          source: 'manual',
        };
        v.revision = 1;
        v.events.push({ action: 'Consultation started', at: new Date(Date.now() - 480000), by: v.doctor });
      }
      samples.push(slot);
    }
    if (i === 3 || i === 8) {
      const missed = paidVisit(
        patient,
        doctor,
        'round-missed',
        nextDate(today, -1),
        '10:00',
        'Recheck',
        atClinic(nextDate(today, -3), '09:00'),
      );
      missed.visit.status = 'missed';
      missed.visit.activeSlot = false;
      missed.visit.events.push({
        at: new Date(+missed.visit.start + 3600000),
        action: 'Missed appointment recorded',
        by: missed.visit.doctor,
      });
      samples.push(missed);
    }
  }
  if (!samples.length) return;
  // Preserve the signatures and receipts from the first version of the demo.
  await Charge.insertMany(samples.map((s) => s.charge));
  await Visit.insertMany(samples.map((s) => s.visit));
  const review = await Visit.findOne({
    sample: true,
    requestId: 'sample:review',
    revision: 1,
    'orders.0': { $exists: false },
  });
  if (review) {
    sampleOrder(review, 'reviewed');
    await review.save();
  }
}
