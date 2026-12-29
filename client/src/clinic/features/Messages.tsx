import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Highlight } from './Highlight';
import { useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  ArrowUpRight,
  CornerUpLeft,
  MessageCircle,
  MessagesSquare,
  SendHorizontal,
} from 'lucide-react';
import { api, appointment, stamp, time, today, useAction, useClinic, when } from '../api';
import { Avatar, Empty, Heading, Panel, Problem, Status } from '../ui';
import type { Alert, Visit } from '../types';

const canSend = (v: Visit) => ['confirmed', 'in-progress', 'completed'].includes(v.status);
export function needsReply(v: Visit, role: string) {
  const last = v.messages?.at(-1);
  return !!last && last.sender !== role && canSend(v);
}

function unreadIn(alerts: Alert[], id: string) {
  return alerts.filter((a) => a.visitId === id && a.kind === 'message' && !a.read);
}

// Reading a visit or entering a call does not imply the chat is visible.
// Acknowledge only received messages already rendered when the reader reaches the end.
function useReadMessages(v: Visit) {
  const { alerts } = useClinic();
  const cache = useQueryClient();
  const end = useRef<HTMLSpanElement>(null);
  const latest = v.messages?.at(-1)?.at;
  const pending = unreadIn(alerts, v.id)
    .filter((a) => latest && a.at <= latest)
    .map((a) => a.id)
    .join(',');
  const [issue, setIssue] = useState('');
  useEffect(() => {
    if (!pending || !end.current) return;
    let inView = false,
      submitted = false;
    const acknowledge = () => {
      if (!inView || submitted || document.visibilityState !== 'visible') return;
      submitted = true;
      const ids = pending.split(',');
      api('/notifications/read', { ids })
        .then(() => {
          cache.setQueryData<Alert[]>(['/notifications'], (rows) =>
            rows?.map((a) => (ids.includes(a.id) ? { ...a, read: true } : a)),
          );
          setIssue('');
        })
        .catch(() => {
          submitted = false;
          setIssue('Could not mark messages read. Reopen this conversation to retry.');
        });
    };
    const observer = new IntersectionObserver(([entry]) => {
      inView = entry.isIntersecting;
      acknowledge();
    });
    observer.observe(end.current);
    document.addEventListener('visibilitychange', acknowledge);
    return () => {
      observer.disconnect();
      document.removeEventListener('visibilitychange', acknowledge);
    };
  }, [pending, cache]);
  return { end, issue };
}

export function Thread({ v, inbox = false, query = '' }: { v: Visit; inbox?: boolean; query?: string }) {
  const { me, messageDrafts, go } = useClinic();
  const { end, issue } = useReadMessages(v);
  const [body, setBody] = useState(() => messageDrafts.get(v.id) || '');
  const { busy, error, run } = useAction();
  const scroll = useRef<HTMLDivElement>(null);
  const pinned = useRef(true);
  const [below, setBelow] = useState(false);
  const messages = v.messages || [];
  const last = messages.at(-1);
  const latest = () => {
    const node = scroll.current;
    if (node) node.scrollTop = node.scrollHeight;
    pinned.current = true;
    setBelow(false);
  };
  useEffect(() => {
    if (pinned.current || last?.sender === me.role) latest();
    else setBelow(true);
  }, [messages.length, last?.sender, me.role]);
  const send = (e: FormEvent) => {
    e.preventDefault();
    if (!body.trim() || busy) return;
    run(async () => {
      await api(appointment(v.id, 'messages'), { body });
      if (messageDrafts.get(v.id) === body) messageDrafts.delete(v.id);
      setBody('');
    });
  };
  return (
    <Panel
      className={'conversation' + (inbox ? ' in-inbox' : '')}
      title={inbox ? undefined : 'Visit messages'}
      action={
        inbox ? null : (
          <button className="link" onClick={() => go('messages?visit=' + v.id)}>
            Inbox <ArrowUpRight />
          </button>
        )
      }
    >
      <div
        className="thread"
        role="log"
        aria-label="Conversation"
        ref={scroll}
        onScroll={(e) => {
          const node = e.currentTarget;
          pinned.current = node.scrollHeight - node.clientHeight - node.scrollTop < 24;
          if (pinned.current) setBelow(false);
        }}
      >
        {!messages.length && (
          <small>
            Start a conversation about this appointment. Only the patient and assigned doctor can view it.
          </small>
        )}
        {messages.map((m, i) => {
          const mine = me.role === m.sender;
          return (
            <div key={i} className={mine ? 'own' : ''}>
              <small>
                {mine ? 'You' : m.name} · {when(m.at) === when(today()) ? time(m.at) : stamp(m.at)}
              </small>
              <p className="prose">
                <Highlight text={m.body} query={query} />
              </p>
            </div>
          );
        })}
        <span ref={end} aria-hidden="true" className="read-end" />
      </div>
      {below && (
        <button className="link" onClick={latest}>
          New messages ↓
        </button>
      )}
      {!canSend(v) || messages.length >= 500 ? (
        <small>This conversation is now read-only.</small>
      ) : (
        <form className="composer" onSubmit={send}>
          <textarea
            rows={2}
            required
            readOnly={busy}
            maxLength={1500}
            value={body}
            onChange={(e) => {
              const text = e.target.value;
              setBody(text);
              if (text) messageDrafts.set(v.id, text);
              else messageDrafts.delete(v.id);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                e.currentTarget.form?.requestSubmit();
              }
            }}
            aria-label="Visit message"
            placeholder="Write a message…"
          />
          <button className="primary" aria-label="Send message" disabled={!body.trim() || busy}>
            <SendHorizontal />
          </button>
        </form>
      )}
      {body.length >= 1300 && <small>{1500 - body.length} characters left</small>}
      <Problem error={error || issue} />
    </Panel>
  );
}

