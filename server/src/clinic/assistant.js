import { beginThread, saveTurn, threadRoutes } from './threads.js';
import { conversation } from './identity.js';
import { contextFor, contextRoutes, resolveTurn, localize } from './conversation.js';
import { attendance, compareSigned } from './investigation.js';
import express from 'express';
import { careTasks } from './continuity.js';
import { z } from 'zod';
import { allow, check, route, clinicDate, nextDate } from './common.js';
import { Visit, scope, loadVisit, audit, view, linkRechecks } from './visits.js';
import { followUpFor } from './follow-ups.js';
import { medicationAnswer } from './medication-answer.js';
import { openingAnswer } from './opening-answer.js';
import { practiceReport } from './reports.js';

const tools = {
  upcoming: ['Upcoming appointments', (v) => ['reserved', 'confirmed', 'in-progress'].includes(v.status)],
  billing: ['Payment activity', (v) => v.paymentStatus !== 'pending'],
  records: ['Signed visit records', (v) => v.records.length > 0],
  instructions: ['Latest signed instructions', (v) => !!v.records.at(-1)?.instructions],
  followup: ['Follow-ups still due', (v) => followUpFor(v)?.status === 'due'],
  drafts: ['Notes awaiting signature', (v) => !!v.draft],
  replies: [
    'Conversations awaiting your reply',
    (v) => ['confirmed', 'in-progress', 'completed'].includes(v.status) && v.messages.length > 0,
  ],
  cancellations: ['Cancelled appointments', (v) => v.status === 'cancelled'],
  activity: ['Appointment activity', () => true],
};
const allowed = {
  patient: [
    'upcoming',
    'billing',
    'medicines',
    'records',
    'followup',
    'instructions',
    'booking',
    'openings',
    'labs',
    'pickup',
    'intake',
    'join',
    'preferences',
    'replies',
  ],
  doctor: [
    'labs',
    'pickup',
    'upcoming',
    'billing',
    'records',
    'followup',
    'drafts',
    'activity',
    'reports',
    'replies',
  ],
  admin: ['labs', 'pickup', 'billing', 'cancellations', 'activity', 'upcoming', 'followup', 'reports'],
};
const guides = {
  intake: {
    destination: 'start',
    text: 'Start with a note in your own words. You can ask for a local completeness check before choosing a doctor and time.',
  },
  booking: {
    destination: 'book',
    text: 'Choose a doctor, select a date and time, then add your reason for visiting. Reserve the slot and complete test checkout within 15 minutes. Check your confirmation before joining.',
  },
  join: {
    destination: 'appointments',
    text: 'Open a confirmed appointment and check in. Open the video room, preview your camera and microphone, then choose Enter room. Leave the visit open while you wait for the other participant.',
  },
  preferences: {
    destination: 'profile',
    text: 'Open My profile, choose how you want to receive reminders, then save your profile. Your signed schedule stays available under Medicines.',
  },
};

function requestedDay(question) {
  const relative = question.toLowerCase().match(/\b(today|tomorrow|yesterday)\b/)?.[0];
  return relative && nextDate(clinicDate(), { yesterday: -1, today: 0, tomorrow: 1 }[relative]);
}

const rupees = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' });

// A transaction and its refund can land on different days from the appointment.
function receiptSummary(rows, day, refundsOnly) {
  let paid = 0,
    refunded = 0;
  const onDay = (at) => at && (!day || clinicDate(at.getTime()) === day);
  const matches = rows.filter((v) => {
    const receipt = v.receipt;
    if (!receipt) return false;
    const payment = !refundsOnly && onDay(receipt.paidAt);
    const refund = onDay(receipt.refundedAt);
    if (payment) paid += receipt.amount;
    if (refund) refunded += receipt.amount;
    return payment || refund;
  });
  const summary = refundsOnly
    ? 'Refunded ' + rupees.format(refunded / 100) + '.'
    : 'Paid ' +
      rupees.format(paid / 100) +
      '. Refunded ' +
      rupees.format(refunded / 100) +
      '. Net ' +
      rupees.format((paid - refunded) / 100) +
      '.';
  return { matches, summary };
}

