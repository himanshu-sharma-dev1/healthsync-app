import { z } from 'zod';
import { check, clinicDate, displayUser, nextDate } from './common.js';

const resolution = {
  'arranged-elsewhere': 'Patient made other arrangements',
  unreachable: 'Unable to reach the patient',
  'no-longer-needed': 'Booking help no longer needed',
};
const command = z.discriminatedUnion('action', [
  ...['request', 'decline', 'reopen', 'claim', 'release', 'invite'].map((action) =>
    z.strictObject({ action: z.literal(action) }),
  ),
  z.strictObject({ action: z.literal('close'), reason: z.enum(Object.keys(resolution)) }),
]);

// A missed linked visit reopens the parent's task. It never creates a second one.
export function followDate(v) {
  return v.followUp?.date || (v.status === 'missed' && !v.followUpOf ? v.date : undefined);
}

export function followUpFor(v) {
  const date = followDate(v);
  if (!date) return;
  const missed = v.status === 'missed';
  const last = v.$locals.interruption;
  const outreach = v.outreach?.toObject() || { state: 'open', attempts: 0 };
  if (last && last.at > outreach.updatedAt) {
    outreach.state = 'open';
    delete outreach.nextCheck;
    delete outreach.reason;
  }
  const status = ['declined', 'closed'].includes(outreach.state) ? outreach.state : 'due';
  const invitation = missed
    ? 'You missed your visit with Dr. ' +
      v.doctor.name +
      ' on ' +
      date +
      '. Choose a new time or request help from reception.'
    : 'Dr. ' +
      v.doctor.name +
      ' requested a follow-up for ' +
      date +
      '. Choose a time or request help from reception.';
  return {
    date,
    kind: missed ? 'missed' : 'review',
    status,
    outreach,
    invitation,
    lastIssue: last?.status,
    ...v.$locals.recheck,
  };
}

export function outreachUpdate(v, user, body) {
  const { action, reason } = command.parse(body);
  const task = followUpFor(v);
  check(task && !task.visitId, 409, 'There is no outstanding follow-up for this visit.');
  const patient = user.role === 'patient';
  const { outreach } = task;
  const closed = task.status === 'closed' || task.status === 'declined';
  const mine = outreach.owner?.id === user.id;
  const now = new Date();
  const save = (change, action, detail = '') => {
    v.outreach = { ...outreach, nextCheck: undefined, reason: undefined, ...change, updatedAt: now };
    return { action, detail };
  };
  if (action === 'reopen') {
    check(patient || task.status !== 'declined', 403, 'Only the patient can reopen a declined follow-up.');
    check(closed, 409, 'The follow-up is already open.');
    return save({ state: 'open' }, 'Follow-up reopened');
  }
  if (action === 'request' || action === 'decline') {
    check(patient, 403, 'Only the patient can choose this option.');
    check(task.status !== 'declined', 409, 'Reopen the follow-up first.');
    if (action === 'decline') return save({ state: 'declined' }, 'Patient declined booking help');
    check(outreach.state !== 'requested', 409, 'The team has already received your request.');
    return save({ state: 'requested' }, 'Booking help requested');
  }
  check(!patient, 403, 'Only the care team can arrange outreach.');
  check(!closed, 409, 'This follow-up is closed.');
  if (action === 'release') {
    check(mine || user.role === 'admin', 403, 'Only the owner or reception can release this task.');
    check(outreach.owner, 409, 'This task is unassigned.');
    return save({ ...outreach, owner: undefined }, 'Follow-up released');
  }
  check(!outreach.owner || mine, 409, 'A team member is already handling this follow-up.');
  const owner = displayUser(user);
  if (action === 'claim') {
    check(!mine, 409, 'You already own this follow-up.');
    return save({ ...outreach, owner }, 'Follow-up assigned');
  }
  if (action === 'invite') {
    check(
      !outreach.nextCheck || outreach.nextCheck <= clinicDate(),
      409,
      'An invitation was already sent. Check back on ' + outreach.nextCheck + '.',
    );
    return save(
      { owner, state: 'waiting', attempts: outreach.attempts + 1, nextCheck: nextDate(clinicDate(), 1) },
      'Follow-up invitation',
      task.invitation,
    );
  }
  return save(
    { owner, state: 'closed', reason: resolution[reason] },
    'Follow-up closed',
    resolution[reason],
  );
}