export function Messages() {
  const { visits, me, open, alerts, go } = useClinic();
  const [params, setParams] = useSearchParams();
  const id = params.get('visit');
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('All');
  const rows = visits
    .filter((v) => canSend(v) || v.messages?.length)
    .map((v) => {
      const person = me.role === 'doctor' ? v.patient : v.doctor;
      return {
        v,
        person,
        label: (me.role === 'doctor' ? '' : 'Dr. ') + person.name,
        last: v.messages?.at(-1),
        count: unreadIn(alerts, v.id).length,
        waiting: needsReply(v, me.role),
      };
    })
    .sort(
      (a, b) => (b.last?.at || '').localeCompare(a.last?.at || '') || a.v.start.localeCompare(b.v.start),
    );
  const current = rows.find((row) => row.v.id === id);
  const match = query.trim().toLowerCase();
  const visible = rows.filter(
    ({ label, v, waiting, count }) =>
      (filter === 'All' || (filter === 'Unread' ? count : waiting)) &&
      ([label, v.specialty, v.date, v.time, when(v.date)].some((t) => t.toLowerCase().includes(match)) ||
        v.messages?.some((m) => m.body.toLowerCase().includes(match))),
  );
  const tabs = [
    ['All', rows.length],
    ['Unread', rows.filter((r) => r.count).length],
    ['Needs reply', rows.filter((r) => r.waiting).length],
  ] as const;
  const back = () => setParams({});
  return (
    <>
      <Heading title="Messages" sub="Each conversation belongs to one visit. Times shown in IST.">
        <button className="secondary" onClick={() => go('appointments')}>
          Appointments <ArrowUpRight />
        </button>
      </Heading>
      <div className={'inbox-grid' + (id ? ' is-open' : '')}>
        <Panel className="conversation-list">
          <input
            type="search"
            aria-label="Search conversations"
            placeholder="Search names, dates or messages"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <div className="tabs conversation-tabs">
            {tabs.map(([name, count]) => (
              <button key={name} aria-pressed={filter === name} onClick={() => setFilter(name)}>
                {name} <span>{count}</span>
              </button>
            ))}
          </div>
          <div className="inbox-items">
            {!visible.length && (
              <Empty
                icon={MessagesSquare}
                title={
                  !rows.length
                    ? 'No confirmed visits'
                    : match
                      ? 'No matches'
                      : filter === 'Unread'
                        ? 'No unread conversations'
                        : 'No replies pending'
                }
              >
                {match && (
                  <button className="link" onClick={() => setQuery('')}>
                    Clear search
                  </button>
                )}
                {!rows.length && me.role === 'patient' && (
                  <button className="link" onClick={() => go('book')}>
                    Find a doctor
                  </button>
                )}
              </Empty>
            )}
            {visible.map(({ v, person, label, last, count, waiting }) => (
              <button
                key={v.id}
                aria-current={v.id === id ? 'true' : undefined}
                className="inbox-row"
                onClick={() => {
                  setParams({ visit: v.id });
                  if (window.matchMedia('(max-width: 780px)').matches) window.scrollTo(0, 0);
                }}
              >
                <Avatar name={person.name} size={43} />
                <span className="inbox-summary">
                  <b>
                    <Highlight text={label} query={query} />
                  </b>
                  <small>
                    {stamp(v.start)} · {v.specialty}
                  </small>
                  <span>
                    <Highlight
                      query={query}
                      text={
                        (match &&
                          v.messages?.findLast((m) => m.body.toLowerCase().includes(match))?.body) ||
                        (last
                          ? (last.sender === me.role ? 'You · ' : '') + last.body
                          : 'Start a conversation')
                      }
                    />
                  </span>
                </span>
                {!!count ? (
                  <strong className="unread-count" aria-label={count + ' unread messages'}>
                    {count}
                  </strong>
                ) : waiting ? (
                  <CornerUpLeft aria-label="Needs reply" />
                ) : null}
              </button>
            ))}
          </div>
        </Panel>
        <section className="inbox-detail">
          {current ? (
            <div className="open-conversation">
              <header>
                <button className="icon inbox-back" aria-label="Back to conversations" onClick={back}>
                  <ArrowLeft />
                </button>
                <Avatar name={current.person.name} size={44} />
                <div className="grow">
                  <h2>{current.label}</h2>
                  <small>
                    {when(current.v.date)} · {current.v.time} IST
                  </small>
                </div>
                <Status value={current.v.status} />
                <button className="link" onClick={() => open(current.v)}>
                  Open visit <ArrowUpRight />
                </button>
              </header>
              <Thread key={current.v.id} v={current.v} inbox query={query} />
            </div>
          ) : (
            <Panel className="inbox-invitation">
              <Empty
                icon={MessageCircle}
                title={id ? 'Conversation unavailable' : 'Your visit conversations'}
              >
                <p>
                  {id
                    ? 'Return to your inbox to choose an available visit.'
                    : 'Choose a visit to see messages, reply or open the appointment. Needs reply shows conversations where the other person wrote last.'}
                </p>
                {id ? (
                  <button className="secondary" onClick={back}>
                    Back to conversations
                  </button>
                ) : (
                  !!visible.length && (
                    <button className="primary" onClick={() => setParams({ visit: visible[0].v.id })}>
                      Open {visible[0].label} · {stamp(visible[0].v.start)}
                    </button>
                  )
                )}
              </Empty>
            </Panel>
          )}
        </section>
      </div>
    </>
  );
}