function answer(rows, role, topic, question) {
  if (!allowed[role].includes(topic))
    return {
      text: 'I can look up clinic records for your role. Please ask your care team about clinical decisions.',
      sources: [],
      topic: 'unknown',
    };
  const day = requestedDay(question);
  if (topic === 'medicines') return medicationAnswer(rows, question, day);
  let [title, filter] = tools[topic];
  let totals = '';
  let matches;
  // Apply explicit qualifiers inside the permitted lookup. A matched topic alone
  // is too broad for questions about one prescription or unresolved payments.
  const unresolved =
    topic === 'billing' && /\b(unresolved|pending|issues?|unconfirmed|outstanding|owe)\b/i.test(question);
  if (unresolved) {
    title = 'Unresolved payments';
    filter = (v) =>
      (v.status === 'reserved' && ['failed', 'review', 'pending'].includes(v.paymentStatus)) ||
      (v.paymentMethod === 'desk' &&
        v.paymentStatus === 'pending' &&
        !['cancelled', 'missed'].includes(v.status)) ||
      v.refundRequested;
  } else if (
    topic === 'billing' &&
    /\b(receipts?|pay|paid|refunds?|refunded|how much|fees?)\b/i.test(question)
  ) {
    const refundsOnly = /\b(refunds?|refunded)\b/i.test(question) && !/\b(pay|paid)\b/i.test(question);
    title = (refundsOnly ? 'Test refunds' : 'Test receipts') + (day ? ' on ' + day + ' IST' : '');
    const result = receiptSummary(rows, day, refundsOnly);
    matches = result.matches;
    totals = result.summary;
  }
  const prescriptions = topic === 'records' && /\b(?:prescriptions?|prescribed?)\b/i.test(question);
  const lastVisit = prescriptions && /\b(?:last|latest) (?:visit|consultation|appointment)\b/i.test(question);
  if (prescriptions && !lastVisit) {
    title = 'Signed prescriptions';
    filter = (v) => v.records.at(-1)?.medicines?.length > 0;
  }
  let found = matches ?? rows.filter(filter);
  if (topic === 'replies') {
    found = found.filter(
      (v) =>
        v.messages.at(-1).sender !== role && (!day || clinicDate(v.messages.at(-1).at.getTime()) === day),
    );
    found.sort((a, b) => b.messages.at(-1).at - a.messages.at(-1).at);
    if (day) title += ' from ' + day + ' IST';
  }
  if (topic === 'followup') {
    if (/\bhelp\b/i.test(question)) {
      title = 'Requests for booking help';
      found = found.filter((v) => followUpFor(v).outreach.state === 'requested');
    } else if (/\bmissed\b/i.test(question)) {
      title = 'Missed visits awaiting rebooking';
      found = found.filter((v) => v.status === 'missed' || followUpFor(v).lastIssue === 'missed');
    }
    if (day) {
      title += ' for ' + day + ' IST';
      found = found.filter((v) => followUpFor(v).date === day);
    }
    found.sort((a, b) => followUpFor(a).date.localeCompare(followUpFor(b).date));
  }
  if (topic === 'upcoming') {
    if (day) title = 'Appointments';
    if (!day || /\bnext\b/i.test(question)) {
      const now = Date.now();
      found = found.filter((v) => v.start > now && v.status !== 'in-progress');
    }
  }
  if (day && ['upcoming', 'activity', 'cancellations'].includes(topic)) {
    found = found.filter((v) => v.date === day);
    title += ' for ' + day + ' IST';
  }
  if (topic === 'records' || topic === 'instructions') {
    found.sort((a, b) => b.records.at(-1).signedAt - a.records.at(-1).signedAt);
    if (topic === 'instructions' || /\b(last|latest)\b/i.test(question)) found = found.slice(0, 1);
  }
  if (topic === 'upcoming' && /\bnext\b/i.test(question)) found = found.slice(0, 1);
  if (['billing', 'activity', 'cancellations'].includes(topic)) found.reverse();
  const counts = {};
  for (const v of found) {
    const key = topic === 'billing' ? v.paymentStatus : v.status;
    counts[key] = (counts[key] || 0) + 1;
  }
  const breakdown = Object.entries(counts)
    .map(([key, n]) => n + ' ' + key)
    .join(', ');
  let text = title + ' · ' + found.length + ' matching visit' + (found.length === 1 ? '' : 's') + '.';
  if (totals) text += ' ' + totals;
  else if (found.length && ['billing', 'activity'].includes(topic)) text += ' ' + breakdown + '.';
  if (unresolved && role === 'patient') {
    const due = found.filter(
      (v) =>
        v.status === 'reserved' &&
        ['pending', 'failed'].includes(v.paymentStatus) &&
        v.paymentMethod !== 'desk',
    );
    if (due.length)
      text +=
        ' Reserved visits awaiting checkout: ' +
        rupees.format(due.reduce((total, v) => total + v.amount, 0) / 100) +
        '. Open a visit to check its hold before paying.';
    if (found.some((v) => v.paymentStatus === 'review'))
      text += ' For payments in review, use Check payment on the original visit. Do not pay again.';
    if (found.some((v) => v.paymentMethod === 'desk' && v.paymentStatus === 'pending'))
      text += ' Reception will record your desk payment.';
    if (found.some((v) => v.refundRequested)) text += ' A requested refund still needs confirmation.';
  }
  if (found.length && topic === 'cancellations')
    text +=
      ' The event history identifies who cancelled each visit. Reasons cannot be inferred from those events.';
  if (found.length && topic === 'followup' && /\bnext\b/i.test(question))
    text += ' Earliest outstanding date: ' + followUpFor(found[0]).date + ' IST.';
  if (found.length && topic === 'upcoming')
    text += ' Earliest listed time: ' + found[0].date + ' at ' + found[0].time + ' IST.';
  const sources = found.slice(0, 8).map((v) => ({
    id: v.id,
    label: [
      role === 'patient' ? 'Dr. ' + v.doctor.name : v.patient.name,
      v.date,
      v.time,
      topic === 'billing' ? v.paymentStatus : topic === 'followup' ? 'Due ' + followUpFor(v).date : v.status,
    ].join(' · '),
  }));
  if (role === 'patient' && prescriptions && found.length === 1) {
    const note = found[0].records.at(-1);
    if (!note.medicines.length)
      return { topic, sources, text: 'No medicine was listed at the latest signed visit.' };
    return {
      topic,
      sources,
      text:
        (lastVisit ? 'Latest signed visit.' : text) +
        ' Names as signed by Dr. ' +
        found[0].doctor.name +
        ' · Revision ' +
        note.revision +
        '. Open the record for the original directions.',
      quote: note.medicines.map((m) => m.name).join('\n'),
    };
  }
  if (topic === 'instructions') {
    const record = found[0]?.records.at(-1);
    return {
      topic,
      sources,
      text: record
        ? 'Signed instructions from Dr. ' + found[0].doctor.name + ' · Revision ' + record.revision
        : 'There are no signed instructions yet. Open the visit to contact your doctor.',
      quote: record?.instructions,
    };
  }
  return { text, topic, sources, count: found.length };
}

