import { useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  ArrowRight,
  ChevronLeft,
  Check,
  HeartPulse,
  ShieldCheck,
  Sparkles,
  Video,
  NotebookPen,
  Stethoscope,
  CalendarCheck2,
} from 'lucide-react';
import { api, useAction, useClinic } from '../api';
import { Heading, Panel, Problem } from '../ui';
import { Booking } from './Booking';
import { useLanguage } from '../Preferences';

type Item = { key: string; label: string; quote: string };
type Intake = { details: Item[]; missing: Omit<Item, 'quote'>[] };
const steps = [
  ['Symptoms', HeartPulse],
  ['Doctor', Stethoscope],
  ['Appointment', CalendarCheck2],
  ['Consultation', Video],
  ['Care plan', NotebookPen],
] as const;

function Journey({ stage }: { stage: number }) {
  return (
    <ol className="care-journey" aria-label="New visit progress">
      {steps.map(([label, Icon], i) => (
        <li key={label} className={i < stage ? 'done' : ''} aria-current={stage === i ? 'step' : undefined}>
          <span>{i < stage ? <Check /> : <Icon />}</span>
          <b>{label}</b>
        </li>
      ))}
    </ol>
  );
}
export function StartVisit() {
  const [params, setParams] = useSearchParams();
  const { go, visitNote: text, setVisitNote: setText } = useClinic();
  const [review, setReview] = useState<Intake>();
  const { run, busy, error, clear } = useAction();
  const editor = useRef<HTMLTextAreaElement>(null);
  const [prompt, choose] = useState<Omit<Item, 'quote'>>();
  const [reply, answer] = useState('');
  const labels: Record<string, string> = {
    timing: 'Started',
    changes: 'Changes',
    concern: 'Main concern',
    medication: 'Medicines',
    history: 'Relevant history',
    question: 'Question',
  };
  const amended = prompt ? text.trim() + '\n' + labels[prompt.key] + ' — ' + reply.trim() : text;
  const resetReview = () => {
    choose(undefined);
    answer('');
    setReview(undefined);
    clear();
  };
  const t = useLanguage();
  const selecting = params.has('doctor') || params.has('choose');
  if (selecting)
    return (
      <>
        <Journey stage={params.has('doctor') ? 2 : 1} />
        <div className="intake-saved">
          <Check />
          <span className="grow">
            {text.trim()
              ? 'Your note will go to the doctor when you reserve a time.'
              : 'Add a reason before reserving your time.'}
          </span>
          <button
            className="link"
            onClick={() => {
              resetReview();
              setParams({});
            }}
          >
            <ChevronLeft />
            Edit note
          </button>
        </div>
        <Booking fromIntake />
      </>
    );
  return (
    <>
      <Heading
        title={t('Start a visit', 'परामर्श शुरू करें')}
        sub="Prepare a short note for your doctor. You can edit it before booking."
      />
      <Journey stage={0} />
      <div className="grid intake-grid">
        <Panel className="intake-card">
          <label htmlFor="visit-reason" className="question">
            {t('What would you like to discuss?', 'आप किस बारे में बात करना चाहेंगे?')}
          </label>
          <p>
            Describe the symptoms in your own words, when they started and what changed. Use fictional
            details here.
          </p>
          <textarea
            ref={editor}
            id="visit-reason"
            rows={6}
            value={text}
            maxLength={1200}
            placeholder="For example, I noticed a change yesterday. I’d like to ask about…"
            onChange={(e) => {
              setText(e.target.value);
              resetReview();
            }}
          />
          <div className="split">
            <small>
              <ShieldCheck /> Unsent notes clear on reload or sign-out
            </small>
            <small>{text.length} / 1200</small>
          </div>
          <div className="wrap spaced">
            <button
              className="secondary"
              disabled={!text.trim() || busy}
              onClick={() => {
                const input = text.trim();
                run(async () => {
                  const result = await api<Intake>('/agent/intake', { text: input });
                  if (editor.current?.value.trim() === input) setReview(result);
                });
              }}
            >
              <Sparkles />
              {busy ? 'Reviewing…' : 'Review my note'}
            </button>
            <button
              className="primary"
              disabled={!text.trim() || busy}
              onClick={() => {
                resetReview();
                setParams({ choose: '1' });
              }}
            >
              Choose a doctor
              <ArrowRight />
            </button>
            {text && (
              <button
                className="link"
                disabled={busy}
                onClick={() => {
                  setText('');
                  resetReview();
                  editor.current?.focus();
                }}
              >
                Clear note
              </button>
            )}
          </div>
          <Problem error={error} />
        </Panel>
        <Panel
          className="review-sheet"
          title="Intake assistant"
          action={<small className="engine-label">Local</small>}
        >
          <div aria-live="polite" className="stack">
            {review ? (
              <>
                {[...new Set(review.details.map((d) => d.quote))].map((quote) => (
                  <div key={quote}>
                    <b>
                      {review.details
                        .filter((d) => d.quote === quote)
                        .map((d) => labels[d.key])
                        .join(' · ')}
                    </b>
                    <p>
                      <mark>{quote}</mark>
                    </p>
                  </div>
                ))}
                {!!review.missing.length && (
                  <div className="missing-questions">
                    <b>Consider adding</b>
                    {review.missing.map((r) => (
                      <button
                        className="link"
                        key={r.key}
                        aria-pressed={prompt?.key === r.key}
                        onClick={() => {
                          choose(r);
                          answer('');
                        }}
                      >
                        {r.label}
                      </button>
                    ))}
                  </div>
                )}
                {prompt && (
                  <div className="stack">
                    <label>
                      {prompt.label}
                      <textarea
                        autoFocus
                        key={prompt.key}
                        rows={3}
                        value={reply}
                        maxLength={480}
                        onChange={(e) => answer(e.target.value)}
                        placeholder="Add only what you want to share"
                      />
                    </label>
                    {amended.length > 1200 && <Problem error="Shorten the note to 1,200 characters." />}
                    <div className="wrap">
                      <button
                        disabled={!reply.trim() || amended.length > 1200}
                        className="secondary"
                        onClick={() => {
                          setText(amended);
                          resetReview();
                          editor.current?.focus();
                        }}
                      >
                        Add to my note
                      </button>
                      <button
                        className="link"
                        onClick={() => {
                          choose(undefined);
                          answer('');
                        }}
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                )}
                {!review.missing.length && (
                  <p>Check the highlighted wording before you continue. You can edit the original note.</p>
                )}
              </>
            ) : (
              <p>
                Review your note to highlight timing, changes, medicines, history and questions for your
                visit. You choose which details to add.
              </p>
            )}
            <small>
              This optional check runs on the clinic server. It doesn’t diagnose symptoms or decide urgency.
              For an emergency, contact local emergency services.
            </small>
          </div>
        </Panel>
      </div>
      <button className="link spaced" onClick={() => go('book')}>
        Already know whom to see? Browse doctors
        <ArrowRight />
      </button>
    </>
  );
}
