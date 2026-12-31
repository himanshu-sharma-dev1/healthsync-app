import { AnswerTools } from './AnswerTools';
import { Coordination } from './Coordination';
import { Briefing } from './Briefing';
import { OpeningChoices, type Opening } from './OpeningAssistant';
import { useState, useRef, useLayoutEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  ArrowUpRight,
  ArrowUp,
  CalendarDays,
  ClipboardList,
  MessagesSquare,
  SquarePen,
  Sparkles,
  MessageCircle,
  ListChecks,
  Users,
  Lightbulb,
  RefreshCw,
  X,
} from 'lucide-react';
import { api, useClinic, useData } from '../api';
import { useQueryClient } from '@tanstack/react-query';
import { ChatHistory, type Recent } from './ChatHistory';
import { Execution, type TraceEntry } from './BriefingDetails';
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
  engine?: string;
  fallback?: boolean;
  trace?: TraceEntry[];
  threadId?: string;
  at?: string;
  sources: { id: string; label: string; path?: string }[];
};
export function Assistant() {
  const { me, go, config, visits } = useClinic();
  const [params, setParams] = useSearchParams();
  const client = useQueryClient();
  const [selectedCase, setSelectedCase] = useState(false);
  const chatParam = params.get('chat') || '';
  const current = /^[a-f0-9]{24}$/.test(chatParam) ? chatParam : '';
  const chatId = current || (selectedCase ? 'case' : 'new');
  const staff = me.role === 'doctor' || me.role === 'admin';
  const chat = staff || me.role === 'patient';
  const gemini = staff && config.sandbox && me.demo && config.agentPlanner;
  const [planner, setPlanner] = useState(false);
  const history = useData<Recent[]>('/ai/threads', 0, chat);
  const saved = useData<{ turns: { question: string; answer: Reply; at: string }[] }>(
    '/ai/threads/' + current,
    0,
    chat && !!current,
  );
  const replies = current && !saved.error ? (saved.data?.turns ?? []) : [];
  const contextPath = '/ai/context' + (current ? '?thread=' + encodeURIComponent(current) : '');
  const drafts = useRef(new Map<string, string>());
  const [question, setQuestion] = useState('');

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
      'Unresolved payments',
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
  const { data: savedContext, refetch: refreshContext } = useData<{
    topic?: string;
    label: string;
    hi: string;
    day?: string;
    dates: boolean;
  }>(contextPath, 60000, chat && Boolean(current || selectedCase));
  const memory = current || selectedCase ? savedContext : undefined;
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

  const [view, setView] = useState(!chat || params.has('focus') ? 'briefing' : 'chat');
  const [show, setShow] = useState(false);
  const [query, filterPrompts] = useState('');
  const composer = useRef<HTMLInputElement>(null);
  const matches = (hi ? hindiExamples : examples)[me.role].filter((t) =>
    t.toLowerCase().includes(query.trim().toLowerCase()),
  );
  const [pending, setPending] = useState('');
  const thread = useRef<HTMLDivElement>(null);

  const prompts = (hi ? hindiExamples : examples)[me.role];
  const latest = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const list = thread.current;
    if (!list || view !== 'chat' || show) return;
    const turn = latest.current;
    list.scrollTop = turn ? turn.offsetTop - 14 : list.scrollHeight;
  }, [pending, replies, view, show, memory?.topic]);
  const ask = (raw: string, typed = false, focus?: string) => {
    const message = raw.trim();
    if (busy || !message || (current && !saved.data)) return;
    setPlanner(false);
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
        const answer = focus
          ? await api<Reply>('/agent/briefing', { mode: 'examples', focus, thread: chatId })
          : await api<Reply>('/ai/chat', { message, thread: chatId });
        const id = answer.threadId!;
        client.setQueryData(['/ai/threads/' + id], {
          turns: [...replies, { question: message, answer, at: answer.at }].slice(-30),
        });
        if (!current) {
          setParams({ chat: id }, { replace: true });
          setSelectedCase(false);
          drafts.current.delete(chatId);
        } else void refreshContext();
        void history.refetch();
        if (focus) void client.invalidateQueries({ queryKey: ['/agent/runs'] });
      } catch (e) {
        if (typed) setQuestion((current) => current || message);
        throw e;
      } finally {
        setPending('');
      }
    });
  };
  function openChat(id = 'case') {
    if (id === 'new' && chatId === 'new') {
      setQuestion('');
      setView('chat');
      setShow(false);
      setPlanner(false);
      setError('');
      return;
    }
    drafts.current.set(chatId, question);
    if (id === 'case') void refreshCase();
    setSelectedCase(id === 'case');
    setParams(id === 'new' || id === 'case' ? {} : { chat: id }, { replace: true });
    setQuestion(drafts.current.get(id) || '');
    setError('');
    setShow(false);
    setPlanner(false);
    setView('chat');
  }
  async function refreshCase() {
    await client.invalidateQueries({ queryKey: ['/ai/context'] });
  }
  function remove(id: string) {
    run(async () => {
      await api('/ai/threads/' + id, undefined, 'DELETE');
      if (id === current) openChat('new');
      drafts.current.delete(id);
      client.removeQueries({ queryKey: ['/ai/threads/' + id] });
      await history.refetch();
    });
  }
  const scheduled = visits.some(
    (v) => ['confirmed', 'reserved'].includes(v.status) && Date.parse(v.start) > Date.now(),
  );
  const needsReply = visits.some((v) => v.messages?.length && v.messages.at(-1)?.sender !== me.role);
  const due = visits.some((v) => v.followUp?.status === 'due');
  const starters = hi
    ? prompts.slice(0, 3)
    : me.role === 'patient'
      ? [
          scheduled ? 'My next appointment' : 'Who has openings tomorrow afternoon?',
          visits.some((v) => v.records?.length)
            ? 'My latest instructions'
            : 'How do I prepare my visit note?',
          due
            ? 'When is my next follow-up?'
            : visits.some((v) => v.doses?.length)
              ? 'Which medicines did I mark as taken today?'
              : needsReply
                ? 'Which conversations need a reply?'
                : 'How do I book an appointment?',
        ]
      : me.role === 'doctor'
        ? [
            'My patient queue',
            visits.some((v) => v.draft) ? 'Unsigned drafts' : 'Reports waiting for my review',
            needsReply ? 'Which conversations need a reply?' : 'Follow-ups due',
          ]
        : [
            'Clinic overview',
            visits.some((v) => v.paymentStatus === 'pending' || v.paymentStatus === 'review')
              ? 'Unresolved payments'
              : 'Wait times and no-shows today',
            due ? 'Follow-up requests' : 'Why were follow-ups missed this week?',
          ];
  const name = me.name.replace(/^Dr\.?\s+/, '').split(' ')[0];
  const greeting = hi
    ? 'आप क्या देखना चाहते हैं?'
    : me.role === 'doctor'
      ? 'Where should we start, Dr. ' + name + '?'
      : me.role === 'admin'
        ? 'What needs attention today?'
        : 'How can I help, ' + name + '?';
  const focusOptions = [
    ['shift', 'Summarize the sample shift'],
    ['outstanding', 'Prioritize outstanding sample work'],
    ['handoffs', 'Check sample handoffs'],
  ];
  const label = hi ? 'सुझाव' : 'Suggestions';
  const latestAnswer = replies.at(-1)?.answer;
  const related =
    hi || !latestAnswer || me.role !== 'patient'
      ? []
      : latestAnswer.topic === 'upcoming' && !latestAnswer.sources.length
        ? ['Who has openings tomorrow afternoon?']
        : latestAnswer.topic === 'billing'
          ? ['My receipts', 'Unresolved payments'].filter((t) => t !== replies.at(-1)?.question)
          : latestAnswer.topic === 'instructions' || latestAnswer.topic === 'records'
            ? ['Medication reminders', 'When is my next follow-up?']
            : latestAnswer.topic === 'medicines'
              ? ['My latest instructions']
              : [];
  const empty = !pending && !replies.length && !current;
  return (
    <section className={'care-ai ' + (chat ? 'with-history' : '')} data-view={view}>
      {chat && (
        <ChatHistory
          items={history.data ?? []}
          failed={!!history.error}
          active={current}
          busy={busy}
          onOpen={openChat}
          onDelete={remove}
        />
      )}
      <div className="ai-main">
        <header className="ai-head">
          <h1>
            {me.role === 'patient'
              ? 'Care assistant'
              : me.role === 'doctor'
                ? 'Clinical assistant'
                : me.role === 'lab'
                  ? 'Lab assistant'
                  : me.role === 'pharmacy'
                    ? 'Pharmacy assistant'
                    : 'Clinic assistant'}
          </h1>
          {chat && (
            <>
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
              <button className="ai-language" onClick={() => setHi(!hi)}>
                {hi ? 'English' : 'हिन्दी'}
              </button>
              <button
                className="mobile-new"
                aria-label="New chat"
                disabled={busy}
                onClick={() => openChat('new')}
              >
                <SquarePen />
              </button>
            </>
          )}
        </header>
        <div className="ai-toolbox" hidden={view !== 'briefing'}>
          <Briefing />
        </div>
        {staff && (
          <div className="ai-toolbox" hidden={view !== 'coordination'}>
            <Coordination request={coordination} onContinue={openChat} />
          </div>
        )}
        {chat && (
          <div hidden={view !== 'chat'} className="ai-chat" data-empty={empty && !show && !planner}>
            {empty && !show && !planner && (
              <div className="ai-welcome">
                <svg className="pulse" viewBox="0 0 142 50" aria-hidden="true">
                  <path
                    d="M2 27H39L46 15L54 35L66 3L77 46L87 21L93 27H139"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="3"
                    strokeLinejoin="round"
                    strokeLinecap="round"
                  />
                  <circle cx="138" cy="27" r="4" fill="currentColor" />
                </svg>
                <h2>{selectedCase ? memory?.label || 'Selected visit' : greeting}</h2>
              </div>
            )}
            <div
              className="ai-thread"
              ref={thread}
              hidden={show || planner || empty}
              role="log"
              aria-label="Conversation"
              tabIndex={0}
            >
              {saved.error && current && (
                <Problem error="Chat unavailable. Choose a recent conversation or start a new chat." />
              )}
              {current && saved.isLoading && <p>Opening conversation…</p>}
              {replies.map(({ question: q, answer, at }, i) => (
                <div className="ai-turn" key={at} ref={!pending && i === replies.length - 1 ? latest : null}>
                  <p className="ai-question">{q}</p>
                  <div className="ai-response">
                    <Sparkles />
                    <div>
                      <small className="turn-meta">
                        {answer.engine
                          ? (answer.fallback
                              ? 'Local fallback · Gemini unavailable'
                              : 'Gemini 3.5 Flash-Lite') + ' · Fictional samples'
                          : 'Local assistant'}{' '}
                        ·{' '}
                        {new Date(at).toLocaleString('en-IN', {
                          month: 'short',
                          day: 'numeric',
                          hour: 'numeric',
                          minute: '2-digit',
                          timeZone: 'Asia/Kolkata',
                        })}{' '}
                        IST
                      </small>
                      <p role="status">{answer.text}</p>
                      {answer.trace && <Execution trace={answer.trace} />}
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
                      <div className="ai-evidence">
                        {answer.sources.map((s) => (
                          <button
                            className="item"
                            key={s.id}
                            onClick={() =>
                              go(
                                s.path ||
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
                      <AnswerTools
                        text={[answer.text, answer.quote].filter(Boolean).join('\n')}
                        topic={answer.topic}
                        hi={hi}
                        busy={busy}
                        edit={
                          answer.engine
                            ? undefined
                            : () => {
                                if (
                                  question.trim() &&
                                  question !== q &&
                                  !window.confirm(hi ? 'मौजूदा सवाल बदलें?' : 'Replace the current draft?')
                                )
                                  return;
                                setQuestion(q);
                                composer.current?.focus();
                              }
                        }
                        repeat={
                          i !== replies.length - 1 || (answer.engine && !gemini)
                            ? undefined
                            : () => {
                                const focus = focusOptions.find(([, text]) => text === q)?.[0];
                                if (!answer.engine || focus) ask(q, false, answer.engine ? focus : undefined);
                              }
                        }
                      />
                    </div>
                  </div>
                </div>
              ))}
              {!pending && related.length > 0 && (
                <div className="related-prompts">
                  {related.map((q) => (
                    <button key={q} disabled={busy} onClick={() => ask(q)}>
                      {q}
                      <ArrowUpRight />
                    </button>
                  ))}
                </div>
              )}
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
            {planner && (
              <div className="ai-options">
                <div className="split">
                  <h2>Gemini 3.5 Flash-Lite</h2>
                  <button onClick={() => setPlanner(false)} aria-label="Close Gemini">
                    <X />
                  </button>
                </div>
                <p>
                  For adult staff using fictional cases. Only queue names, role, focus and counts go to
                  Google. Your messages and records stay here.
                </p>
                {focusOptions.map(([key, text]) => (
                  <button key={key} onClick={() => ask(text, false, key)}>
                    {text}
                    <ArrowUpRight />
                  </button>
                ))}
              </div>
            )}
            {show && (
              <div className="ai-options" id="ai-options">
                <div className="split">
                  <h2>{label}</h2>
                  <button aria-label="Close suggestions" onClick={() => setShow(false)}>
                    <X />
                  </button>
                </div>
                <input
                  type="search"
                  aria-label={hi ? 'सुझाव खोजें' : 'Filter suggestions'}
                  placeholder={hi ? 'सुझाव खोजें' : 'Filter suggestions…'}
                  value={query}
                  onChange={(e) => filterPrompts(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') setShow(false);
                  }}
                />
                {!matches.length && (
                  <p>
                    {hi
                      ? 'कोई सुझाव नहीं मिला'
                      : 'No matches. Try another word or type your own question below.'}
                  </p>
                )}
                {matches.map((t) => (
                  <button key={t} disabled={busy} onClick={() => ask(t)}>
                    {t}
                    <ArrowUpRight />
                  </button>
                ))}
              </div>
            )}
            <footer className="ai-compose">
              <Problem error={error} />
              {memory?.topic && !show && !planner && !pending && (
                <div className="chat-memory">
                  <div className="memory-label">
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
                    <button
                      className="clear-memory"
                      disabled={busy}
                      onClick={() =>
                        run(async () => {
                          await api(contextPath, undefined, 'DELETE');
                          await refreshContext();
                          if (!current) setSelectedCase(false);
                        })
                      }
                    >
                      {hi ? 'संदर्भ मिटाएं' : 'Clear context'}
                    </button>
                  </div>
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
                  onClick={() => {
                    filterPrompts('');
                    setShow(!show);
                    setPlanner(false);
                  }}
                >
                  <Lightbulb />
                  <span>{label}</span>
                </button>
                <input
                  ref={composer}
                  id="assistant-question"
                  aria-label={hi ? 'सवाल पूछें' : 'Ask a question'}
                  value={question}
                  onFocus={() => {
                    setShow(false);
                    setPlanner(false);
                  }}
                  onChange={(e) => setQuestion(e.target.value)}
                  maxLength={500}
                  placeholder={
                    hi
                      ? 'अपना सवाल लिखें'
                      : me.role === 'patient'
                        ? 'Ask about your care…'
                        : me.role === 'doctor'
                          ? 'Ask about your patients…'
                          : 'Ask about clinic activity…'
                  }
                />
                {gemini && (
                  <button
                    className="ask-gemini"
                    type="button"
                    disabled={busy}
                    aria-expanded={planner}
                    onClick={() => {
                      setPlanner(!planner);
                      setShow(false);
                    }}
                  >
                    <Sparkles />
                    Gemini
                  </button>
                )}
                <button
                  className="primary"
                  disabled={busy || !question.trim()}
                  aria-label={hi ? 'पूछें' : 'Ask assistant'}
                >
                  <ArrowUp />
                </button>
              </form>
            </footer>
            {empty && !planner && !show && !selectedCase && (
              <div className="ai-starters">
                {starters.map((t, i) => {
                  const Icon = [CalendarDays, ClipboardList, MessagesSquare][i];
                  return (
                    <button key={t} onClick={() => ask(t)}>
                      <Icon />
                      {t}
                      <ArrowUpRight />
                    </button>
                  );
                })}
              </div>
            )}
            <small className="ai-note">
              {hi
                ? 'रिकॉर्ड केवल पढ़े जा सकते हैं। चिकित्सा सलाह के लिए डॉक्टर से पूछें।'
                : me.role === 'patient'
                  ? 'Answers use your clinic records. Ask your doctor for medical advice.'
                  : gemini
                    ? 'Record lookups stay local. Gemini checks fictional worklists only.'
                    : 'Read-only answers from your workspace.'}
            </small>
          </div>
        )}
      </div>
    </section>
  );
}
