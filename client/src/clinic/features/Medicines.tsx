import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { AlarmClock, Check, ChevronLeft, ChevronRight, Pill } from 'lucide-react';
import {
  api,
  appointment,
  dateInClinic,
  notificationTarget,
  stamp,
  time,
  title,
  today,
  useAction,
  useClinic,
  when,
} from '../api';
import { Dialog, Empty, Heading, Panel, Problem, Status } from '../ui';
import type { Dose } from '../types';
import { Record } from './History';

const offset = (day: string, delta: number) =>
  new Date(Date.parse(day) + delta * 86400000).toISOString().slice(0, 10);

function Week({ all, day, select }: { all: Dose[]; day: string; select: (value: string) => void }) {
  const monday = offset(day, -((new Date(day).getUTCDay() + 6) % 7));
  const days = Array.from({ length: 7 }, (_, i) => offset(monday, i));
  const short = (iso: string) => when(iso, { month: 'short', day: 'numeric' });
  return (
    <div className="medicine-week" role="group" aria-label="Medication week">
      <div className="toolbar">
        <div className="wrap">
          <button aria-label="Previous week" className="icon" onClick={() => select(offset(day, -7))}>
            <ChevronLeft />
          </button>
          <b>
            {short(monday)} – {short(days[6])}
          </b>
          <button aria-label="Next week" className="icon" onClick={() => select(offset(day, 7))}>
            <ChevronRight />
          </button>
        </div>
        <button className="link" onClick={() => select(today())}>
          This week
        </button>
      </div>
      <div className="date-strip">
        {days.map((date) => {
          const doses = all.filter((d) => dateInClinic(d.at) === date);
          const taken = doses.filter((d) => d.status === 'taken').length;
          const count = doses.length ? taken + ' of ' + doses.length + ' taken' : 'No doses';
          return (
            <button
              aria-label={when(date) + ' · ' + count}
              aria-pressed={day === date}
              title={count}
              key={date}
              onClick={() => select(date)}
            >
              <small>{when(date, { weekday: 'short' })}</small>
              <b>{date.slice(-2)}</b>
              <small>{doses.length ? taken + '/' + doses.length : '–'}</small>
            </button>
          );
        })}
      </div>
      <div className="split">
        <h3>{when(day)}</h3>
        <small>Reported taken / planned</small>
      </div>
    </div>
  );
}

export function PatientReminder() {
  const { alerts, go } = useClinic();
  const { busy, error, run } = useAction();
  const pending = alerts.filter(
    (a) => !a.read && ['medicine', 'appointment-reminder', 'follow-up'].includes(a.kind),
  );
  const reminder = pending[0];
  if (!reminder) return null;
  const mark = (view: boolean) =>
    run(async () => {
      await api('/notifications/read', { ids: [reminder.id] });
      if (view) go(notificationTarget(reminder));
    });
  return (
    <section className="reminder-prompt" aria-label="Pending reminders">
      <span className="tile">
        <AlarmClock />
      </span>
      <div className="grow" aria-live="polite">
        <b>
          {reminder.title}
          {reminder.scheduledAt ? ' · ' + stamp(reminder.scheduledAt) + ' IST' : ''}
        </b>
        <p>{reminder.body}</p>
        {pending.length > 1 && <small>{pending.length - 1} more in Notifications</small>}
        <Problem error={error} />
      </div>
      <div className="wrap">
        <button className="link" onClick={() => mark(false)} disabled={busy}>
          Mark read
        </button>
        <button className="secondary" onClick={() => mark(true)} disabled={busy}>
          Review reminder
        </button>
      </div>
    </section>
  );
}

