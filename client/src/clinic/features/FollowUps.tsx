import { useState } from 'react';
import {
  CalendarCheck2,
  CalendarPlus,
  Check,
  HandHelping,
  Search,
  Send,
  UserRoundCheck,
} from 'lucide-react';
import type { Visit } from '../types';
import { api, appointment, today, useAction, useClinic, when } from '../api';
import { Avatar, Dialog, Empty, Heading, Panel, Problem, Status } from '../ui';

type Follow = NonNullable<Visit['followUp']>;
const status = (task: Follow) => {
  if (task.status !== 'due') return task.status;
  if (task.outreach.state === 'requested') return 'booking help requested';
  if (task.outreach.state === 'waiting')
    return task.outreach.nextCheck! <= today() ? 'check response' : 'awaiting patient';
  if (task.kind === 'missed' || task.lastIssue === 'missed') return 'missed';
  return task.date < today() ? 'overdue' : task.date === today() ? 'due today' : 'due';
};

export function FollowUpCard({ v, embedded = false }: { v: Visit; embedded?: boolean }) {
  const { me, go, open } = useClinic();
  const { error, busy, run, clear } = useAction();
  const [dialog, setDialog] = useState<'invite' | 'close' | 'decline' | ''>('');
  const [reason, setReason] = useState('');
  const task = v.followUp!;
  const { owner, attempts, nextCheck, state } = task.outreach;
  const patient = me.role === 'patient';
  const who = patient ? v.doctor : v.patient;
  const mine = owner?.id === me.id;
  const openTask = task.status === 'due';
  const missed = task.kind === 'missed';
  const update = (action: string) =>
    run(async () => {
      await api(appointment(v.id, 'outreach'), { action, ...(action === 'close' ? { reason } : {}) });
      setDialog('');
    });
  const close = () => {
    setDialog('');
    clear();
    setReason('');
  };
  return (
    <Panel className="follow-card">
      <div className="follow-header">
        {!embedded && <Avatar name={who.name} size={44} />}
        <div className="grow">
          <h2>{embedded ? (missed ? 'Rebook visit' : 'Follow-up') : (patient ? 'Dr. ' : '') + who.name}</h2>
          {!embedded && (
            <small>
              {patient ? v.specialty : 'Dr. ' + v.doctor.name} · Visit on {when(v.date)}
            </small>
          )}
        </div>
        <Status value={status(task)} />
      </div>
      <div className="follow-info">
        <CalendarCheck2 />
        <div>
          <b>
            {missed ? 'Missed visit on ' : 'Recheck requested for '}
            {when(task.date)}
          </b>
          {task.bookedDate && (
            <p>
              {task.status === 'attended' ? 'Attended' : 'Appointment'} · {when(task.bookedDate)} at{' '}
              {task.bookedTime} IST
            </p>
          )}
          {task.lastIssue && openTask && <p>Previous booking {task.lastIssue}. Choose a new slot.</p>}
          {openTask && state === 'requested' && (
            <p>
              {patient
                ? 'The clinic received your request. You can still choose your own time.'
                : 'The patient would like help choosing a time.'}
            </p>
          )}
          {openTask && state === 'waiting' && patient && <p>{task.invitation}</p>}
          {openTask && state === 'open' && patient && (
            <p>Book online or ask reception to arrange a time with you.</p>
          )}
          {task.status === 'declined' && <p>Booking declined. The patient can reopen this request.</p>}
          {task.status === 'closed' && <p>{task.outreach.reason}</p>}
          {!patient && openTask && (
            <p>
              {owner ? 'Assigned to ' + owner.name : 'Unassigned'} · {attempts}{' '}
              {attempts === 1 ? 'invitation' : 'invitations'}
              {nextCheck ? ' · Review ' + when(nextCheck) : ''}
            </p>
          )}
        </div>
      </div>
      <div className="wrap follow-actions">
        {task.visitId && (
          <button className="secondary" onClick={() => go('visit/' + task.visitId)}>
            Open linked appointment
          </button>
        )}
        {openTask && me.role !== 'doctor' && (
          <button className="primary" onClick={() => go('follow/' + v.id)}>
            <CalendarPlus />
            {missed ? 'Rebook visit' : 'Schedule recheck'}
          </button>
        )}
        {openTask && patient && (
          <>
            {state !== 'requested' && (
              <button className="secondary" disabled={busy} onClick={() => update('request')}>
                <HandHelping />
                Request booking help
              </button>
            )}
            <button className="link" onClick={() => setDialog('decline')}>
              Decline
            </button>
          </>
        )}
        {openTask && !patient && (
          <>
            {!owner && (
              <button className="secondary" disabled={busy} onClick={() => update('claim')}>
                <UserRoundCheck />
                Take ownership
              </button>
            )}
            {(!owner || mine) && (
              <>
                {(!nextCheck || nextCheck <= today()) && (
                  <button className="secondary" disabled={busy} onClick={() => setDialog('invite')}>
                    <Send />
                    Invite patient
                  </button>
                )}
                <button className="link" disabled={busy} onClick={() => setDialog('close')}>
                  Close request
                </button>
              </>
            )}
            {owner && (mine || me.role === 'admin') && (
              <button className="link" disabled={busy} onClick={() => update('release')}>
                Release assignment
              </button>
            )}
          </>
        )}
        {(task.status === 'closed' || (patient && task.status === 'declined')) && (
          <button className="secondary" disabled={busy} onClick={() => update('reopen')}>
            Reopen request
          </button>
        )}
        {!embedded && (
          <button className="link" onClick={() => open(v)}>
            Visit history
          </button>
        )}
      </div>
      {!dialog && <Problem error={error} />}
      {dialog && (
        <Dialog
          title={
            dialog === 'invite'
              ? 'Invite ' + v.patient.name
              : dialog === 'close'
                ? 'Close this request?'
                : 'Decline this follow-up?'
          }
          close={close}
        >
          <div className="stack">
            {dialog === 'invite' ? (
              <>
                <p>The patient will see this invitation in HealthSync. No external message will be sent.</p>
                <div className="follow-info">{task.invitation}</div>
              </>
            ) : dialog === 'decline' ? (
              <p>
                This will pause follow-up reminders. Your visit record stays available and you can reopen
                the request at any time.
              </p>
            ) : (
              <>
                <p>This ends scheduling outreach. The signed record stays unchanged.</p>
                <label>
                  Reason
                  <select value={reason} onChange={(e) => setReason(e.target.value)}>
                    <option value="">Choose a reason</option>
                    <option value="arranged-elsewhere">Patient made other arrangements</option>
                    <option value="unreachable">Unable to reach the patient</option>
                    <option value="no-longer-needed">Booking help no longer needed</option>
                  </select>
                </label>
              </>
            )}
            <Problem error={error} />
            <div className="wrap">
              <button
                className="primary"
                disabled={busy || (dialog === 'close' && !reason)}
                onClick={() => update(dialog)}
              >
                <Check />
                {dialog === 'invite'
                  ? 'Send invitation'
                  : dialog === 'decline'
                    ? 'Confirm decline'
                    : 'Confirm closure'}
              </button>
              <button className="secondary" onClick={close}>
                Cancel
              </button>
            </div>
          </div>
        </Dialog>
      )}
    </Panel>
  );
}

