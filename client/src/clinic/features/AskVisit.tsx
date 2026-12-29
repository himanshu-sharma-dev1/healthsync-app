import { useState } from 'react';
import { ArrowUpRight, MessageCircle, SendHorizontal } from 'lucide-react';
import { api, appointment, useAction, useClinic, when } from '../api';
import type { Signed, Visit } from '../types';
import { Dialog, Problem } from '../ui';

type Reply = {
  section: 'instructions' | 'summary' | 'prescription' | 'followup' | 'log' | 'unsupported';
  text: string;
  quote?: string;
  revision: number;
  visitId: string;
  entries?: { id: string; label: string }[];
};

const questions = [
  'What were my instructions?',
  'What did my doctor prescribe?',
  'When is my follow-up?',
  'Which medicines did I mark as taken today?',
];

function latestEvidence(v: Visit, section: Reply['section']) {
  if (section === 'followup') return JSON.stringify(v.followUp);
  if (section === 'log') return JSON.stringify(v.doses?.map((d) => [d.id, d.status]));
  // Messages and reminder deliveries don't supersede a signed record.
  return '';
}
export default function AskVisit({ v, note, close }: { v: Visit; note: Signed; close: () => void }) {
  const { go, retryVisits, messageDrafts } = useClinic();
  const { run, error, busy, clear } = useAction();
  const [message, setMessage] = useState('');
  const [result, setResult] = useState<{ answer: Reply; version: string }>();
  const stale =
    result &&
    (result.version !== latestEvidence(v, result.answer.section) ||
      result.answer.revision !== note.revision ||
      result.answer.visitId !== v.id);
  const answer = !stale && !retryVisits ? result?.answer : undefined;
  const canPrepare =
    answer?.section === 'unsupported' && !messageDrafts.has(v.id) && (v.messages?.length || 0) < 500;
  const ask = (message: string) => {
    setResult(undefined);
    setMessage(message);
    run(async () => {
      const answer = await api<Reply>(appointment(v.id, 'ask'), { message, revision: note.revision });
      setResult({ answer, version: latestEvidence(v, answer.section) });
    });
  };
  return (
    <Dialog title="Ask about this visit" close={close}>
      <div className="stack ask-visit">
        <small>
          Dr. {v.doctor.name} · {when(v.date)} · Revision {note.revision}
        </small>
        <form
          className="composer"
          onSubmit={(e) => {
            e.preventDefault();
            ask(message.trim());
          }}
        >
          <input
            autoFocus
            aria-label="Question about your record"
            maxLength={500}
            value={message}
            disabled={busy}
            placeholder="Ask about this record"
            onChange={(e) => {
              setMessage(e.target.value);
              setResult(undefined);
              clear();
            }}
          />
          <button className="primary" aria-label="Ask" disabled={busy || !message.trim()}>
            <SendHorizontal />
          </button>
        </form>
        <div className="ask-examples">
          {questions.map((q) => (
            <button key={q} className="link" disabled={busy} onClick={() => ask(q)}>
              {q}
            </button>
          ))}
        </div>
        <Problem error={error} />
        {busy && !answer && <p role="status">Checking this visit…</p>}
        {retryVisits ? (
          <p>
            Visit updates are unavailable.{' '}
            <button className="link" onClick={retryVisits}>
              Check again
            </button>
          </p>
        ) : (
          stale && <p role="status">This visit has changed. Ask again for the latest information.</p>
        )}
        {answer && (
          <div className="visit-answer">
            <p role="status">{answer.text}</p>
            {answer.quote && <blockquote className="prose">{answer.quote}</blockquote>}
            {answer.entries?.map((row) => (
              <button
                className="item"
                key={row.id}
                onClick={() => {
                  close();
                  go('medicines?entry=' + row.id);
                }}
              >
                {row.label}
                <ArrowUpRight />
              </button>
            ))}
            {!['unsupported', 'log'].includes(answer.section) && (
              <a className="link" href={'#plan-' + answer.section} onClick={close}>
                Show in record <ArrowUpRight />
              </a>
            )}
          </div>
        )}
        <small>
          Local lookup of this signed visit and its log. A doctor should answer questions about treatment.
        </small>
        <button
          className="secondary"
          onClick={() => {
            if (canPrepare && !messageDrafts.has(v.id)) messageDrafts.set(v.id, message);
            close();
            go('messages?visit=' + v.id);
          }}
        >
          <MessageCircle />
          {canPrepare ? 'Draft question for doctor' : 'Message doctor'}
        </button>
      </div>
    </Dialog>
  );
}