export function Medicines({ embedded = false }: { embedded?: boolean } = {}) {
  const { visits, me, go } = useClinic();
  const [params, setParams] = useSearchParams();
  const entry = embedded ? null : params.get('entry');
  const fromVisit = embedded || entry ? null : params.get('visit');
  const focused = entry || fromVisit;
  const { busy, error, run, clear } = useAction();
  const [filter, setFilter] = useState('Today');
  const [limit, setLimit] = useState(14);
  const [editing, setEditing] = useState('');
  const [prescription, setPrescription] = useState<{ visit: string; revision: number }>();
  const visit = prescription && visits.find((v) => v.id === prescription.visit);
  const record = visit?.records?.find((r) => r.revision === prescription?.revision);
  const earlier = !!record && record.revision !== visit?.records?.at(-1)?.revision;
  const [now, update] = useState(Date.now);
  useEffect(() => {
    const clock = window.setInterval(() => update(Date.now()), 5000);
    return () => clearInterval(clock);
  }, []);
  const [day, select] = useState(today);
  const all = visits
    .flatMap(
      (v) =>
        v.doses?.map((d) => ({ ...d, visit: v.id, current: v.records?.at(-1)?.revision === d.revision })) ||
        [],
    )
    .sort((a, b) => a.at.localeCompare(b.at));
  const todays = all.filter((d) => dateInClinic(d.at) === today());
  const reported = todays.filter((d) => d.status !== 'scheduled').length;
  const taken = todays.filter((d) => d.status === 'taken').length;
  const previous = all.filter((d) => dateInClinic(d.at) < today() && d.status === 'scheduled').length;
  const correction = all.find((d) => d.id === editing);
  const show = (next: string) => {
    if (focused) setParams({}, { replace: true });
    setFilter(next);
    setLimit(14);
    clear();
  };
  const correct = (status: string) =>
    run(async () => {
      if (!correction) return;
      await api(appointment(correction.visit, 'dose-correction'), {
        id: correction.id,
        previous: correction.status,
        status,
      });
      setEditing('');
      if (status === 'scheduled') show('Scheduled');
    });
  const list = entry
    ? all.filter((d) => d.id === entry)
    : fromVisit
      ? all.filter((d) => d.visit === fromVisit && d.current)
      : filter === 'Today'
        ? todays
        : filter === 'Week'
          ? all.filter((d) => dateInClinic(d.at) === day)
          : filter === 'History'
            ? all.filter((d) => d.status !== 'scheduled').reverse()
            : all.filter((d) => d.status === 'scheduled');
  const schedule = (
    <div>
      {focused && (
        <div className="toolbar reminder-focus">
          <h2>{entry ? 'From your reminder' : 'This prescription’s schedule'}</h2>
          <button className="link" onClick={() => show('Today')}>
            Show full schedule
          </button>
        </div>
      )}
      {!focused && todays.length > 0 && (
        <div className="day-progress">
          <div className="wrap">
            <h3>Today · {when(today(), { day: 'numeric', month: 'short' })}</h3>
            <strong>
              {reported} of {todays.length} reported
            </strong>
          </div>
          <progress max={todays.length} value={reported} aria-label="Reports today" />
          <small>
            {taken} taken · {reported - taken} skipped · {todays.length - reported} unreported
          </small>
        </div>
      )}
      {!focused && (
        <div className="tabs dose-tabs">
          {['Today', 'Scheduled', 'Week', 'History'].map((t) => (
            <button key={t} aria-pressed={filter === t} onClick={() => show(t)}>
              {t}
            </button>
          ))}
        </div>
      )}
      {!focused && filter === 'Week' && <Week all={all} day={day} select={select} />}
      {!focused && filter === 'Today' && previous > 0 && (
        <button className="link spaced" onClick={() => show('Scheduled')}>
          Earlier unreported entries · {previous}
        </button>
      )}
      {!correction && <Problem error={error} />}
      {list.length === 0 && (
        <Empty
          icon={Pill}
          title={
            entry
              ? 'This reminder is no longer active'
              : fromVisit
                ? 'No reminders on the current prescription'
                : filter === 'Today'
                  ? 'No medicines scheduled today'
                  : filter === 'Week'
                    ? 'No doses on this day'
                    : filter === 'Scheduled'
                      ? 'No scheduled medicines'
                      : 'No doses recorded yet'
          }
        >
          <small>
            {filter === 'History'
              ? 'Doses you mark taken or skipped appear here.'
              : 'Your signed prescriptions determine this schedule.'}
          </small>
        </Empty>
      )}
      {list.slice(0, limit).map((d) => (
        <div className="item dose" key={d.id}>
          <span className="tile">{d.status === 'taken' ? <Check /> : <Pill />}</span>
          <div className="grow">
            <b>{d.name}</b>
            <p>{d.instructions}</p>
            <small>
              {!focused && filter === 'Week' ? time(d.at) : stamp(d.at)} IST
              {d.remindAt && d.remindAt !== d.at ? ' · Reminder ' + stamp(d.remindAt) : ''}
              {d.reportedAt ? ' · Reported ' + stamp(d.reportedAt) : ''}
              {d.status === 'scheduled' && dateInClinic(d.at) < today()
                ? ' · Earlier unreported entry'
                : ''}
            </small>
            {!!d.changes?.length && (
              <details className="log-changes">
                <summary>
                  {d.changes.length} {d.changes.length === 1 ? 'correction' : 'corrections'}
                </summary>
                {d.changes.map((c, i) => (
                  <small key={i}>
                    {title(c.from)} → {c.to === 'scheduled' ? 'Unreported' : title(c.to)} · {stamp(c.at)}
                  </small>
                ))}
              </details>
            )}
            <button
              className="link"
              onClick={() => setPrescription({ visit: d.visit, revision: d.revision })}
            >
              {d.current ? 'View prescription' : 'View earlier prescription'}
            </button>
          </div>
          {d.status === 'scheduled' && Date.parse(d.at) <= now ? (
            <div className="wrap">
              {[
                'taken',
                'skipped',
                ...(dateInClinic(d.at) === today() && me.reminderOptIn ? ['snooze'] : []),
              ].map((s) => (
                <button
                  disabled={busy}
                  className={s === 'taken' ? 'primary' : 'secondary'}
                  key={s}
                  onClick={() => run(() => api(appointment(d.visit, 'dose'), { id: d.id, status: s }))}
                >
                  {s === 'snooze' ? 'Snooze 10 min' : title(s)}
                </button>
              ))}
            </div>
          ) : (
            <div className="wrap">
              <Status value={d.status} />
              {d.status !== 'scheduled' && (
                <button
                  className="link"
                  onClick={() => {
                    clear();
                    setEditing(d.id);
                  }}
                >
                  Correct log
                </button>
              )}
            </div>
          )}
        </div>
      ))}
      {list.length > limit && (
        <button className="secondary wide spaced" onClick={() => setLimit(limit + 14)}>
          Show more · {list.length - limit} remaining
        </button>
      )}
      {visit && record && (
        <Dialog
          title={earlier ? 'Earlier prescription' : 'Prescription'}
          close={() => setPrescription(undefined)}
        >
          <div className="stack">
            {earlier && (
              <div className="hint">
                <b>Superseded revision {record.revision}</b>
                <p>
                  This is the signed record for that log entry. Open the full visit to see the latest
                  instructions.
                </p>
              </div>
            )}
            <Record v={visit} record={record} />
            <button className="link" onClick={() => go('visit/' + visit.id)}>
              Open full visit
            </button>
          </div>
        </Dialog>
      )}
      {correction && (
        <Dialog
          title="Correct medicine log"
          close={() => {
            clear();
            setEditing('');
          }}
        >
          <div className="stack">
            <div>
              <b>{correction.name}</b>
              <p>
                {stamp(correction.at)} IST · Logged as {correction.status}
              </p>
            </div>
            <p>
              This only changes your report. The original prescription stays the same. Your doctor can see
              corrections.
            </p>
            <Problem error={error} />
            <div className="wrap">
              <button
                disabled={busy}
                className="primary"
                onClick={() => correct(correction.status === 'taken' ? 'skipped' : 'taken')}
              >
                {correction.status === 'taken' ? 'Mark skipped' : 'Mark taken'}
              </button>
              {correction.current && (
                <button disabled={busy} className="secondary" onClick={() => correct('scheduled')}>
                  Clear report
                </button>
              )}
            </div>
          </div>
        </Dialog>
      )}
    </div>
  );
  if (embedded) return schedule;
  return (
    <>
      <Heading title="Medicines" sub="Your signed schedule in IST. Activity is self-reported.">
        <button className="secondary" onClick={() => go('profile')}>
          <AlarmClock />
          Reminders {me.reminderOptIn ? 'on' : 'off'}
        </button>
      </Heading>
      <Panel>{schedule}</Panel>
    </>
  );
}
