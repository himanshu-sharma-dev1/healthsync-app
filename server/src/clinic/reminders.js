import { atClinic, clinicDate, nextDate } from './common.js';

export const reminderFields = 'enabled reminderOptIn reminderChannel reminderLanguage quietStart quietEnd';
export const allowsReminder = (user, channel) =>
  !!user?.enabled &&
  !!user.reminderOptIn &&
  (!user.reminderChannel || user.reminderChannel === 'both' || user.reminderChannel === channel);

// The clinic clock is IST. These limits affect notification delivery only.
export function alertTime(user, instant) {
  const { quietStart: start, quietEnd: end } = user || {};
  if (!start || !end || start === end) return instant;
  const day = clinicDate(instant.getTime());
  if (start < end) {
    if (instant >= atClinic(day, start) && instant < atClinic(day, end)) return atClinic(day, end);
  } else {
    if (instant >= atClinic(day, start)) return atClinic(nextDate(day, 1), end);
    if (instant < atClinic(day, end)) return atClinic(day, end);
  }
  return instant;
}