// This lookup is scoped before choosing an answer. Never fall back to another
// visit, an earlier prescription, the private draft or the general assistant.
function visitAnswer(visit, note, topic, message) {
  if (topic === 'instructions')
    return { section: 'instructions', text: 'Instructions as signed', quote: note.instructions };
  if (topic === 'records') {
    if (/\b(?:prescriptions?|prescribed?|medicines?)\b/i.test(message)) {
      const names = note.medicines.map((m) => m.name);
      return names.length
        ? {
            section: 'prescription',
            text: 'Names on this signed prescription. Open the record for the directions.',
            quote: names.join('\n'),
          }
        : { section: 'summary', text: 'No medicines are listed on this signed record.' };
    }
    return { section: 'summary', text: 'Visit summary as signed', quote: note.summary };
  }
  if (topic === 'followup') {
    const task = followUpFor(visit);
    let text = 'No follow-up is listed on this signed record.';
    if (task?.bookedDate)
      text = 'Follow-up ' + task.status + ' · ' + task.bookedDate + ' at ' + task.bookedTime + ' IST.';
    else if (task) {
      text = 'Requested for ' + task.date + '. No time is booked.';
      if (task.outreach.state === 'requested') text += ' Reception has your request for help.';
      if (['declined', 'closed'].includes(task.status)) text += ' Booking help is ' + task.status + '.';
    }
    return { section: task ? 'followup' : 'summary', text };
  }
  if (topic === 'medicines') {
    const { text, sources } = medicationAnswer([visit], message, requestedDay(message));
    return { section: 'log', text, entries: sources };
  }
  return {
    section: 'unsupported',
    text: 'I can show the signed record, medicine log or follow-up for this visit. Please ask your doctor about treatment decisions.',
  };
}

