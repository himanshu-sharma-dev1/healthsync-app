import { Coordination } from './Coordination';
import { Briefing } from './Briefing';
import { OpeningChoices, type Opening } from './OpeningAssistant';
import { useState, useRef, useLayoutEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  ArrowUpRight,
  SendHorizontal,
  Sparkles,
  MessageCircle,
  ListChecks,
  Users,
  Lightbulb,
  RefreshCw,
  X,
} from 'lucide-react';
import { api, useClinic, useData } from '../api';
import { Problem } from '../ui';
import './assistant.css';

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
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function run(task: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await task();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Please try again.');
    } finally {
      setBusy(false);
    }
  }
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
  const { data: memory, refetch: refreshContext } = useData<{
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

  const chat = examples[me.role].length > 0;
  const staff = ['doctor', 'admin'].includes(me.role);
  const [params] = useSearchParams();
  const [view, setView] = useState(!chat || params.has('focus') ? 'briefing' : 'chat');
  const [show, setShow] = useState(false);
  const [pending, setPending] = useState('');
  const thread = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const prompts = (hi ? hindiExamples : examples)[me.role];
  const latest = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const list = thread.current;
    if (!list || view !== 'chat' || show) return;
    const turn = latest.current;
    list.scrollTop = turn ? turn.offsetTop - 14 : list.scrollHeight;
  }, [pending, replies, view, show, memory?.topic]);
  const ask = (raw: string, typed = false) => {
    const message = raw.trim();
    if (busy || !message) return;
    setShow(false);
    if (typed) setQuestion('');
    run(async () => {
      if (
        staff &&
        /\b(needs? attention|unfinished work|open handoffs|outstanding care)\b/i.test(message) &&
        !/(today|tomorrow|last week|before|since)/i.test(message)
      ) {
        requestCheck({ day: /yesterday/i.test(message) ? 'yesterday' : 'all' });
        setView('coordination');
        return;
      }
      setPending(message);
      try {
        const answer = await api<Reply>('/ai/chat', { message });
        void refreshContext();
        setReplies((prev) => [...prev, { question: message, answer }].slice(-10));
      } catch (e) {
        if (typed) setQuestion((current) => current || message);
        throw e;
      } finally {
        setPending('');
      }
    });
  };
  function openChat() {
    setShow(false);
    setView('chat');
    requestAnimationFrame(() => input.current?.focus({ preventScroll: true }));
  }
  const label = hi ? 'सुझाव' : 'Suggestions';
  const empty = !pending && !replies.length;
  return (
    <section className="care-ai" data-view={view}>
      <header className="ai-head">
        <h1>
          <Sparkles />
          Clinic assistant
        </h1>
        {chat && (
          <div className="ai-pages" role="group" aria-label="Assistant views">
            <button aria-pressed={view === 'chat'} onClick={() => setView('chat')}>
              <MessageCircle />
              Chat
            </button>
            <button aria-pressed={view === 'briefing'} onClick={() => setView('briefing')}>
              <ListChecks />
              Briefing
            </button>
            {staff && (
              <button aria-pressed={view === 'coordination'} onClick={() => setView('coordination')}>
                <Users />
                Coordination
              </button>
            )}
          </div>
        )}
      </header>
      <div hidden={view !== 'briefing'}>
        <Briefing />
      </div>
      {staff && (
        <div hidden={view !== 'coordination'}>
          <Coordination request={coordination} onContinue={openChat} />
        </div>
      )}
      {chat && (
        <div hidden={view !== 'chat'} className="ai-chat">
          <div className="ai-tools">
            <small>{hi ? 'केवल पढ़ने के लिए' : 'Read-only chat'}</small>
            {(memory?.topic || replies.length > 0) && (
              <button
                className="link"
                disabled={busy}
                onClick={() =>
                  run(async () => {
                    await api('/ai/context', undefined, 'DELETE');
                    await refreshContext();
                    setReplies([]);
                    setShow(false);
                  })
                }
              >
                {hi ? 'संदर्भ मिटाएं' : 'Clear context'}
              </button>
            )}
            <button className="ai-language" onClick={() => setHi(!hi)}>
              {hi ? 'English' : 'हिन्दी'}
            </button>
          </div>
          <div
            className="ai-thread"
            ref={thread}
            hidden={show}
            role="log"
            aria-label="Conversation"
            tabIndex={0}
          >
            {empty && (
              <div className="ai-welcome">
                <span>
                  <Sparkles />
                </span>
                <h2>
                  {hi
                    ? 'आप क्या देखना चाहते हैं?'
                    : memory?.topic
                      ? 'Continue your conversation'
                      : 'What would you like to check?'}
                </h2>
                <p>
                  {hi
                    ? 'अपनी जानकारी देखें। डॉक्टर के निर्देश मूल भाषा में दिखेंगे।'
                    : 'Ask about your records or open work. This assistant cannot diagnose, prescribe or change records.'}
                </p>
                {!memory?.topic && (
                  <div className="ai-starters">
                    {prompts.slice(0, 3).map((t) => (
                      <button key={t} disabled={busy} onClick={() => ask(t)}>
                        {t}
                        <ArrowUpRight />
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
            {replies.map(({ question: q, answer }, i) => (
              <div className="ai-turn" key={i} ref={!pending && i === replies.length - 1 ? latest : null}>
                <p className="ai-question">{q}</p>
                <div className="ai-response">
                  <Sparkles />
                  <div>
                    <p role="status">{answer.text}</p>
                    {answer.quote && <blockquote className="follow-info prose">{answer.quote}</blockquote>}
                    {answer.openings && answer.date && (
                      <OpeningChoices
                        rows={answer.openings}
                        date={answer.date}
                        select={(doctor, time, date) =>
                          go('book?' + new URLSearchParams({ doctor, date, time }))
                        }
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
                  </div>
                </div>
              </div>
            ))}
            {pending && (
              <div className="ai-turn" ref={latest}>
                <p className="ai-question">{pending}</p>
                <div className="ai-response">
                  <Sparkles />
                  <p>{hi ? 'जानकारी देख रहे हैं…' : 'Checking records…'}</p>
                </div>
              </div>
            )}
          </div>
          {show && (
            <div className="ai-options" id="ai-options">
              <div className="split">
                <h2>{label}</h2>
                <button aria-label="Close suggestions" onClick={() => setShow(false)}>
                  <X />
                </button>
              </div>
              {prompts.map((t) => (
                <button key={t} disabled={busy} onClick={() => ask(t)}>
                  {t}
                  <ArrowUpRight />
                </button>
              ))}
            </div>
          )}
          <footer className="ai-compose">
            <Problem error={error} />
            {memory?.topic && !show && !pending && (
              <div className="chat-memory">
                <small title={hi ? '30 मिनट' : '30 minutes'}>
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
                </small>
                <div>
                  {followups.map((t, i) => (
                    <button key={t} aria-label={t} disabled={busy} onClick={() => ask(t)}>
                      {memory.dates && !hi ? ['Yesterday', 'Today', 'Tomorrow'][i] : t}
                    </button>
                  ))}
                  <button
                    aria-label={hi ? 'फिर से देखो' : 'Check again'}
                    title={hi ? 'फिर से देखो' : 'Check again'}
                    disabled={busy}
                    onClick={() => ask(hi ? 'फिर से देखो' : 'Check again')}
                  >
                    <RefreshCw size={15} />
                  </button>
                </div>
              </div>
            )}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                ask(question, true);
              }}
            >
              <button
                type="button"
                className="ai-suggest"
                aria-label={label}
                aria-expanded={show}
                title={label}
                disabled={busy}
                onClick={() => setShow(!show)}
              >
                <Lightbulb />
                <span>{label}</span>
              </button>
              <input
                id="assistant-question"
                ref={input}
                aria-label={hi ? 'सवाल पूछें' : 'Ask a question'}
                value={question}
                onFocus={() => setShow(false)}
                onChange={(e) => setQuestion(e.target.value)}
                maxLength={500}
                placeholder={hi ? 'अपना सवाल लिखें' : 'Ask about your records…'}
              />
              <button
                className="primary"
                disabled={busy || !question.trim()}
                aria-label={hi ? 'पूछें' : 'Ask assistant'}
              >
                <SendHorizontal />
              </button>
            </form>
          </footer>
        </div>
      )}
    </section>
  );
}