export function FollowUps() {
  const { me, visits, go } = useClinic();
  const patient = me.role === 'patient';
  const [tab, setTab] = useState(0);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('all');
  const list = visits.filter((v) => v.followUp);
  const groups = [
    list.filter((v) => v.followUp?.status === 'due'),
    list.filter((v) => v.followUp?.status === 'scheduled' || v.followUp?.status === 'reserved'),
    list.filter((v) => ['attended', 'declined', 'closed'].includes(v.followUp!.status)),
  ];
  const pending = groups[0];
  const match = (v: Visit) => {
    const f = v.followUp!;
    if (
      ![v.patient.name, v.doctor.name, v.specialty]
        .join(' ')
        .toLowerCase()
        .includes(query.trim().toLowerCase())
    )
      return false;
    if (tab) return true;
    switch (filter) {
      case 'mine':
        return f.outreach.owner?.id === me.id;
      case 'unassigned':
        return !f.outreach.owner;
      case 'help':
        return f.outreach.state === 'requested';
      case 'waiting':
        return f.outreach.state === 'waiting';
      case 'review':
        return (
          f.date <= today() ||
          f.kind === 'missed' ||
          f.lastIssue === 'missed' ||
          (!!f.outreach.nextCheck && f.outreach.nextCheck <= today())
        );
      default:
        return true;
    }
  };
  const visible = groups[tab].filter(match).sort((a, b) => {
    const x = a.followUp!,
      y = b.followUp!;
    if (!tab) {
      const urgent = (t: Follow) => t.date < today() || t.kind === 'missed' || t.lastIssue === 'missed';
      if (urgent(x) !== urgent(y)) return urgent(x) ? -1 : 1;
    }
    if (
      !tab &&
      x.outreach.state !== y.outreach.state &&
      [x.outreach.state, y.outreach.state].includes('requested')
    )
      return x.outreach.state === 'requested' ? -1 : 1;
    return (x.bookedDate || x.date).localeCompare(y.bookedDate || y.date) * (tab === 2 ? -1 : 1);
  });
  return (
    <>
      <Heading
        title="Follow-ups"
        sub={
          patient
            ? 'Choose your next appointment or ask reception for help.'
            : 'Coordinate rechecks, missed appointments and requests for help.'
        }
      >
        {!patient && (
          <button className="secondary" onClick={() => go('assistant?focus=handoffs')}>
            Review handoffs
          </button>
        )}
      </Heading>
      <div className="toolbar follow-tools">
        <div className="tabs">
          {['Open', 'Booked', 'History'].map((label, i) => (
            <button key={label} aria-pressed={tab === i} onClick={() => setTab(i)}>
              {label} · {groups[i].length}
            </button>
          ))}
        </div>
        <div className="wrap">
          {!patient && !tab && (
            <select
              aria-label="Filter follow-ups"
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
            >
              <option value="all">All open requests</option>
              <option value="help">
                Booking help ({pending.filter((v) => v.followUp!.outreach.state === 'requested').length})
              </option>
              <option value="review">Due or missed</option>
              <option value="waiting">Awaiting patient</option>
              <option value="mine">Assigned to me</option>
              <option value="unassigned">Unassigned</option>
            </select>
          )}
          <div className="search">
            <Search />
            <input
              type="search"
              aria-label="Search follow-ups"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={patient ? 'Doctor or specialty' : 'Patient or doctor'}
            />
          </div>
        </div>
      </div>
      <div className="stack">
        {visible.map((v) => (
          <FollowUpCard v={v} key={v.id} />
        ))}
        {!visible.length && (
          <Panel>
            <Empty
              icon={CalendarCheck2}
              title={
                groups[tab].length
                  ? 'No matching follow-ups'
                  : ['No open follow-ups', 'No upcoming rechecks', 'No past follow-ups'][tab]
              }
            >
              {groups[tab].length ? (
                <button
                  className="link"
                  onClick={() => {
                    setQuery('');
                    setFilter('all');
                  }}
                >
                  Clear filters
                </button>
              ) : (
                tab === 0 && <small>Follow-up requests and missed visits will appear here.</small>
              )}
            </Empty>
          </Panel>
        )}
      </div>
    </>
  );
}
