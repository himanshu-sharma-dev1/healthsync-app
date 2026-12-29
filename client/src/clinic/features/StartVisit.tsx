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
  const [text, setText] = useState('');
  const [review, setReview] = useState<Intake>();
  const { run, busy, error, clear } = useAction();
  const { go } = useClinic();
  const editor = useRef<HTMLTextAreaElement>(null);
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
          <button className="link" onClick={() => setParams({})}>
            <ChevronLeft />
            Edit note
          </button>
        </div>
        <Booking initialReason={text} onReasonChange={(value) => setText(value)} />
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
              setReview(undefined);
              clear();
            }}
          />
          <div className="split">
            <small>
              <ShieldCheck /> Stays in this tab until review or booking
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
              onClick={() => setParams({ choose: '1' })}
            >
              Choose a doctor
              <ArrowRight />
            </button>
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
                {review.details.map((r) => (
                  <div key={r.key}>
                    <b>{r.label}</b>
                    <p>
                      <mark>{r.quote}</mark>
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
                        onClick={() => {
                          editor.current?.focus();
                          editor.current?.setSelectionRange(text.length, text.length);
                        }}
                      >
                        {r.label}
                      </button>
                    ))}
                  </div>
                )}
                {!review.missing.length && (
                  <p>
                    Your note includes a timeline, a change and a question. Check the wording before you
                    continue.
                  </p>
                )}
              </>
            ) : (
              <p>
                Review your note to highlight the timeline and any questions you’ve included. The assistant
                will point out details you might want to add.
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
