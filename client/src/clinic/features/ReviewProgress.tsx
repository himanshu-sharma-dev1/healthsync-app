import { useState } from 'react';
import { api, stamp, title, useAction, useData } from '../api';
import { Problem } from '../ui';
import scores from './benchmark.json';
import './review.css';

type Progress = {
  revision: string | null;
  total: number;
  rows: { key: string; total: number; at: string }[];
};
const path = '/agent/checkpoint';
export function ReviewProgress() {
  const { data, error } = useData<Progress>(path, 0);
  const { run, busy, error: failure } = useAction();
  if (error) return <Problem error="Could not load review progress." />;
  if (!data) return null;
  const done = data.rows.length;
  const complete = done === data.total;
  return (
    <details className="review-progress">
      <summary>
        Worklist review · {done} of {data.total}
      </summary>
      <div className="review-body">
        <h3>{complete ? 'Review complete' : done ? 'Continue your review' : 'Review in batches'}</h3>
        <p>
          Check up to three local worklists at a time. Saved counts reflect the time checked. This account can
          resume for seven days.
        </p>
        <progress aria-label="Worklists checked" value={done} max={data.total} />
        {data.rows.map((row) => (
          <div className="review-line" key={row.key}>
            <strong>{title(row.key)}</strong>
            <small>{stamp(row.at)} IST</small>
            <b>{row.total}</b>
          </div>
        ))}
        <button
          className="secondary"
          disabled={busy}
          onClick={() => run(() => api(path, { revision: data.revision, restart: complete }))}
        >
          {busy ? 'Checking…' : complete ? 'Start new review' : done ? 'Resume review' : 'Start review'}
        </button>
        <Problem error={failure} />
      </div>
    </details>
  );
}
type Run = {
  at: string;
  elapsedMs: number;
  sampleOnly: boolean;
  fallback: boolean;
  incomplete?: boolean;
  tokens?: { total: number };
};
export function Performance({ runs }: { runs: Run[] }) {
  const [group, setGroup] = useState('all');
  const largest = Math.max(1, ...runs.map((row) => row.elapsedMs));
  return (
    <details className="review-progress performance">
      <summary>AI performance &amp; search evaluations</summary>
      <div className="review-body">
        <h3>Briefing latency (ms)</h3>
        <small>
          {runs.length
            ? 'Recent runs · oldest first · up to seven days'
            : 'Run a briefing to start collecting timings.'}
        </small>
        <div className="review-chart">
          {[...runs].reverse().map((row) => (
            <div key={row.at} title={stamp(row.at) + ' IST'}>
              <small>{row.elapsedMs}</small>
              <i
                style={{ height: Math.max(3, (70 * row.elapsedMs) / largest) }}
                data-cloud={row.sampleOnly}
              />
              <small>{row.sampleOnly ? 'S' : 'L'}</small>
            </div>
          ))}
        </div>
        {[false, true].map((sample) => {
          const set = runs.filter((row) => row.sampleOnly === sample);
          if (!set.length) return null;
          const measured = set.filter((row) => row.tokens);
          return (
            <div key={String(sample)} className="review-series">
              <b>
                {sample ? 'S · Sample planner' : 'L · Local'} · {set.length}{' '}
                {set.length === 1 ? 'run' : 'runs'}
              </b>
              <small>
                {Math.round(set.reduce((sum, row) => sum + row.elapsedMs, 0) / set.length)} ms average ·{' '}
                {set.filter((r) => r.incomplete).length} incomplete · {set.filter((r) => r.fallback).length}{' '}
                fallbacks
                {measured.length
                  ? ' · ' + measured.reduce((sum, r) => sum + r.tokens!.total, 0) + ' recorded tokens'
                  : ''}
              </small>
            </div>
          );
        })}
        <div className="split">
          <h3>Search benchmark</h3>
          <select aria-label="Evaluation set" value={group} onChange={(e) => setGroup(e.target.value)}>
            <option value="all">All cases</option>
            {Object.keys(scores[0].groups).map((k) => (
              <option key={k} value={k}>
                {title(k)}
              </option>
            ))}
          </select>
        </div>
        {scores.map((s) => {
          const groups = Object.entries(s.groups).filter(([name]) => group === 'all' || group === name);
          const [hits, total] = groups.reduce(([a, b], [, [n, d]]) => [a + n, b + d], [0, 0]);
          return (
            <div className="review-score" key={s.label}>
              <div className="split">
                <b>{s.label}</b>
                <span>
                  {hits} / {total}
                </span>
              </div>
              <progress aria-label={s.label} value={hits} max={total} />
            </div>
          );
        })}
        <small>
          Offline snapshot · fictional records. First result or correct abstention. These cases guided search
          improvements and do not measure clinical accuracy.
        </small>
      </div>
    </details>
  );
}
