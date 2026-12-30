import { useState } from 'react';
import { useClinic, when } from '../api';
import type { Visit } from '../types';
import { compareNotes } from './Journey';

export function Soap({
  excerpt,
  remaining,
  apply,
}: {
  excerpt: string;
  remaining: number;
  apply: (summary: string) => void;
}) {
  const [parts, set] = useState([excerpt, '', '', '']);
  const labels = ['Subjective', 'Objective', 'Assessment', 'Plan'];
  const summary = parts.map((p, i) => labels[i] + ' — ' + p.trim()).join('\n');
  return (
    <details>
      <summary>Prepare SOAP note</summary>
      <p>
        Review the quoted history. Enter observations, assessment and plan yourself. This appends to the
        patient-visible summary.
      </p>
      {labels.map((label, i) => (
        <label key={label}>
          {label}
          <textarea
            rows={i ? 2 : 4}
            value={parts[i]}
            onChange={(e) => set(parts.map((p, j) => (i === j ? e.target.value : p)))}
          />
        </label>
      ))}
      <small>{remaining - summary.length} characters remaining</small>
      <button
        type="button"
        className="secondary"
        disabled={parts.some((p) => !p.trim()) || summary.length > remaining}
        onClick={() => apply(summary)}
      >
        Append reviewed SOAP note
      </button>
    </details>
  );
}

export function Comparison({ v }: { v: Visit }) {
  const { visits, go } = useClinic();
  const prior = visits
    .filter(
      (x) =>
        x.patient.id === v.patient.id &&
        x.doctor.id === v.doctor.id &&
        x.start < v.start &&
        x.records?.length,
    )
    .sort((a, b) => b.start.localeCompare(a.start));
  const pair = v.records?.length ? [v, ...prior] : prior;
  if (pair.length < 2) return null;
  return (
    <details>
      <summary>Compare last two signed visits</summary>
      <p>{compareNotes(pair[0], pair[1])}</p>
      {pair.slice(0, 2).map((row) => {
        const n = row.records!.at(-1)!;
        return (
          <div className="hint" key={row.id}>
            <b>
              {when(row.date)} · Revision {n.revision}
            </b>
            <p className="prose">{n.summary}</p>
            <p className="prose">{n.instructions}</p>
            {n.medicines.map((m, i) => (
              <p key={i}>
                {m.name} · {m.instructions} · {m.start} · {m.days} days · {m.times.join(', ')}
              </p>
            ))}
            {n.followUp && <p>Follow-up · {n.followUp}</p>}
            {row.id !== v.id && (
              <button className="link" onClick={() => go('visit/' + row.id)}>
                Open signed source
              </button>
            )}
          </div>
        );
      })}
    </details>
  );
}

export function SignedHandoff({ v }: { v: Visit }) {
  const { go, messageDrafts } = useClinic();
  const note = v.records!.at(-1)!;
  const message = [
    'From your signed visit on ' + v.date + ' (revision ' + note.revision + ')',
    note.instructions,
    ...note.medicines.map(
      (m) =>
        m.name +
        ' · ' +
        m.instructions +
        ' · ' +
        m.start +
        ' · ' +
        m.days +
        ' days · ' +
        m.times.join(', ') +
        ' IST',
    ),
    note.followUp ? 'Follow-up requested for ' + note.followUp : '',
  ]
    .filter(Boolean)
    .join('\n');
  return (
    <div className="stack">
      <Comparison v={v} />
      <details>
        <summary>Draft instructions from signed plan</summary>
        <p className="prose">{message}</p>
        {v.followUp && <small>Current follow-up · {v.followUp.status}</small>}
        {message.length > 1500 ? (
          <small>Too long for one message. Review the signed record and compose manually.</small>
        ) : (
          <button
            className="secondary"
            onClick={() => {
              if (!messageDrafts.has(v.id)) messageDrafts.set(v.id, message);
              go('messages?visit=' + v.id);
            }}
          >
            {messageDrafts.has(v.id) ? 'Continue existing draft' : 'Review before sending'}
          </button>
        )}
      </details>
    </div>
  );
}
