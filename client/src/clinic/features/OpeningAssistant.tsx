import { useState } from 'react';
import { ChevronRight, Sparkles } from 'lucide-react';
import { api, money, useAction } from '../api';
import { Avatar, Dialog, Problem } from '../ui';

export type Opening = { doctorId: string; name: string; specialty: string; fee: number; time: string };
type Answer = { text: string; date?: string; openings: Opening[] };
export type SelectOpening = (id: string, time: string, date: string) => void;

export function OpeningChoices({
  rows,
  date,
  select,
}: {
  rows: Opening[];
  date: string;
  select: SelectOpening;
}) {
  return (
    <>
      {rows.map((row) => (
        <button
          key={row.doctorId}
          className="item time-choice"
          onClick={() => select(row.doctorId, row.time, date)}
        >
          <Avatar name={row.name} />
          <span className="grow">
            <b>Dr. {row.name}</b>
            <small>
              {row.specialty} · {money(row.fee)}
            </small>
          </span>
          <b>{row.time}</b>
          <ChevronRight />
        </button>
      ))}
    </>
  );
}

export function OpeningAssistant({ select }: { select: SelectOpening }) {
  const [show, setShow] = useState(false);
  return (
    <>
      <button className="link" onClick={() => setShow(true)}>
        <Sparkles />
        Ask about times
      </button>
      {show && <TimeSearch select={select} close={() => setShow(false)} />}
    </>
  );
}

function TimeSearch({ select, close }: { select: SelectOpening; close: () => void }) {
  const [question, setQuestion] = useState('');
  const [answer, setAnswer] = useState<Answer>();
  const { run, busy, error, clear } = useAction();
  const ask = (message: string) => {
    setQuestion(message);
    setAnswer(undefined);
    run(async () => setAnswer(await api<Answer>('/ai/chat', { message, focus: 'openings' })));
  };
  return (
    <Dialog title="Ask about times" close={close}>
      <form
        className="stack"
        onSubmit={(e) => {
          e.preventDefault();
          ask(question.trim());
        }}
      >
        <p>
          Search all doctors in English with a day and an optional name, specialty, language or time. Only
          your question is sent.
        </p>
        <input
          autoFocus
          aria-label="Availability question"
          value={question}
          disabled={busy}
          maxLength={300}
          placeholder="Who has openings tomorrow afternoon?"
          onChange={(e) => {
            setQuestion(e.target.value);
            setAnswer(undefined);
            clear();
          }}
        />
        {!answer?.openings.length && (
          <div className="wrap">
            {['Who has openings tomorrow afternoon?', 'Is Dr. Rao free tomorrow after 3 pm?'].map(
              (example) => (
                <button
                  type="button"
                  key={example}
                  className="link"
                  disabled={busy}
                  onClick={() => ask(example)}
                >
                  {example}
                </button>
              ),
            )}
          </div>
        )}
        <button className="primary" disabled={busy || !question.trim()}>
          <Sparkles />
          {busy ? 'Checking…' : 'Check times'}
        </button>
        <Problem error={error} />
      </form>
      {answer && (
        <div className="spaced">
          <p role="status">{answer.text}</p>
          {answer.date && <OpeningChoices rows={answer.openings} date={answer.date} select={select} />}
        </div>
      )}
      <button className="link spaced" onClick={close}>
        Back to all doctors
      </button>
    </Dialog>
  );
}
