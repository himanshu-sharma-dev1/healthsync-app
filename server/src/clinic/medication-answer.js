import { clinicDate } from './common.js';

const time = new Intl.DateTimeFormat('en-IN', {
  timeZone: 'Asia/Kolkata',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

// The schedule date and the time a patient entered a report can differ.
// Show the recorded state of the selected day's scheduled reminders only.
export function medicationAnswer(rows, question, day = clinicDate()) {
  const taken = /\b(taken|took|logged|take)\b/i.test(question);
  const skipped = /\b(skip|skipped)\b/i.test(question);
  const entries = rows.flatMap((v) => v.doses).filter((d) => clinicDate(+d.at) === day);
  const found = entries
    .filter(
      (d) =>
        (taken && d.status === 'taken') ||
        (skipped && d.status === 'skipped') ||
        (!taken && !skipped && d.status === 'scheduled'),
    )
    .sort((a, b) => a.at - b.at);
  const summary =
    taken || skipped
      ? 'marked ' + [taken ? 'taken' : '', skipped ? 'skipped' : ''].filter(Boolean).join(' or ')
      : 'without a report';
  return {
    topic: 'medicines',
    count: found.length,
    text:
      'Medication reminders · ' +
      found.length +
      ' ' +
      summary +
      ' for ' +
      day +
      ' IST. These are self-reports. Open an entry for the signed record.' +
      (found.length > 8 ? ' Showing the first eight.' : ''),
    sources: found
      .slice(0, 8)
      .map((d) => ({ id: d.id, label: d.name + ' · ' + time.format(d.at) + ' IST · ' + d.status })),
  };
}