export function assistantRoutes(api, { assistantUrl, notifyConsent }) {
  contextRoutes(api);
  const metrics = { requests: 0, failures: 0, lastMs: null };
  async function send(path, body) {
    const start = performance.now();
    metrics.requests++;
    try {
      if (!assistantUrl) throw new Error('disabled');
      const audio = Buffer.isBuffer(body);
      const response = await fetch(assistantUrl + path, {
        method: 'POST',
        signal: AbortSignal.timeout(12000),
        headers: { 'Content-Type': audio ? 'application/octet-stream' : 'application/json' },
        body: audio ? body : JSON.stringify(body),
      });
      if (!response.ok) throw new Error('unavailable');
      return await response.json();
    } catch {
      metrics.failures++;
      check(false, 503, 'Assistant unavailable. You can continue the visit manually.');
    } finally {
      metrics.lastMs = Math.round(performance.now() - start);
    }
  }
  api.get(
    '/ai/status',
    route(async (req, res) => {
      let available = false;
      if (assistantUrl) {
        try {
          available = (await fetch(assistantUrl + '/health', { signal: AbortSignal.timeout(1600) })).ok;
        } catch {
          /* isolated dependency */
        }
      }
      res.json({ available, ...(req.user.role === 'admin' ? metrics : {}) });
    }),
  );
  api.post(
    '/appointments/:id/ask',
    allow('patient'),
    route(async (req, res) => {
      const { message, revision } = z
        .strictObject({ message: z.string().trim().min(1).max(500), revision: z.number().int().positive() })
        .parse(req.body);
      const visit = await loadVisit(req.user, req.params.id);
      const note = visit.records.at(-1);
      check(
        visit.status === 'completed' && note && note.revision === revision,
        409,
        'Open the latest signed record and ask again.',
      );
      const { topic } = await send('/choose', { question: message, role: req.user.role });
      res.json({ visitId: visit.id, revision, ...visitAnswer(visit, note, topic, message) });
    }),
  );
  threadRoutes(api);
  api.post(
    '/ai/chat',
    route(async (req, res) => {
      const { message, focus, thread } = z
        .object({
          message: z.string().trim().min(1).max(500),
          focus: z.literal('openings').optional(),
          thread: z.string().min(1).optional(),
        })
        .parse(req.body);
      if (!focus) await beginThread(req, thread);
      const result = await respond(req, message, focus);
      res.json(await saveTurn(req, message, result));
    }),
  );
  async function respond(req, message, focus) {
    if (focus) check(req.user.role === 'patient', 403, 'Only patients can ask about their openings');
    if (
      !focus &&
      ['admin', 'doctor'].includes(req.user.role) &&
      /\bmiss(?:ed|ing)\b/i.test(message) &&
      /follow[- ]?ups?/i.test(message) &&
      /this week|last (?:seven|7) days/i.test(message)
    ) {
      const result = await attendance(req.user);
      await conversation(req, { topic: 'attendance' });
      return result;
    }
    if (
      !focus &&
      req.user.role === 'patient' &&
      /^(?:what changed since my (?:last|previous) visit|compare my last two (?:visits|appointments))\??$/i.test(
        message,
      )
    ) {
      await conversation(req, null);
      return await compareSigned(req.user);
    }
    const turn = focus ? null : await resolveTurn(req, message, allowed[req.user.role]);
    if (turn?.reply) return turn.reply;
    const { topic } = turn || (await send('/choose', { question: message, role: req.user.role }));
    if (!focus && !contextFor(topic, message)) await conversation(req, null);
    if (focus && topic !== focus)
      return {
        topic: 'unknown',
        openings: [],
        sources: [],
        text: 'This search checks appointment times only. Try “Who is available tomorrow?” or use the directory.',
      };
    if (!allowed[req.user.role].includes(topic)) return answer([], req.user.role, 'unknown', message);
    if (topic === 'openings') return await openingAnswer(req.user.id, message);
    if (guides[topic]) return { topic, sources: [], ...guides[topic] };
    if (topic === 'labs' || topic === 'pickup') {
      const data = await careTasks(req.user);
      const lab = topic === 'labs',
        patient = req.user.role === 'patient';
      const items = lab ? data.orders : data.medicines;
      const isPending = (r) => (lab ? r.status !== 'reviewed' : r.status !== 'fulfilled');
      const pending = items.filter(isPending);
      const review = lab && req.user.role === 'doctor' && /review|pending/i.test(message);
      const requested = review
        ? items.filter((r) => ['verified', 'rejected'].includes(r.status))
        : /pending|waiting|not been/i.test(message)
          ? pending
          : /released/i.test(message)
            ? items.filter((r) => !isPending(r))
            : items;
      const text =
        (lab ? 'Lab tests' : 'Prescription pickups') +
        ' · ' +
        items.length +
        ' total, ' +
        pending.length +
        ' open. ' +
        (review
          ? requested.length + ' need your review.'
          : patient && lab
            ? 'Report text appears after doctor review.'
            : 'Open a source for details.');
      const sources = requested.slice(0, 8).map((row) => ({
        id: lab ? row.id : row.visitId + '-' + row.index,
        label: (patient ? 'Dr. ' + row.doctor : row.patient) + ' · ' + row.date + ' · ' + row.status,
      }));
      return { topic, text, sources, destination: lab ? 'labwork' : 'handoffs' };
    }
    if (topic === 'reports') {
      const day = requestedDay(message);
      const report = await practiceReport(req.user, {
        from: day || nextDate(clinicDate(), -6),
        to: day || clinicDate(),
      });
      const t = report.totals;
      const wait = t.waitSamples
        ? 'Average wait was ' +
          t.meanWait +
          ' min from ' +
          t.waitSamples +
          ' paired check-in and start times.'
        : 'No visits with both a check-in and a start time.';
      const attendance =
        t.noShowPercent === null
          ? 'No completed or missed visits yet.'
          : t.missed +
            ' of ' +
            (t.completed + t.missed) +
            ' completed or missed visits were missed (' +
            t.noShowPercent +
            '%).';
      return {
        topic,
        sources: [],
        destination: 'reports',
        date: day,
        text: (day || report.from + ' to ' + report.to) + ' IST · ' + wait + ' ' + attendance,
      };
    }
    const fields = {
      upcoming: 'start',
      billing:
        'amount receipt.number receipt.amount receipt.paidAt receipt.refundedAt paymentMethod refundRequested',
      medicines: 'doses.status doses.at doses.id doses.name',
      records: 'records.signedAt records.revision records.medicines.name',
      instructions: 'records.signedAt records.instructions records.revision',
      drafts: 'draft.revision',
      replies: 'messages.sender messages.at',
      followup: 'followUp followUpOf outreach',
    };
    const rows = await Visit.find(scope(req.user))
      .sort({ start: 1 })
      .select('status paymentStatus date time patient doctor ' + (fields[topic] || ''));
    if (topic === 'followup') await linkRechecks(rows);
    const reply = answer(rows, req.user.role, topic, turn?.query || message);
    const context = turn?.context || contextFor(topic, message);
    if (context) await conversation(req, context);
    return turn?.hindi ? localize(reply, context) : reply;
  }
  const prompt = z.strictObject({ question: z.string().trim().min(1).max(300) });
  async function history(user, question, limits = {}) {
    const previous = await Visit.find({
      ...scope(user),
      ...limits,
      status: 'completed',
      'records.0': { $exists: true },
    })
      .sort({ start: -1 })
      .limit(20)
      .select('date records')
      .slice('records', -1)
      .lean();
    const fields = previous.flatMap((row) =>
      ['summary', 'instructions'].map((field) => ({
        id: String(row._id),
        date: row.date,
        revision: row.records[0].revision,
        field,
        text: row.records[0][field],
      })),
    );
    if (!fields.length) return { total: 0, sources: [] };
    const { positions, engine } = await send('/history', { question, excerpts: fields.map((x) => x.text) });
    check(
      Array.isArray(positions) &&
        positions.length <= 3 &&
        new Set(positions).size === positions.length &&
        positions.every((i) => Number.isInteger(i) && i >= 0 && i < fields.length),
      503,
      'History search unavailable. Open signed records directly.',
    );
    return {
      total: previous.length,
      engine: engine === 'MiniLM' ? engine : 'keyword',
      sources: positions.map((i) => fields[i]),
    };
  }
  api.post(
    '/ai/records/search',
    allow('patient'),
    route(async (req, res) => {
      const { question } = prompt.parse(req.body);
      res.json(await history(req.user, question));
    }),
  );
  api.post(
    '/appointments/:id/related-evidence',
    allow('doctor', 'patient'),
    route(async (req, res) => {
      const v = await loadVisit(req.user, req.params.id);
      check(['confirmed', 'in-progress', 'completed'].includes(v.status), 409, 'Visit unavailable');
      const query = v.symptoms?.trim().slice(0, 300);
      const limits = { 'patient.id': v.patient.id, start: { $lt: v.start } };
      if (req.user.role === 'doctor') limits['doctor.id'] = req.user.id;
      const evidence = query ? await history(req.user, query, limits) : { sources: [], total: 0 };
      const comparison = req.user.role === 'doctor' ? await compareSigned(req.user, v.id) : undefined;
      res.json({ query, ...evidence, comparison });
    }),
  );
  api.post(
    '/appointments/:id/history-search',
    allow('doctor'),
    route(async (req, res) => {
      const { question } = prompt.parse(req.body);
      const v = await loadVisit(req.user, req.params.id);
      check(['confirmed', 'in-progress', 'completed'].includes(v.status), 409, 'Visit unavailable');
      res.json(await history(req.user, question, { 'patient.id': v.patient.id, start: { $lt: v.start } }));
    }),
  );
  api.post(
    '/appointments/:id/prepare',
    allow('doctor'),
    route(async (req, res) => {
      const v = await loadVisit(req.user, req.params.id);
      check(v.status === 'in-progress', 409, 'Start the consultation first');
      const result = await send('/draft', {
        intake: v.symptoms || '',
        transcript: v.transcript.map((t) => t.speaker + ': ' + t.text),
      });
      const references = [...(v.symptoms ? ['intake'] : []), ...result.turns.map((i) => 'turn:' + i)];
      res.json({ summary: result.summary, turns: v.transcript.length, references });
    }),
  );
  api.post(
    '/appointments/:id/consent',
    allow('patient'),
    route(async (req, res) => {
      const v = await loadVisit(req.user, req.params.id);
      check(['confirmed', 'in-progress'].includes(v.status), 409, 'Transcription unavailable');
      v.consent = z.boolean().parse(req.body.enabled);
      audit(v, req.user, v.consent ? 'Transcription permitted' : 'Transcription stopped');
      await v.save();
      notifyConsent(v.id, v.consent);
      res.json(view(v, req.user));
    }),
  );
  api.post(
    '/appointments/:id/speech',
    allow('patient', 'doctor'),
    express.raw({ limit: '500kb' }),
    route(async (req, res) => {
      const v = await loadVisit(req.user, req.params.id);
      check(v.consent && v.status === 'in-progress', 403, 'Active consultation and consent required');
      check(
        Buffer.isBuffer(req.body) && req.body.length && !(req.body.length % 2),
        400,
        'Use 16 kHz mono audio',
      );
      const { text } = await send('/speech', req.body);
      const result = await Visit.updateOne(
        {
          _id: v._id,
          ...scope(req.user),
          consent: true,
          status: 'in-progress',
          'transcript.299': { $exists: false },
        },
        text
          ? {
              $push: { transcript: { speaker: req.user.role, text, at: new Date() } },
              $inc: { __v: 1 },
            }
          : { $set: { consent: true } },
      );
      check(result.matchedCount, 409, 'Transcription stopped');
      res.json({ recorded: !!text });
    }),
  );
  api.post(
    '/transcription/start',
    allow('patient', 'doctor'),
    route(async (req, res) => {
      const v = await loadVisit(req.user, req.body.appointmentId);
      check(v.consent && v.status === 'in-progress', 403, 'Consent required');
      res.json({ enabled: true });
    }),
  );
}
