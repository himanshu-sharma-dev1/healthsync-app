import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  ArrowUpRight,
  Bell,
  Check,
  ChevronRight,
  MessagesSquare,
  SendHorizontal,
  Sparkles,
} from 'lucide-react';
import { api, appointment, stamp, title, upcoming, useAction, useClinic, when } from '../api';
import { Empty, Heading, Panel, Problem, VisitList } from '../ui';
import type { Visit } from '../types';

export function Appointments() {
  const [params, setParams] = useSearchParams();
  const { me, visits, go } = useClinic();
  const [filter, setFilter] = useState('All');
  const [q, setQ] = useState('');
  const date = params.get('date') || '';
  const doctor = params.get('doctor') || '';
  const scope = visits.filter((v) => (!date || v.date === date) && (!doctor || v.doctor.id === doctor));
  const doctors = new Map(visits.map((v) => [v.doctor.id, v.doctor.name]));
  const choose = (field: string, value: string) => {
    const next = new URLSearchParams(params);
    if (value) next.set(field, value);
    else next.delete(field);
    setParams(next);
  };
  const rows =
    filter === 'Upcoming'
      ? upcoming(scope)
      : filter === 'All'
        ? scope
        : scope.filter((v) => title(v.status) === filter);
  return (
    <>
      <Heading title="Appointments" sub="All times in India Standard Time.">
        {me.role === 'patient' && (
          <button className="primary" onClick={() => go('book')}>
            Book appointment
          </button>
        )}
      </Heading>
      <Panel>
        <div className="toolbar">
          <div className="tabs">
            {['All', 'Upcoming', 'Completed', 'Missed', 'Cancelled'].map((t) => (
              <button key={t} aria-pressed={filter === t} onClick={() => setFilter(t)}>
                {t}
              </button>
            ))}
          </div>
          <input
            type="search"
            aria-label="Search appointments"
            placeholder="Search visits"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        </div>
        <div className="wrap report-filters">
          <input
            type="date"
            aria-label="Appointment date"
            value={date}
            onChange={(e) => choose('date', e.target.value)}
          />
          {me.role === 'admin' && (
            <select
              aria-label="Appointment doctor"
              value={doctor}
              onChange={(e) => choose('doctor', e.target.value)}
            >
              <option value="">All doctors</option>
              {[...doctors].map(([id, name]) => (
                <option key={id} value={id}>
                  Dr. {name}
                </option>
              ))}
            </select>
          )}
          {(date || doctor || q || filter !== 'All') && (
            <button
              className="link"
              onClick={() => {
                setParams({});
                setFilter('All');
                setQ('');
              }}
            >
              Clear filters
            </button>
          )}
        </div>
        <VisitList
          rows={rows.filter((v) =>
            [v.doctor.name, v.patient.name, v.date, v.specialty, v.paymentStatus]
              .join(' ')
              .toLowerCase()
              .includes(q.toLowerCase()),
          )}
        />
      </Panel>
    </>
  );
}
export function Alerts() {
  const { alerts, go } = useClinic();
  const [filter, select] = useState('All');
  const visible = alerts.filter(
    (a) =>
      filter === 'All' ||
      (filter === 'Unread' && !a.read) ||
      (filter === 'Messages' && a.kind === 'message') ||
      (filter === 'Reminders' && ['medicine', 'follow-up', 'appointment-reminder'].includes(a.kind)),
  );
  const { run, error, busy } = useAction();
  const mark = (ids: string[]) => api('/notifications/read', { ids });
  return (
    <>
      <Heading title="Notifications" sub="Activity and reminders in this clinic.">
        <button
          className="secondary"
          disabled={busy || !alerts.some((a) => !a.read)}
          onClick={() => run(() => mark(alerts.map((a) => a.id)))}
        >
          <Check />
          Mark all read
        </button>
      </Heading>
      <Panel>
        <div className="tabs inbox-tabs">
          {['All', 'Unread', 'Messages', 'Reminders'].map((name) => (
            <button key={name} aria-pressed={filter === name} onClick={() => select(name)}>
              {name}
              {name === 'Unread' ? ' · ' + alerts.filter((a) => !a.read).length : ''}
            </button>
          ))}
        </div>
        <Problem error={error} />
        {visible.length === 0 && (
          <Empty
            icon={Bell}
            title={
              filter === 'All'
                ? "You're all caught up"
                : filter === 'Unread'
                  ? 'No unread notifications'
                  : 'No ' + filter.toLowerCase() + ' here yet'
            }
          />
        )}
        {visible.map((a) => (
          <button
            key={a.id}
            className="item"
            onClick={() =>
              run(async () => {
                await mark([a.id]);
                go(a.kind === 'medicine' ? 'medicines' : 'visit/' + a.visitId);
              })
            }
          >
            {!a.read && <i className="dot" />}
            <div className="grow">
              <b>{a.title}</b>
              <small>{a.body}</small>
            </div>
            <small>{stamp(a.at)}</small>
            <ChevronRight />
          </button>
        ))}
      </Panel>
    </>
  );
}
export function Thread({ v }: { v: Visit }) {
  const { me } = useClinic();
  const [body, setBody] = useState('');
  const { busy, error, run } = useAction();
  return (
    <Panel title="Visit messages">
      <div className="thread">
        {!v.messages?.length && <small>Share a message with the other participant in this visit.</small>}
        {v.messages?.map((m, i) => (
          <div key={i} className={me.role === m.sender ? 'own' : ''}>
            <small>
              {m.name} · {stamp(m.at)}
            </small>
            <p className="prose">{m.body}</p>
          </div>
        ))}
      </div>
      <form
        className="composer"
        onSubmit={(e) => {
          e.preventDefault();
          run(async () => {
            await api(appointment(v.id, 'messages'), { body });
            setBody('');
          });
        }}
      >
        <input
          required
          maxLength={1500}
          value={body}
          onChange={(e) => setBody(e.target.value)}
          aria-label="Visit message"
          placeholder="Write a message"
        />
        <button className="primary" aria-label="Send message" disabled={!body.trim() || busy}>
          <SendHorizontal />
        </button>
      </form>
      <Problem error={error} />
    </Panel>
  );
}
export function Messages() {
  const { visits, open } = useClinic();
  const rows = visits.filter((v) => ['confirmed', 'in-progress', 'completed'].includes(v.status));
  return (
    <>
      <Heading title="Messages" sub="Conversations are linked to individual appointments." />
      <Panel>
        {!rows.length && <Empty title="No confirmed visits" icon={MessagesSquare} />}
        {rows.map((v) => (
          <button key={v.id} className="item" onClick={() => open(v)}>
            <div className="grow">
              <b>
                {v.patient.name} · Dr. {v.doctor.name}
              </b>
              <small>{v.messages?.at(-1)?.body || 'Start a conversation'}</small>
            </div>
            <small>{when(v.date)}</small>
            <ChevronRight />
          </button>
        ))}
      </Panel>
    </>
  );
}
const guides = {
  reports: 'View report',
  book: 'Find a doctor',
  profile: 'Reminder preferences',
  appointments: 'Open appointments',
};
type Reply = {
  text: string;
  quote?: string;
  date?: string;
  destination?: keyof typeof guides;
  sources: { id: string; label: string }[];
};
export function Assistant() {
  const { me, go } = useClinic();
  const [question, setQuestion] = useState('');
  const [replies, setReplies] = useState<{ question: string; answer: Reply }[]>([]);
  const { busy, error, run } = useAction();
  const examples = {
    patient: [
      'My next appointment',
      'Medication reminders',
      'Last prescription',
      'My latest instructions',
      'How do I book an appointment?',
      'How do I join a video call?',
      'My receipts',
      'How much did I pay?',
    ],
    doctor: [
      'My patient queue',
      'Appointments tomorrow',
      'Unsigned drafts',
      'Follow-ups due',
      'Payment activity',
      'Wait times and no-shows today',
    ],
    admin: [
      'Clinic overview',
      'Unresolved payments',
      'Cancelled appointments',
      'Upcoming appointments',
      'Follow-up requests',
      'Wait times and no-shows today',
    ],
  };
  const ask = (message: string) =>
    run(async () => {
      const answer = await api<Reply>('/ai/chat', { message });
      setReplies((prev) => [{ question: message, answer }, ...prev]);
      setQuestion('');
    });
  return (
    <>
      <Heading title="Clinic assistant" sub="Local record search · Read only" />
      <Panel className="assistant">
        <span className="tile">
          <Sparkles />
        </span>
        <h2>What would you like to check?</h2>
        <p>
          Find visits and open work in your workspace. This assistant can’t diagnose, prescribe or change
          records.
        </p>
        <form
          className="composer"
          onSubmit={(e) => {
            e.preventDefault();
            ask(question);
          }}
        >
          <input
            aria-label="Ask a question"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            maxLength={500}
            placeholder="Ask about your clinic records"
          />
          <button className="primary" disabled={busy || !question.trim()} aria-label="Ask assistant">
            <SendHorizontal />
          </button>
        </form>
        <div className="wrap">
          {examples[me.role].map((t) => (
            <button className="secondary" key={t} disabled={busy} onClick={() => ask(t)}>
              {t}
            </button>
          ))}
        </div>
        <Problem error={error} />
      </Panel>
      {replies.map(({ question: q, answer }, i) => (
        <Panel key={i} title={q}>
          <p role="status">{answer.text}</p>
          {answer.quote && <blockquote className="follow-info prose">{answer.quote}</blockquote>}
          {answer.destination && (
            <button
              className="secondary spaced"
              onClick={() => go(answer.destination! + (answer.date ? '?date=' + answer.date : ''))}
            >
              {guides[answer.destination]}
              <ArrowUpRight />
            </button>
          )}
          {answer.sources.map((s) => (
            <button className="item" key={s.id} onClick={() => go('visit/' + s.id)}>
              {s.label}
              <ArrowUpRight />
            </button>
          ))}
        </Panel>
      ))}
    </>
  );
}
