import { z } from 'zod';
import User from '../models/User.js';
import { allow, check, route, nextDate, clinicDate } from './common.js';
import { loadVisit, Visit, scope } from './visits.js';

// Keep the original words. These are prompts for completing an intake,
// never urgency scores, treatment suggestions or a diagnosis.
const prompts = [
  [
    'timing',
    'When did it start?',
    /\b(yesterday|today|last (?:night|week|month)|since|(?:\d+|one|two|three|four|five|six|seven|a few)\s*(?:minutes?|hours?|days?|weeks?|months?|years?))\b|कल|आज|दिन|घंटे/iu,
  ],
  [
    'changes',
    'What has changed since then?',
    /\b(changed?|better|worse|improv\w*|wors\w*|same|unchanged|increas\w*|decreas\w*)\b|बदल|बढ़|घट/iu,
  ],
  [
    'question',
    'What would you like to ask the doctor?',
    /[?？]|\b(ask|wonder|discuss|question)\b|पूछ|सवाल/iu,
  ],
];
function intake(text) {
  const lines =
    text
      .match(/[^.!?।\n]+[.!?।]*/gu)
      ?.map((l) => l.trim())
      .filter(Boolean) || [];
  const details = [],
    missing = [];
  for (const [key, label, pattern] of prompts) {
    const matches = lines.filter((l) => pattern.test(l));
    const quote = matches.find((l) => !details.some((d) => d.quote === l)) || matches[0];
    if (quote) details.push({ key, label, quote });
    else missing.push({ key, label });
  }
  return { engine: 'local', details, missing };
}
const normalize = (name) => name.normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase();
const end = (m) => nextDate(m.start, m.days - 1);
function overlaps(a, b) {
  return (
    normalize(a.name) === normalize(b.name) &&
    a.start <= end(b) &&
    b.start <= end(a) &&
    a.times.some((t) => b.times.includes(t))
  );
}
async function review(user, id) {
  const v = await loadVisit(user, id);
  const note = v.draft;
  check(note, 409, 'Save the current draft before checking the prescription.');
  const profile = await User.findById(v.patient.id).select('allergies').lean();
  const other = await Visit.find({
    ...scope(user),
    'patient.id': v.patient.id,
    _id: { $ne: v._id },
    'records.medicines.0': { $exists: true },
  }).select('records.medicines date');
  const findings = [];
  const add = (kind, text, sourceId) => findings.push({ kind, text, sourceId });
  if (!note.summary.trim() || !note.instructions.trim())
    add('incomplete', 'The summary or patient instructions are still empty.');
  if (note.followUp && note.followUp < clinicDate() && note.followUp !== v.followUp?.date)
    add('date', 'The proposed follow-up date has passed.');
  if (note.medicines.length && !profile?.allergies?.length)
    add('history', 'There are no allergy entries in this profile. Confirm the history with the patient.');
  note.medicines.forEach((m, index) => {
    if (profile?.allergies?.some((a) => normalize(a) === normalize(m.name)))
      add(
        'profile-match',
        m.name + ' also appears by name in the patient’s allergy list. Review the source before signing.',
      );
    if (note.medicines.slice(0, index).some((other) => overlaps(m, other)))
      add('duplicate-time', m.name + ' has an overlapping time elsewhere in this draft.');
    for (const r of other) {
      if (
        r.records
          .at(-1)
          .medicines.some(
            (item) => overlaps(m, item) && end(item) >= clinicDate() && end(m) >= clinicDate(),
          )
      )
        add(
          'existing-time',
          m.name + ' has an overlapping schedule in the signed visit on ' + r.date + '.',
          r.id,
        );
    }
    if (end(m) < clinicDate()) add('past-time', m.name + ' has a schedule ending before today.');
  });
  if (v.orders.some((o) => o.status === 'verified'))
    add('review-result', 'A verified report for this visit still needs your review.');
  return { engine: 'local', revision: note.revision, findings };
}
export function reviewRoutes(api) {
  api.post(
    '/agent/intake',
    allow('patient'),
    route((req, res) => {
      const { text } = z.strictObject({ text: z.string().trim().min(1).max(1200) }).parse(req.body);
      res.json(intake(text));
    }),
  );
  api.get(
    '/agent/visit/:id/review',
    allow('doctor'),
    route(async (req, res) => res.json(await review(req.user, req.params.id))),
  );
}
