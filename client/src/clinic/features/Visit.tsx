import { Soap, SignedHandoff } from './Copilot';
import { Aftercare } from './Aftercare';
import { ConsultationBrief } from './ConsultationBrief';
import { DrugReference } from './DrugReference';
import { useState } from 'react';
import { CalendarCheck2, FileSignature, Plus, Sparkles, Trash2, Video } from 'lucide-react';
import { api, appointment, roomOpen, today, useAction, useClinic, useData, when, stamp } from '../api';
import type { Visit, Background, Medicine, Draft } from '../types';
import { Dialog, Panel, Problem, Timeline, VisitStatus } from '../ui';
import { FollowUpCard } from './FollowUps';
import { VisitHeader } from '../portals/Home';
import { Thread } from './Messages';
import { Record, VisitHistory } from './History';
import { Changes, NotePreview } from './NotePreview';
import { ReviewChecks } from './Briefing';
import { VisitOrders } from './Care';
import { Checkout } from './Checkout';
import { VisitPreparation, Presence, VisitProgress } from './VisitPreparation';

function MedicineFields({
  med,
  change,
  remove,
}: {
  med: Medicine;
  change: (m: Medicine) => void;
  remove: () => void;
}) {
  function patch(values: Partial<Medicine>) {
    change({ ...med, ...values });
  }
  return (
    <fieldset className="stack">
      <div className="split">
        <h3>Medication</h3>
        <button type="button" aria-label="Remove medicine" className="icon danger" onClick={remove}>
          <Trash2 />
        </button>
      </div>
      <label>
        Medicine and strength
        <input required value={med.name} onChange={(e) => patch({ name: e.target.value })} maxLength={120} />
      </label>
      <label>
        Dose, route and instructions
        <textarea
          required
          value={med.instructions}
          onChange={(e) => patch({ instructions: e.target.value })}
          maxLength={500}
        />
      </label>
      <div className="form-row">
        <label>
          Start date
          <input type="date" required value={med.start} onChange={(e) => patch({ start: e.target.value })} />
        </label>
        <label>
          Days
          <input
            type="number"
            min="1"
            max="90"
            required
            value={med.days || ''}
            onChange={(e) => patch({ days: Number(e.target.value) })}
          />
        </label>
      </div>
      <div className="wrap">
        {med.times.map((t, i) => (
          <div className="wrap" key={i}>
            <label>
              Time in IST
              <input
                required
                type="time"
                value={t}
                onChange={(e) =>
                  patch({ times: med.times.map((time, j) => (i === j ? e.target.value : time)) })
                }
              />
            </label>
            {med.times.length > 1 && (
              <button
                type="button"
                className="link danger"
                onClick={() => patch({ times: med.times.filter((_, j) => i !== j) })}
              >
                Remove
              </button>
            )}
          </div>
        ))}
      </div>
      {med.times.length < 6 && (
        <button type="button" className="link" onClick={() => patch({ times: [...med.times, ''] })}>
          <Plus />
          Time
        </button>
      )}
    </fieldset>
  );
}
export function Editor({ v, done, inRoom = false }: { v: Visit; done: () => void; inRoom?: boolean }) {
  const { run, busy, error, clear } = useAction();
  const { edits } = useClinic();
  const signed = v.records?.at(-1);
  const latest = (): Draft =>
    v.draft ||
    signed || {
      summary: '',
      instructions: '',
      followUp: '',
      medicines: [],
      revision: 0,
      source: 'manual',
    };
  const [form, setForm] = useState<Draft>(() => edits.get(v.id) || latest());
  const [saved, setSaved] = useState(!!v.draft && !edits.has(v.id));
  const [review, setReview] = useState(false);
  const [compare, setCompare] = useState(false);
  const [releaseSeen, setReleaseSeen] = useState(signed?.revision);
  const newer = (v.revision ?? 0) > form.revision || signed?.revision !== releaseSeen;
  function loadNewer() {
    edits.delete(v.id);
    setForm(latest());
    setSaved(!!v.draft);
    setReleaseSeen(signed?.revision);
    setSuggestion(undefined);
    clear();
    setCompare(false);
  }
  function patch(value: Partial<Draft>) {
    const next = { ...form, ...value };
    edits.set(v.id, next);
    setForm(next);
    setSaved(false);
  }
  type Suggestion = { summary: string; references: string[] };
  const [suggestion, setSuggestion] = useState<Suggestion>();
  const combined = [form.summary, suggestion?.summary].filter(Boolean).join('\n');
  return (
    <Panel title={v.records?.length ? 'Amend signed visit' : 'Consultation note'}>
      <form
        className="stack"
        onSubmit={(e) => {
          e.preventDefault();
          if (newer || busy || saved) return;
          run(async () => {
            const next = await api<Visit>(appointment(v.id, 'draft'), form);
            if (edits.get(v.id) && edits.get(v.id) !== form) {
              const current = { ...edits.get(v.id)!, revision: next.draft!.revision };
              edits.set(v.id, current);
              setForm(current);
            } else {
              edits.delete(v.id);
              setForm(next.draft!);
              setSaved(true);
            }
          });
        }}
      >
        {newer && (
          <div className="hint" role="alert">
            <b>A newer version is available</b>
            <p>Your text is still here. Compare it with the current version before saving or signing.</p>
            <button type="button" className="secondary" onClick={() => setCompare(true)}>
              Compare versions
            </button>
          </div>
        )}
        <div className="split">
          <small>Draft visible only to the assigned doctor.</small>
          {v.status === 'in-progress' && (
            <button
              type="button"
              className="secondary"
              disabled={busy}
              onClick={() =>
                run(async () => {
                  const result = await api<Suggestion>(appointment(v.id, 'prepare'), {});
                  if (!result.summary)
                    throw new Error(
                      'No intake or transcript to quote yet. Write the note manually or try again after intake.',
                    );
                  setSuggestion(result);
                })
              }
            >
              <Sparkles />
              Prepare draft
            </button>
          )}
        </div>
        {edits.has(v.id) && (
          <div className="hint toolbar">
            <span>Unsaved changes in this tab</span>
            <button
              className="link"
              type="button"
              disabled={busy}
              onClick={() => {
                if (window.confirm('Discard these unsaved changes?')) loadNewer();
              }}
            >
              Discard changes
            </button>
          </div>
        )}
        {suggestion && (
          <div className="hint stack">
            <b>From intake and available transcript excerpts</b>
            <p className="prose">{suggestion.summary}</p>
            <small>Review excerpts before adding them. The signed summary is shared with the patient.</small>
            <Soap
              key={suggestion.summary}
              excerpt={suggestion.summary}
              remaining={4000 - form.summary.length - (form.summary ? 1 : 0)}
              apply={(text) => {
                patch({
                  summary: [form.summary, text].filter(Boolean).join('\n'),
                  source: 'assisted',
                  references: [...new Set([...(form.references || []), ...suggestion.references])],
                });
                setSuggestion(undefined);
              }}
            />
            {combined.length > 4000 && (
              <Problem error="The combined summary exceeds 4,000 characters. Shorten your note before adding these excerpts." />
            )}
            <div className="wrap">
              <button
                type="button"
                className="secondary"
                disabled={combined.length > 4000}
                onClick={() => {
                  patch({
                    summary: combined,
                    source: 'assisted',
                    references: [...new Set([...(form.references || []), ...suggestion.references])],
                  });
                  setSuggestion(undefined);
                }}
              >
                Add to summary
              </button>
              <button type="button" className="link" onClick={() => setSuggestion(undefined)}>
                Dismiss
              </button>
            </div>
          </div>
        )}
        {!!form.references?.length && (
          <small>
            Assisted draft sources ·{' '}
            {form.references
              .map((ref) =>
                ref === 'intake' ? 'Patient intake' : 'Transcript ' + (Number(ref.slice(5)) + 1),
              )
              .join(', ')}
          </small>
        )}
        <label>
          Visit summary
          <textarea
            rows={4}
            value={form.summary}
            onChange={(e) => patch({ summary: e.target.value })}
            maxLength={4000}
          />
        </label>
        <label>
          Patient instructions
          <textarea
            rows={3}
            value={form.instructions}
            onChange={(e) => patch({ instructions: e.target.value })}
            maxLength={4000}
          />
        </label>
        <div className="split wrap">
          <h3>Prescription</h3>
          <DrugReference />
          <button
            type="button"
            disabled={form.medicines.length >= 10}
            className="secondary"
            onClick={() =>
              patch({
                medicines: [
                  ...form.medicines,
                  { name: '', instructions: '', start: today(), times: [''], days: 1 },
                ],
              })
            }
          >
            <Plus />
            Add medicine
          </button>
        </div>
        {form.medicines.map((m, i) => (
          <MedicineFields
            key={i}
            med={m}
            change={(med) => patch({ medicines: form.medicines.map((x, j) => (j === i ? med : x)) })}
            remove={() => patch({ medicines: form.medicines.filter((_, j) => i !== j) })}
          />
        ))}
        <label>
          Follow-up date (optional)
          <input
            type="date"
            min={signed?.followUp === form.followUp ? undefined : today()}
            value={form.followUp}
            onChange={(e) => patch({ followUp: e.target.value })}
          />
        </label>
        {!review && <Problem error={error} />}
        <div className="wrap">
          <button disabled={newer || busy || saved} className="secondary">
            {saved ? 'Draft saved' : 'Save draft'}
          </button>
          <button
            type="button"
            disabled={newer || !saved || busy || !form.summary || !form.instructions}
            className="primary"
            onClick={() => {
              clear();
              setReview(true);
            }}
          >
            <FileSignature />
            Review and sign
          </button>
          {!inRoom && (
            <button type="button" className="link" onClick={done}>
              Close editor
            </button>
          )}
        </div>
      </form>
      {compare && (
        <Dialog title="Compare versions" close={() => setCompare(false)}>
          <div className="stack">
            <div>
              <h3>Your copy · Revision {form.revision}</h3>
              <NotePreview note={form} />
            </div>
            <div>
              <h3>
                {v.draft ? 'Saved draft' : 'Signed version'} · Revision {latest().revision}
              </h3>
              <NotePreview note={latest()} />
            </div>
            <p>Loading the newer version replaces your local text. Copy any edits you want to keep first.</p>
            <div className="wrap">
              <button className="secondary" onClick={() => setCompare(false)}>
                Keep editing locally
              </button>
              <button className="primary" onClick={loadNewer}>
                Load newer version
              </button>
            </div>
          </div>
        </Dialog>
      )}
      {review && (
        <Dialog title="Review before release" close={() => setReview(false)}>
          <div className="stack">
            <p>
              For <b>{v.patient.name}</b> · {when(v.date)}
            </p>
            {signed && !newer && <Changes before={signed} after={form} />}
            <NotePreview note={form} />
            {!newer && <ReviewChecks visitId={v.id} revision={form.revision} />}
            {newer ? (
              <Problem error="A newer version is available. Close this preview and compare versions." />
            ) : (
              <p>Signing shares this revision with the patient. Check the name, dates and instructions.</p>
            )}
            <Problem error={error} />
            <button
              className="primary"
              disabled={busy || newer}
              onClick={() =>
                run(async () => {
                  await api(appointment(v.id, 'sign'), { revision: form.revision });
                  setReview(false);
                  done();
                })
              }
            >
              Sign and release
            </button>
          </div>
        </Dialog>
      )}
    </Panel>
  );
}
function BackgroundPanel({ v }: { v: Visit }) {
  const { data, error } = useData<Background>(appointment(v.id, 'background'));
  return (
    <Panel title="Patient-reported background">
      <Problem error={error?.message} />
      {data && (
        <div className="stack">
          <div>
            <small>Allergies</small>
            <b>{data.allergies?.join(', ') || 'Not provided'}</b>
          </div>
          <div>
            <small>Conditions</small>
            <b>{data.conditions?.join(', ') || 'Not provided'}</b>
          </div>
          <p>{data.medicalHistory}</p>
        </div>
      )}
    </Panel>
  );
}
export function VisitPage({ v }: { v: Visit }) {
  const { me, go, edits, config } = useClinic();
  const [writing, setWriting] = useState(!!v.draft || edits.has(v.id));
  const { run, busy, error } = useAction();
  const [missed, setMissed] = useState(false);
  const scheduled = ['in-progress', 'confirmed'].includes(v.status);
  const canJoin = roomOpen(v, config) && me.role !== 'admin';
  const signed = v.records?.at(-1);
  const confirmed = me.role === 'patient' && v.status === 'confirmed' && !v.checkedInAt;
  const patientPlan = me.role === 'patient' && signed;
  const appointmentPanel = (
    <Panel
      title={confirmed ? 'Appointment confirmed' : 'Appointment'}
      action={
        confirmed && v.receipt ? (
          <a className="link" href="#visit-receipt">
            View receipt
          </a>
        ) : (
          <VisitStatus v={v} />
        )
      }
    >
      <div className="stack">
        <small>Video consultation · 30 min · #{v.id.slice(-8).toUpperCase()}</small>
        {me.role !== 'patient' && <VisitPreparation v={v} />}
        {me.role === 'doctor' && scheduled && (
          <a className="link brief-jump" href="#consultation-brief">
            Review consultation brief
          </a>
        )}
        {canJoin && <Presence id={v.id} />}
        {scheduled && !roomOpen(v, config) && (
          <p className="hint">
            {Date.now() < Date.parse(v.start)
              ? 'Check-in opens ' +
                stamp(new Date(Date.parse(v.start) - 3600000).toISOString()) +
                ' IST. The video room opens at the same time.'
              : 'The video window has ended. Contact reception to arrange another time.'}
          </p>
        )}
        {v.status === 'reserved' && (
          <p>{v.paymentStatus === 'review' ? 'Payment under review.' : 'Awaiting payment confirmation.'}</p>
        )}
        {v.checkedInAt && <small>Patient checked in at {stamp(v.checkedInAt)} IST</small>}
        {v.status === 'confirmed' &&
          me.role !== 'patient' &&
          !v.checkedInAt &&
          Date.parse(v.start) + 1800000 <= Date.now() && (
            <button className="link danger" onClick={() => setMissed(true)}>
              Mark as missed
            </button>
          )}
        {missed && (
          <Dialog title="Mark as missed?" close={() => setMissed(false)}>
            <p>
              Confirm the patient did not attend. This closes the video room and keeps the existing payment on
              record.
            </p>
            <Problem error={error} />
            <button
              className="primary destructive spaced"
              disabled={busy}
              onClick={() =>
                run(async () => {
                  await api(appointment(v.id, 'missed'), {});
                  setMissed(false);
                })
              }
            >
              Confirm missed visit
            </button>
          </Dialog>
        )}
        {me.role === 'admin' && roomOpen(v, config) && v.status === 'confirmed' && !v.checkedInAt && (
          <button
            className="secondary"
            disabled={busy}
            onClick={() => run(() => api(appointment(v.id, 'check-in'), {}))}
          >
            <CalendarCheck2 />
            Check in
          </button>
        )}
        {canJoin && (
          <div className="wrap">
            {me.role === 'patient' && v.status === 'confirmed' && !v.checkedInAt && (
              <button
                className="secondary"
                disabled={busy}
                onClick={() => run(() => api(appointment(v.id, 'check-in'), {}))}
              >
                <CalendarCheck2 />
                Check in
              </button>
            )}
            <button className="primary" onClick={() => go('call/' + v.id)}>
              <Video />
              Join video
            </button>
            {me.role === 'doctor' && v.status === 'confirmed' && (
              <button
                className="secondary"
                disabled={busy}
                onClick={() =>
                  run(async () => {
                    await api(appointment(v.id, 'start'), {});
                    setWriting(true);
                  })
                }
              >
                Start consultation
              </button>
            )}
          </div>
        )}
        {me.role === 'patient' && <VisitPreparation v={v} />}
        {me.role === 'doctor' && !writing && ['completed', 'in-progress'].includes(v.status) && (
          <button className="secondary" onClick={() => setWriting(true)}>
            {v.draft ? 'Open draft' : signed ? 'Amend record' : 'Write note'}
          </button>
        )}
      </div>
      {!missed && <Problem error={error} />}
    </Panel>
  );
  return (
    <>
      <VisitHeader v={v} />
      {patientPlan ? <Aftercare v={v} note={patientPlan} /> : <VisitProgress v={v} />}
      <div className="grid">
        <div className="stack">
          {v.status === 'reserved' && <Checkout v={v} />}
          {!patientPlan && appointmentPanel}
          {me.role === 'doctor' && writing && ['in-progress', 'completed'].includes(v.status) && (
            <Editor v={v} done={() => setWriting(false)} />
          )}
          {!!v.transcript?.length && (
            <Panel title="Transcript · unverified">
              {v.transcript.map((t, i) => (
                <p key={i}>
                  <b>
                    Transcript {i + 1} · {t.speaker} · {stamp(t.at)}
                  </b>{' '}
                  {t.text}
                </p>
              ))}
            </Panel>
          )}
          {signed && (
            <Panel title="Signed record">
              {me.role === 'doctor' && <SignedHandoff v={v} />}
              <Record v={v} record={signed} planLinks={!!patientPlan} />
              {v
                .records!.slice(0, -1)
                .reverse()
                .map((r) => (
                  <details key={r.revision}>
                    <summary>Superseded revision {r.revision}</summary>
                    <Record v={v} record={r} />
                  </details>
                ))}
            </Panel>
          )}
          {v.followUp && (
            <div id="plan-followup">
              <FollowUpCard v={v} embedded />
            </div>
          )}
          {['completed', 'in-progress'].includes(v.status) && <VisitOrders v={v} />}
          {v.followUpOf && (
            <Panel title="Previous appointment">
              <button className="link" onClick={() => go('visit/' + v.followUpOf)}>
                View original appointment
              </button>
            </Panel>
          )}
          {((scheduled && me.role !== 'admin') || signed) && <Thread v={v} />}
        </div>
        <div className="stack">
          {me.role === 'doctor' && scheduled && (
            <div id="consultation-brief">
              <ConsultationBrief v={v} />
            </div>
          )}
          {patientPlan && appointmentPanel}
          {v.status !== 'reserved' && <Checkout v={v} />}
          {me.role === 'doctor' && (scheduled || signed) && <VisitHistory v={v} briefShown={scheduled} />}
          {me.role === 'doctor' && signed && <BackgroundPanel v={v} />}
          <Panel title="Activity">
            <Timeline v={v} />
          </Panel>
        </div>
      </div>
    </>
  );
}
