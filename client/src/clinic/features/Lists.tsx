import { Coordination } from './Coordination';
import { Briefing } from './Briefing';
import { OpeningChoices, type Opening } from './OpeningAssistant';
import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ArrowUpRight, Bell, Check, ChevronRight, SendHorizontal, Sparkles } from 'lucide-react';
import { api, notificationTarget, stamp, title, upcoming, useAction, useClinic, useData } from '../api';
import { Empty, Heading, Panel, Problem, VisitList } from '../ui';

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
                go(notificationTarget(a));
              })
            }
          >
            {!a.read && <i className="dot" />}
            <div className="grow">
              <b>{a.title}</b>
              <small>
                {a.body}
                {a.scheduledAt ? ' · ' + stamp(a.scheduledAt) + ' IST' : ''}
              </small>
            </div>
            <small>{stamp(a.at)}</small>
            <ChevronRight />
          </button>
        ))}
      </Panel>
    </>
  );
}
const guides = {
  reports: 'View report',
  start: 'Start a visit',
  labwork: 'Open lab tests',
  handoffs: 'Open prescription pickup',
  book: 'Find a doctor',
  profile: 'Reminder preferences',
  appointments: 'Open appointments',
};
type Reply = {
  topic: string;
  text: string;
  quote?: string;
  openings?: Opening[];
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
    lab: [],
    pharmacy: [],
    patient: [
      'What changed since my previous visit?',
      'My next appointment',
      'Who has openings tomorrow afternoon?',
      'How do I prepare my visit note?',
      'My lab results',
      'Prescription pickup',
      'Medication reminders',
      'Which medicines did I mark as taken today?',
      'When is my next follow-up?',
      'Last prescription',
      'My latest instructions',
      'How do I book an appointment?',
      'How do I join a video call?',
      'Which conversations need a reply?',
      'My receipts',
      'How much did I pay?',
    ],
    doctor: [
      'Why were follow-ups missed this week?',
      'My patient queue',
      'Reports waiting for my review',
      'Pharmacy handoffs',
      'Which conversations need a reply?',
      'Appointments tomorrow',
      'Unsigned drafts',
      'Follow-ups due',
      'Payment activity',
      'Wait times and no-shows today',
    ],
    admin: [
      'Why were follow-ups missed this week?',
      'Clinic overview',
      'Lab handoffs',
      'Pharmacy handoffs',
      'Unresolved payments',
      'Cancelled appointments',
      'Upcoming appointments',
      'Follow-up requests',
      'Wait times and no-shows today',
    ],
  };
  const [hi, setHi] = useState(false);
  const { data: memory } = useData<{
    topic?: string;
    label: string;
    hi: string;
    day?: string;
    dates: boolean;
  }>('/ai/context', 60000, examples[me.role].length > 0);
  const hindiExamples = {
    patient: [
      'मेरी अगली अपॉइंटमेंट कब है?',
      'आज की अपॉइंटमेंट',
      'मेरे फॉलो-अप',
      'डॉक्टर के निर्देश',
      'आज ली गई दवाएं',
      'आज छूटी दवाएं',
      'दवा के रिमाइंडर',
      'किन संदेशों का जवाब देना है?',
    ],
    doctor: [
      'इस हफ्ते कितने फॉलो-अप छूटे?',
      'आज की अपॉइंटमेंट',
      'आने वाले कल की अपॉइंटमेंट',
      'कौन से फॉलो-अप बाकी हैं?',
      'अधूरे नोट',
      'अनुत्तरित संदेश',
    ],
    admin: [
      'इस हफ्ते कितने फॉलो-अप छूटे?',
      'आज की विज़िट',
      'आज की अपॉइंटमेंट',
      'आने वाले कल की अपॉइंटमेंट',
      'रद्द अपॉइंटमेंट',
      'कौन से फॉलो-अप बाकी हैं?',
    ],
    lab: [],
    pharmacy: [],
  };
  const followups =
    memory?.topic === 'attendance'
      ? hi
        ? ['सिर्फ छूटे हुए दिखाओ', 'पिछले सात दिन']
        : ['Show only missed visits', 'Previous seven days']
      : memory?.topic === 'case'
        ? hi
          ? ['इसकी जिम्मेदारी किसकी है?', 'क्या फॉलो-अप बुक है?']
          : ['Who owns this case?', 'Is it booked?']
        : memory?.dates
          ? hi
            ? ['बीता कल', 'आज', 'आने वाला कल']
            : ['And yesterday?', 'What about today?', 'And tomorrow?']
          : [];
  const [coordination, requestCheck] = useState<{ day: string }>();
  const ask = (message: string) =>
    run(async () => {
      if (
        ['doctor', 'admin'].includes(me.role) &&
        /\b(needs? attention|unfinished work|open handoffs|outstanding care)\b/i.test(message) &&
        !/(today|tomorrow|last week|before|since)/i.test(message)
      ) {
        requestCheck({ day: /yesterday/i.test(message) ? 'yesterday' : 'all' });
        setQuestion('');
        return;
      }
      const answer = await api<Reply>('/ai/chat', { message });
      setReplies((prev) => [{ question: message, answer }, ...prev].slice(0, 10));
      setQuestion('');
    });
  return (
    <>
      <Heading title="Clinic assistant" sub="Read-only checks with links to your records." />
      <Briefing />
      <Coordination request={coordination} />
      {examples[me.role].length > 0 && (
        <Panel className="assistant">
          <span className="tile">
            <Sparkles />
          </span>
          <div className="split">
            <h2>{hi ? 'आप क्या देखना चाहते हैं?' : 'What would you like to check?'}</h2>
            <button className="secondary" onClick={() => setHi(!hi)}>
              {hi ? 'English' : 'हिन्दी'}
            </button>
          </div>
          <p>
            {hi
              ? 'अपनी जानकारी देखने के लिए नीचे दिए प्रश्न चुनें। डॉक्टर के निर्देश मूल भाषा में दिखेंगे।'
              : 'Find visits and open work. This assistant cannot diagnose, prescribe or change records.'}
          </p>
          {memory?.topic && (
            <div className="chat-memory" aria-live="polite">
              <small>{hi ? 'इस सत्र में याद रखा गया विषय · 30 मिनट' : 'Current context · 30 minutes'}</small>
              <b>
                {hi ? memory.hi : memory.label}
                {memory.day
                  ? ' · ' +
                    (hi
                      ? (
                          { today: 'आज', yesterday: 'बीता कल', tomorrow: 'आने वाला कल' } as Record<
                            string,
                            string
                          >
                        )[memory.day]
                      : memory.day)
                  : ''}
              </b>
              <div className="wrap">
                {[...followups, hi ? 'फिर से देखो' : 'Check again'].map((t) => (
                  <button key={t} className="link" disabled={busy} onClick={() => ask(t)}>
                    {t}
                  </button>
                ))}
              </div>
            </div>
          )}
          {(memory?.topic || replies.length > 0) && (
            <button
              className="link"
              disabled={busy}
              onClick={() =>
                run(async () => {
                  await api('/ai/context', undefined, 'DELETE');
                  setReplies([]);
                  setQuestion('');
                })
              }
            >
              {hi ? 'संदर्भ मिटाएं' : 'Clear context'}
            </button>
          )}
          <form
            className="composer"
            onSubmit={(e) => {
              e.preventDefault();
              ask(question);
            }}
          >
            <input
              id="assistant-question"
              aria-label={hi ? 'सवाल पूछें' : 'Ask a question'}
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              maxLength={500}
              placeholder={hi ? 'जैसे, आज की अपॉइंटमेंट' : 'Ask about your clinic records'}
            />
            <button
              className="primary"
              disabled={busy || !question.trim()}
              aria-label={hi ? 'पूछें' : 'Ask assistant'}
            >
              <SendHorizontal />
            </button>
          </form>
          <div className="wrap">
            {(hi ? hindiExamples : examples)[me.role].map((t) => (
              <button className="secondary" key={t} disabled={busy} onClick={() => ask(t)}>
                {t}
              </button>
            ))}
          </div>
          <Problem error={error} />
        </Panel>
      )}
      {replies.map(({ question: q, answer }, i) => (
        <Panel key={i} title={q}>
          <p role="status">{answer.text}</p>
          {answer.quote && <blockquote className="follow-info prose">{answer.quote}</blockquote>}
          {answer.openings && answer.date && (
            <OpeningChoices
              rows={answer.openings}
              date={answer.date}
              select={(doctor, time, date) => go('book?' + new URLSearchParams({ doctor, date, time }))}
            />
          )}
          {answer.destination && (
            <button
              className="secondary spaced"
              onClick={() =>
                go(
                  answer.destination === 'labwork'
                    ? 'care?view=labs'
                    : answer.destination === 'handoffs'
                      ? 'care?view=pharmacy'
                      : answer.destination! + (answer.date ? '?date=' + answer.date : ''),
                )
              }
            >
              {guides[answer.destination]}
              <ArrowUpRight />
            </button>
          )}
          {answer.sources.map((s) => (
            <button
              className="item"
              key={s.id}
              onClick={() =>
                go(
                  (answer.topic === 'medicines'
                    ? 'medicines?entry='
                    : answer.topic === 'pickup'
                      ? 'care?view=pharmacy&item='
                      : answer.topic === 'labs'
                        ? 'care?view=labs&item='
                        : answer.topic === 'replies'
                          ? 'messages?visit='
                          : 'visit/') + s.id,
                )
              }
            >
              {s.label}
              <ArrowUpRight />
            </button>
          ))}
        </Panel>
      ))}
    </>
  );
}
