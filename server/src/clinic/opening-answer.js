import { clinicDate, dateOnly, nameOf, nextDate } from './common.js';
import { directoryOpenings } from './scheduling.js';

const clockPattern = /\b(at|from|after|before)\s+(\d\d?)(?::([0-5]\d))?\s*(am|pm)?\b/;
const partOfDay = (time) => (time < '12:00' ? 'morning' : time < '17:00' ? 'afternoon' : 'evening');

function timeFilter(match) {
  if (!match) return () => true;
  const [, op, h, m, period] = match;
  const hour = Number(h);
  // Require a precise clock time. "After 3" needs clarification.
  if (period ? hour < 1 || hour > 12 : !m || hour > 23) return;
  const hours = period ? (hour % 12) + (period === 'pm' ? 12 : 0) : hour;
  const at = String(hours).padStart(2, '0') + ':' + (m || '00');
  return (time) =>
    op === 'at' ? time === at : op === 'after' ? time > at : op === 'before' ? time < at : time >= at;
}

// Only resolve explicit preferences. A name or constraint we don't understand
// must never quietly disappear and produce unrelated appointment suggestions.
export async function openingAnswer(patientId, question) {
  const reply = { topic: 'openings', destination: 'book', sources: [], openings: [] };
  const input = question.toLowerCase();
  const days = input.match(/\b(?:today|tomorrow|\d{4}-\d\d-\d\d)\b/g) || [];
  const today = clinicDate();
  const day = days[0] === 'tomorrow' ? nextDate(today, 1) : days[0] === 'today' ? today : days[0];
  if (days.length !== 1 || !dateOnly.safeParse(day).success || day < today || day > nextDate(today, 90))
    return {
      ...reply,
      text: 'Which day would you like? Try today, tomorrow or a date in YYYY-MM-DD format within the next 90 days.',
    };
  reply.date = day;
  const period = input.match(/\b(morning|afternoon|evening)\b/)?.[0];
  const clock = input.match(clockPattern);
  const fitsTime = timeFilter(clock);
  const remaining = input
    .replace(days[0], ' ')
    .replace(period || '', ' ')
    .replace(clock?.[0] || '', ' ');
  if (!fitsTime || /\d/.test(remaining))
    return { ...reply, text: 'Please give one time, such as “after 3 pm” or “at 09:30”, in IST.' };
  const keywords =
    remaining
      .replace(
        /\b(a|an|any|and|the|me|for|do|i|can|is|are|there|have|has|who|which|what|when|show|please|find|with|in|on|that|dr|doctors?|speaks?|speaking|appointments?|visits?|available|availability|open|openings?|free|times?|slots?|ist)\b/g,
        ' ',
      )
      .match(/[\p{L}]+/gu) || [];
  const dayRows = await directoryOpenings(day, patientId);
  for (const { doctor, slots } of dayRows) {
    const name = nameOf(doctor);
    const fields = [name, doctor.specialty, doctor.language]
      .join(' ')
      .toLowerCase()
      .match(/[\p{L}]+/gu);
    if (!keywords.every((word) => fields?.includes(word))) continue;
    const time = slots.find((t) => (!period || partOfDay(t) === period) && fitsTime(t));
    if (time)
      reply.openings.push({
        doctorId: doctor.id,
        name,
        specialty: doctor.specialty,
        fee: doctor.consultationFee * 100,
        time,
      });
  }
  reply.openings.sort((a, b) => a.time.localeCompare(b.time));
  reply.openings = reply.openings.slice(0, 4);
  const text = reply.openings.length
    ? 'First matching times on ' +
      day +
      ' (IST). Select a time to check it again before booking. No slot is held yet.'
    : 'I couldn’t match that request on ' +
      day +
      ' (IST). Check the directory for other doctors and times.';
  return { ...reply, text };
}
