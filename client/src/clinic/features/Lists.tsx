import { useState } from 'react';
import {
  ArrowUpRight,
  Bell,
  Check,
  ChevronRight,
  Download,
  MessagesSquare,
  Pill,
  SendHorizontal,
  Sparkles,
} from 'lucide-react';
import { api, appointment, stamp, title, upcoming, useAction, useClinic, when } from '../api';
import { Empty, Heading, Panel, Problem, VisitList } from '../ui';
import type { Visit, Signed } from '../types';
import { download } from './Documents';

export function Appointments() {
  const { me, visits, go } = useClinic();
  const [filter, setFilter] = useState('All');
  const [q, setQ] = useState('');
  const rows =
    filter === 'Upcoming'
      ? upcoming(visits)
      : filter === 'All'
        ? visits
        : visits.filter((v) => title(v.status) === filter);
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
export function Record({ v, record: r }: { v: Visit; record: Signed }) {
  const { run, error, busy } = useAction();
  return (
    <div className="stack record">
      <small>
        Signed by Dr. {r.signedBy} · {stamp(r.signedAt)} · Revision {r.revision}
      </small>
      <p className="prose">{r.summary}</p>
      <div>
        <h3>Instructions</h3>
        <p className="prose">{r.instructions}</p>
      </div>
      {r.medicines.length > 0 && (
        <div>
          <h3>Prescription</h3>
          {r.medicines.map((m, i) => (
            <div className="item" key={i}>
              <Pill />
              <div className="grow">
                <b>{m.name}</b>
                <p>{m.instructions}</p>
                <small>
                  {m.times.join(' · ')} IST · {m.days} days from {when(m.start)}
                </small>
              </div>
            </div>
          ))}
        </div>
      )}
      {r.followUp && <p>Follow-up requested for {when(r.followUp)}</p>}
      <button className="secondary" disabled={busy} onClick={() => run(() => download(v, r))}>
        <Download />
        Download PDF
      </button>
      <Problem error={error} />
    </div>
  );
}
export function Records() {
  const { visits, me, open } = useClinic();
  const signed = visits.filter((v) => v.records?.length);
  return (
    <>
      <Heading
        title={me.role === 'patient' ? 'My records' : 'Clinical records'}
        sub="Consultation summaries and prescriptions"
      />
      {me.role === 'doctor' && (
        <Panel title="Drafts">
          <VisitList rows={visits.filter((v) => v.draft)} empty="No unsigned drafts" />
        </Panel>
      )}
      <div className="cards">
        {signed.map((v) => (
          <Panel
            key={v.id}
            title={me.role === 'doctor' ? v.patient.name : 'Dr. ' + v.doctor.name}
            action={
              <button className="link" onClick={() => open(v)}>
                Visit <ArrowUpRight />
              </button>
            }
          >
            <Record v={v} record={v.records!.at(-1)!} />
          </Panel>
        ))}
      </div>
      {!signed.length && (
        <Panel>
          <Empty title="No signed records yet" />
        </Panel>
      )}
    </>
  );
}
export function Alerts() {
  const { alerts, go } = useClinic();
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
        <Problem error={error} />
        {alerts.length === 0 && <Empty icon={Bell} title="You're all caught up" />}
        {alerts.map((a) => (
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
type Reply = { text: string; sources: { id: string; label: string }[] };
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
      'My receipts',
      'How much did I pay?',
    ],
    doctor: [
      'My patient queue',
      'Appointments tomorrow',
      'Unsigned drafts',
      'Follow-ups due',
      'Payment activity',
    ],
    admin: [
      'Clinic overview',
      'Unresolved payments',
      'Cancelled appointments',
      'Upcoming appointments',
      'Follow-up requests',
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
