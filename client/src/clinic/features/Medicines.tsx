import { useState } from 'react';
import { AlarmClock, Check, ChevronLeft, ChevronRight, Pill } from 'lucide-react';
import { api, appointment, stamp, time, title, today, useAction, useClinic, when } from '../api';
import { Empty, Heading, Panel, Problem, Status } from '../ui';
import type { Dose } from '../types';

const dateInClinic = (at: string) => new Date(Date.parse(at) + 19800000).toISOString().slice(0, 10);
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

export function Medicines({ embedded = false }: { embedded?: boolean } = {}) {
  const { visits, me, go } = useClinic();
  const { busy, error, run } = useAction();
  const [filter, setFilter] = useState('Scheduled');
  const [day, select] = useState(today);
  const all = visits
    .flatMap((v) => v.doses?.map((d) => ({ ...d, visit: v.id })) || [])
    .sort((a, b) => a.at.localeCompare(b.at));
  const list =
    filter === 'Week'
      ? all.filter((d) => dateInClinic(d.at) === day)
      : filter === 'History'
        ? all.filter((d) => d.status !== 'scheduled').reverse()
        : all.filter((d) => d.status === 'scheduled');
  const schedule = (
    <div>
      <div className="tabs">
        {['Scheduled', 'Week', 'History'].map((t) => (
          <button key={t} aria-pressed={filter === t} onClick={() => setFilter(t)}>
            {t}
          </button>
        ))}
      </div>
      {filter === 'Week' && <Week all={all} day={day} select={select} />}
      <Problem error={error} />
      {list.length === 0 && (
        <Empty
          icon={Pill}
          title={
            filter === 'Week'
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
      {list.map((d) => (
        <div className="item dose" key={d.id}>
          <span className="tile">{d.status === 'taken' ? <Check /> : <Pill />}</span>
          <div className="grow">
            <b>{d.name}</b>
            <p>{d.instructions}</p>
            <small>
              {filter === 'Week' ? time(d.at) : stamp(d.at)} IST
              {d.remindAt && d.remindAt !== d.at ? ' · Reminder ' + stamp(d.remindAt) : ''}
              {d.reportedAt ? ' · Reported ' + stamp(d.reportedAt) : ''}
            </small>
            <button className="link" onClick={() => go('visit/' + d.visit)}>
              View prescription
            </button>
          </div>
          {d.status === 'scheduled' && Date.parse(d.at) <= Date.now() ? (
            <div className="wrap">
              {['taken', 'skipped', 'snooze'].map((s) => (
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
            <Status value={d.status} />
          )}
        </div>
      ))}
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
