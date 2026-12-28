import { useState } from 'react';
import {
  AlarmClock,
  ArrowRight,
  CalendarDays,
  ChartNoAxesColumn,
  Clock3,
  Download,
  IndianRupee,
  UserRoundX,
} from 'lucide-react';
import { money, today, useClinic, useData, when } from '../api';
import { Heading, Panel, Problem } from '../ui';
import type { AdminData } from '../types';

type Metrics = {
  booked: number;
  completed: number;
  missed: number;
  cancelled: number;
  confirmed: number;
  checkedIn: number;
  inProgress: number;
  held: number;
  review: number;
  openFollowUps: number;
  unassigned: number;
  paid: number;
  refunded: number;
  net: number;
  noShowPercent: number | null;
  meanWait: number | null;
  waitSamples: number;
};
type Report = { from: string; to: string; totals: Metrics; days: (Metrics & { date: string })[] };
const presets: [string, number, number][] = [
  ['Today', 0, 0],
  ['Last 7 days', -6, 0],
  ['Last 30 days', -29, 0],
  ['Next 7 days', 0, 6],
];
function csv(report: Report) {
  const lines = [
    'date_ist,booked,completed,missed,cancelled,confirmed,checked_in_waiting,in_progress,holds,payment_reviews,no_show_pct,wait_samples,mean_wait_min,open_follow_ups,unassigned,paid_inr,refunded_inr,net_inr',
  ];
  for (const d of report.days)
    lines.push(
      [
        d.date,
        d.booked,
        d.completed,
        d.missed,
        d.cancelled,
        d.confirmed,
        d.checkedIn,
        d.inProgress,
        d.held,
        d.review,
        d.noShowPercent,
        d.waitSamples,
        d.meanWait,
        d.openFollowUps,
        d.unassigned,
        (d.paid / 100).toFixed(2),
        (d.refunded / 100).toFixed(2),
        (d.net / 100).toFixed(2),
      ].join(','),
    );
  const url = URL.createObjectURL(
    new Blob([lines.join('\r\n') + '\r\n'], { type: 'text/csv;charset=utf-8' }),
  );
  const a = document.createElement('a');
  a.href = url;
  a.download = 'HealthSync-daily-' + report.from + '-to-' + report.to + '.csv';
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function ReportBody({ report, doctor }: { report: Report; doctor: string }) {
  const { go } = useClinic();
  const { totals: m, days } = report;
  const max = Math.max(1, ...days.map((d) => d.booked + d.cancelled));
  const n = m.completed + m.missed;
  const cards = [
    {
      label: 'Booked visits',
      value: m.booked,
      detail: m.completed + ' completed · ' + m.missed + ' missed',
      icon: CalendarDays,
    },
    {
      label: 'Mean check-in wait',
      value: m.meanWait === null ? '—' : m.meanWait + ' min',
      detail: m.waitSamples ? m.waitSamples + ' paired visits' : 'No paired check-in and start times',
      icon: Clock3,
    },
    {
      label: 'Missed visit rate',
      value: m.noShowPercent === null ? '—' : m.noShowPercent + '%',
      detail: n ? m.missed + ' of ' + n + ' completed or missed' : 'No completed or missed visits',
      icon: UserRoundX,
    },
    {
      label: 'Net receipts',
      value: money(m.net),
      detail: money(m.refunded) + ' refunded',
      icon: IndianRupee,
    },
  ];
  const appointments = (date: string) =>
    go('appointments?date=' + date + (doctor ? '&doctor=' + doctor : ''));
  return (
    <>
      <div className="stats report-stats">
        {cards.map(({ label, value, detail, icon: Icon }) => (
          <div className="metric" key={label}>
            <span className="tile">
              <Icon />
            </span>
            <div>
              <small>{label}</small>
              <strong>{value}</strong>
              <small>{detail}</small>
            </div>
          </div>
        ))}
      </div>
      <div className="grid">
        <Panel title="Visit activity" action={<ChartNoAxesColumn />}>
          <p>Choose a day to view its appointments. All dates use IST.</p>
          <div className="report-legend wrap">
            <span>Confirmed or in progress</span>
            <span>Completed</span>
            <span>Missed</span>
            <span>Cancelled</span>
          </div>
          <div className="day-chart" aria-label="Daily appointments">
            {days.map((d) => (
              <button
                type="button"
                key={d.date}
                aria-label={
                  d.date +
                  ' · ' +
                  d.booked +
                  ' booked · ' +
                  d.completed +
                  ' completed · ' +
                  d.missed +
                  ' missed · ' +
                  d.cancelled +
                  ' cancelled'
                }
                onClick={() => appointments(d.date)}
              >
                <small>{when(d.date, { day: 'numeric', month: 'short' })}</small>
                <span className="day-bar">
                  {[d.confirmed + d.inProgress, d.completed, d.missed, d.cancelled].map((value, index) => (
                    <i key={index} style={{ width: (100 * value) / max + '%' }} />
                  ))}
                </span>
                <b>{d.booked + d.cancelled}</b>
                <ArrowRight />
              </button>
            ))}
          </div>
          <div className="report-foot">
            <b>{m.booked + m.cancelled} scheduled or cancelled</b>
            <small>
              {m.held} pending holds excluded · {m.review} in payment review
            </small>
          </div>
        </Panel>
        <div className="stack">
          <Panel title="Visits still open" action={<AlarmClock />}>
            <div className="report-rows">
              <p>
                Confirmed <b>{m.confirmed}</b>
              </p>
              <p>
                Of those, checked in <b>{m.checkedIn}</b>
              </p>
              <p>
                In consultation<b>{m.inProgress}</b>
              </p>
              <p>
                Open follow-ups<b>{m.openFollowUps}</b>
              </p>
              <p>
                Of those, unassigned<b>{m.unassigned}</b>
              </p>
            </div>
            <small>Open follow-ups use the requested date or the date of a missed visit.</small>
            <button className="link spaced" onClick={() => go('follow-ups')}>
              All follow-ups <ArrowRight />
            </button>
          </Panel>
          <Panel title="Sandbox payments">
            <div className="report-rows">
              <p>
                Received <b>{money(m.paid)}</b>
              </p>
              <p>
                Refunded <b>{money(m.refunded)}</b>
              </p>
              <p>
                Net <b>{money(m.net)}</b>
              </p>
            </div>
            <small>Based on receipt and refund dates, which can differ from the visit date.</small>
            <button className="link spaced" onClick={() => go('billing')}>
              All payment activity <ArrowRight />
            </button>
          </Panel>
        </div>
      </div>
      <details className="panel spaced">
        <summary>How these numbers work</summary>
        <div className="stack spaced">
          <p>
            Booked visits include confirmed, in-progress, completed and explicitly missed visits on the
            selected dates. Holds, expiries and cancellations stay outside this total.
          </p>
          <p>
            Mean wait counts minutes from check-in until the doctor starts the consultation. It includes
            only valid pairs, including sandbox visits started early. Missed visit rate divides marked
            absences by all completed and missed visits.
          </p>
          <p>
            An em dash means there is no eligible sample. The CSV contains daily aggregates in rupees and
            minutes. Patient names, identifiers, notes and messages are excluded.
          </p>
        </div>
      </details>
    </>
  );
}

export function Reports() {
  const { me } = useClinic();
  const admin = me.role === 'admin';
  const { data: people } = useData<AdminData>('/admin', 30000, admin);
  const selected = new URLSearchParams(location.search).get('date');
  const day = selected && /^\d{4}-\d{2}-\d{2}$/.test(selected) ? selected : '';
  const [range, apply] = useState({ from: day || today(-6), to: day || today(), doctor: '' });
  const [form, setForm] = useState(range);
  const changed = range.from !== form.from || range.to !== form.to || range.doctor !== form.doctor;
  const params = new URLSearchParams({ from: range.from, to: range.to });
  if (range.doctor) params.set('doctorId', range.doctor);
  const { data, error, isLoading } = useData<Report>('/reports?' + params.toString(), 15000);
  return (
    <>
      <Heading
        title={admin ? 'Clinic reports' : 'Practice reports'}
        sub="Attendance, wait times and sandbox payments"
      >
        <button
          className="secondary"
          disabled={!data || changed || !!error}
          onClick={() => data && csv(data)}
        >
          <Download />
          Export CSV
        </button>
      </Heading>
      <Panel className="report-options">
        <div className="tabs">
          {presets.map(([name, from, to]) => (
            <button
              key={name}
              aria-pressed={form.from === today(from) && form.to === today(to)}
              onClick={() => {
                const next = { ...form, from: today(from), to: today(to) };
                setForm(next);
                apply(next);
              }}
            >
              {name}
            </button>
          ))}
        </div>
        <form
          className="report-range"
          onSubmit={(e) => {
            e.preventDefault();
            apply(form);
          }}
        >
          <label>
            Report from
            <input
              type="date"
              required
              value={form.from}
              onChange={(e) => setForm({ ...form, from: e.target.value })}
            />
          </label>
          <label>
            Report to
            <input
              type="date"
              required
              min={form.from}
              value={form.to}
              onChange={(e) => setForm({ ...form, to: e.target.value })}
            />
          </label>
          {admin && (
            <label>
              Doctor
              <select
                aria-label="Report doctor"
                value={form.doctor}
                onChange={(e) => setForm({ ...form, doctor: e.target.value })}
              >
                <option value="">All doctors</option>
                {people?.users
                  .filter((u) => u.role === 'doctor')
                  .map((u) => (
                    <option value={u.id} key={u.id}>
                      Dr. {u.name}
                    </option>
                  ))}
              </select>
            </label>
          )}
          <button type="submit" className="primary">
            Apply dates
          </button>
        </form>
      </Panel>
      <Problem error={error?.message} />
      {isLoading && <p role="status">Preparing report…</p>}
      {changed ? (
        <p className="hint">Apply dates to refresh the report.</p>
      ) : (
        data && <ReportBody report={data} doctor={range.doctor} />
      )}
    </>
  );
}
