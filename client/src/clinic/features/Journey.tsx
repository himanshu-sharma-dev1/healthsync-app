import { useState } from 'react';
import { stamp, useClinic, useData, when } from '../api';
import { Panel, Problem } from '../ui';
import type { Worklist } from './Care';
import type { Visit } from '../types';

type Entry = { at: string; label: string; path: string; detail?: string };
export function compareNotes(current: Visit, previous: Visit) {
  const a = current.records!.at(-1)!,
    b = previous.records!.at(-1)!;
  const changes = [];
  if (a.instructions !== b.instructions) changes.push('Directions differ');
  if (a.summary !== b.summary) changes.push('Summary differs');
  if (a.followUp !== b.followUp) changes.push('Follow-up date differs');
  if (JSON.stringify(a.medicines) !== JSON.stringify(b.medicines))
    changes.push('Prescription entries differ');
  return changes.join(' · ') || 'No differences in the four signed fields';
}
export function Journey() {
  const { visits, go } = useClinic();
  const { data, error } = useData<Worklist>('/care', 15000);
  const [question, setQuestion] = useState('Recent activity');
  const [limit, setLimit] = useState(6);
  const signed = visits.filter((v) => v.records?.length).sort((a, b) => b.start.localeCompare(a.start));
  const entries: Entry[] = [],
    taken: Entry[] = [],
    reports: Entry[] = [];
  for (const v of visits) {
    const path = 'visit/' + v.id;
    for (const n of v.records || [])
      entries.push({
        at: n.signedAt,
        label:
          'Dr. ' +
          v.doctor.name +
          ' · Signed visit · Revision ' +
          n.revision +
          (n.medicines.length ? ' · Prescription' : '') +
          (n.followUp ? ' · Follow-up ' + n.followUp : ''),
        path,
      });
    for (const d of v.doses || [])
      if (d.reportedAt) {
        const e = {
          at: d.reportedAt,
          label: d.name + ' · Recorded ' + d.status,
          path: 'medicines?entry=' + d.id,
        };
        entries.push(e);
        if (d.status === 'taken') taken.push(e);
      }
    for (const m of v.messages || [])
      entries.push({
        at: m.at,
        label:
          m.sender === 'doctor' ? 'Message from Dr. ' + v.doctor.name : 'Message to Dr. ' + v.doctor.name,
        path: 'messages?visit=' + v.id,
      });
    if (v.receipt)
      entries.push({ at: v.receipt.paidAt, label: 'Payment receipt · ' + v.receipt.number, path });
    if (v.receipt?.refundedAt) entries.push({ at: v.receipt.refundedAt, label: 'Refund recorded', path });
    for (const e of v.events)
      if (/consultation|check.in|follow.up|reschedul/i.test(e.action))
        entries.push({ at: e.at, label: e.action + ' · Dr. ' + v.doctor.name, path });
  }
  for (const o of data?.orders || []) {
    const path = 'care?view=labs&item=' + o.id;
    if (o.status !== 'reviewed') reports.push({ at: o.updatedAt, label: o.test + ' · ' + o.status, path });
    for (const r of o.reports || [])
      if (r.review)
        entries.push({ at: r.review.at, label: o.test + ' · Report released · v' + r.version, path });
  }
  const next = visits
    .filter((v) => v.status === 'confirmed' && Date.parse(v.start) > Date.now())
    .sort((a, b) => a.start.localeCompare(b.start))[0];
  const notes = signed
    .slice(0, 2)
    .map((v) => ({
      at: v.records!.at(-1)!.signedAt,
      label: 'Dr. ' + v.doctor.name + ' · ' + when(v.date),
      detail: v.records!.at(-1)!.instructions,
      path: 'visit/' + v.id,
    }));
  const compare = 'What changed since my previous visit?';
  const choices: Record<string, Entry[]> = {
    'Recent activity': entries,
    [compare]: notes,
    'Which reports are pending?': reports,
    'What were my latest instructions?': notes.slice(0, 1),
    'When is my next appointment?': next
      ? [{ at: next.start, label: 'Dr. ' + next.doctor.name, path: 'visit/' + next.id }]
      : [],
    'Which medicines did I record as taken?': taken,
  };
  const rows = choices[question];
  if (question !== compare) rows.sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
  return (
    <Panel title="My health journey">
      <select
        aria-label="Ask my timeline"
        value={question}
        style={{ maxWidth: '100%' }}
        onChange={(e) => {
          setQuestion(e.target.value);
          setLimit(6);
        }}
      >
        {Object.keys(choices).map((q) => (
          <option key={q}>{q}</option>
        ))}
      </select>
      {error && <Problem error="Reports unavailable. Other visit records are shown." />}
      {question === compare && (
        <p>
          {notes.length === 2
            ? compareNotes(signed[0], signed[1])
            : 'Two signed visits are needed for comparison.'}
        </p>
      )}
      {!rows.length && <p>{!data ? 'Report checks incomplete.' : 'No matching entries in your records.'}</p>}
      {rows.slice(0, limit).map((e, i) => (
        <button key={i} className="item" onClick={() => go(e.path)}>
          <span className="grow">
            <small>{stamp(e.at)} IST</small>
            {e.label}
            {e.detail && (
              <span className="prose" style={{ display: 'block', overflowWrap: 'anywhere' }}>
                {e.detail}
              </span>
            )}
          </span>
          ↗
        </button>
      ))}
      {rows.length > limit && (
        <button className="link" onClick={() => setLimit(limit + 12)}>
          Show older entries
        </button>
      )}
    </Panel>
  );
}
