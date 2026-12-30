import { ReviewProgress, Performance } from './ReviewProgress';
import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ArrowUpRight, ChevronRight, ListChecks, LoaderCircle, Sparkles } from 'lucide-react';
import { api, stamp, title, useAction, useClinic, useData } from '../api';
import { Panel, Problem } from '../ui';

import { Execution, ReviewAssignment, type TraceEntry } from './BriefingDetails';
type Brief = {
  trace?: TraceEntry[];
  incomplete?: boolean;
  focus: string;
  engine: string;
  fallback: boolean;
  sampleOnly: boolean;
  elapsedMs: number;
  comparedAt?: string;
  calls: number;
  tokens?: { input: number; output: number; total: number; measuredCalls: number };
  at: string;
  steps: { label: string; keys: string[] }[];
  cards: {
    title: string;
    key: string;
    total: number;
    change?: number;
    sources: { label: string; path: string; claimId?: string }[];
  }[];
};
const choices = [
  ['shift', 'Overview'],
  ['handoffs', 'Handoffs'],
  ['outstanding', 'Outstanding work'],
];
type Past = Omit<Brief, 'steps' | 'cards'> & { counts: { key: string; total: number }[] };
function Usage({ run }: { run: Brief | Past }) {
  if (!run.calls) return <small>No model calls · {run.elapsedMs} ms</small>;
  return (
    <small>
      {run.calls} model {run.calls === 1 ? 'call' : 'calls'} · {run.elapsedMs} ms ·{' '}
      {run.tokens
        ? run.tokens.total +
          ' total tokens (' +
          run.tokens.input +
          ' input, ' +
          run.tokens.output +
          ' response)' +
          (run.tokens.measuredCalls < run.calls ? ' · partial usage' : '')
        : 'Token count unavailable'}
    </small>
  );
}
function RecentRuns({ retry, busy, cloud }: { retry: (r: Past) => void; busy: boolean; cloud: boolean }) {
  const { me } = useClinic();
  const { data, error } = useData<Past[]>('/agent/runs', 0);
  if (error) return <Problem error="Could not load recent runs." />;
  if (!data?.length) return me.role === 'patient' ? null : <Performance runs={[]} />;
  return (
    <>
      {me.role !== 'patient' && <Performance runs={data} />}
      <details className="recent-briefs">
        <summary>Recent briefings · {data.length}</summary>
        <small>
          Up to eight runs from this account over seven days. Only counts, scope and run details are kept.
        </small>
        {data.map((r, i) => (
          <div className="brief-step" key={i}>
            <div className="grow">
              <b>
                {choices.find((c) => c[0] === r.focus)?.[1]} · {stamp(r.at)} IST
              </b>
              <small>
                {r.engine === 'local' ? 'Local checks' : r.engine}
                {r.sampleOnly ? ' · Sample cases' : ''}
                {r.fallback ? ' · Fallback' : ''} · {r.counts.length} queues checked
              </small>
            </div>
            <Usage run={r} />
            <div className="agent-history">
              {r.incomplete && <small>Incomplete check</small>}
              <Execution trace={r.trace} />
              {(r.incomplete || r.fallback) && (!r.sampleOnly || cloud) && (
                <button className="link" disabled={busy} onClick={() => retry(r)}>
                  {r.sampleOnly ? 'Retry Gemini on samples' : 'Retry local checks'}
                </button>
              )}
            </div>
          </div>
        ))}
      </details>
    </>
  );
}
export function Briefing() {
  const { me, go, config } = useClinic();
  const [params] = useSearchParams();
  const [focus, setFocus] = useState(choices.find((c) => c[0] === params.get('focus'))?.[0] ?? 'shift');
  const [useGemini, setGemini] = useState(false);
  const [result, setResult] = useState<Brief>();
  const { busy, error, run } = useAction();
  const cloud = config.sandbox && me.demo && me.role !== 'patient' && config.agentPlanner;
  const check = (target = focus, samples = useGemini) =>
    run(async () => {
      setFocus(target);
      setGemini(samples);
      setResult(undefined);
      setResult(
        await api<Brief>('/agent/briefing', { focus: target, mode: cloud && samples ? 'examples' : 'local' }),
      );
    });
  return (
    <Panel className="briefing">
      <div className="brief-intro">
        <span className="tile">
          <Sparkles />
        </span>
        <div className="grow">
          <h2>{me.role === 'patient' ? 'My care briefing' : 'Shift briefing'}</h2>
          <p>Check open work, see what needs attention and jump to the original records.</p>
        </div>
        <div className="wrap">
          <select
            aria-label="Briefing focus"
            value={focus}
            disabled={busy}
            onChange={(e) => {
              setFocus(e.target.value);
              setResult(undefined);
            }}
          >
            {choices.map(([key, text]) => (
              <option key={key} value={key}>
                {text}
              </option>
            ))}
          </select>
          <button className="primary" disabled={busy} onClick={() => check()}>
            {busy ? <LoaderCircle className="spin" /> : <ListChecks />}
            {busy ? 'Checking…' : 'Run briefing'}
          </button>
        </div>
      </div>
      {cloud && (
        <div className="cloud-choice">
          <label className="checkbox">
            <input
              type="checkbox"
              disabled={busy}
              checked={useGemini}
              onChange={(e) => {
                setGemini(e.target.checked);
                setResult(undefined);
              }}
            />
            Use Gemini 3.5 Flash-Lite for fictional samples only
          </label>
          <small>
            For adult staff exploring the project. Only the role, selected focus, queue names and sample
            counts go to Google. Leave this off for a local check that includes new visits.
          </small>
        </div>
      )}
      <Problem error={error} />
      {busy && (
        <p role="status" className="spaced">
          Checking read-only worklists. No changes will be made.
        </p>
      )}
      {result && (
        <div className="brief-result" aria-live="polite">
          <div className="wrap">
            <b className="engine-label">{result.engine === 'local' ? 'Local checks' : result.engine}</b>
            <small>
              {result.sampleOnly ? 'Fictional samples only' : 'Your workspace'} · {stamp(result.at)} ·{' '}
              {(result.elapsedMs / 1000).toFixed(2)}s
            </small>
          </div>
          {result.fallback && (
            <p>Gemini planning was interrupted. Showing local checks for the example cases.</p>
          )}
          {result.incomplete && (
            <p role="alert">
              Incomplete check. Unavailable queues after retry ·{' '}
              {result.trace
                ?.filter((t) => t.kind === 'queue' && !result.cards.some((c) => c.key === t.key))
                .map((t) => title(t.key))
                .filter((k, i, a) => a.indexOf(k) === i)
                .join(', ')}
              . Run the briefing again to refresh.
            </p>
          )}
          {result.comparedAt && (
            <small>
              Changes compare matching queues with the {stamp(result.comparedAt)} IST check for this focus and
              scope.
            </small>
          )}
          <div className="brief-cards">
            {result.cards.map((c) => (
              <div key={c.key}>
                <div className="split">
                  <strong>{c.total}</strong>
                  {c.change !== undefined && (
                    <small className="queue-diff">
                      {c.change === 0
                        ? 'No change'
                        : (c.change > 0 ? '+' : '') + c.change + ' since last check'}
                    </small>
                  )}
                </div>
                <h3>{c.title}</h3>
                {c.sources.slice(0, 5).map((s, i) => (
                  <div key={s.path + i}>
                    <button className="link" onClick={() => go(s.path)}>
                      {s.label}
                      <ArrowUpRight />
                    </button>
                    {s.claimId && <ReviewAssignment id={s.claimId} label={s.label} />}
                  </div>
                ))}
                {c.total > c.sources.length && <small>Showing the first {c.sources.length} matches.</small>}
              </div>
            ))}
          </div>
          <details>
            <summary>How this was checked</summary>
            <Usage run={result} />
            <Execution trace={result.trace} />
            {result.steps.map((step, i) => (
              <div className="brief-step" key={i}>
                <b>{step.label}</b>
                <small>
                  {step.keys.map((k) => result.cards.find((c) => c.key === k)?.title || title(k)).join(' · ')}
                </small>
              </div>
            ))}
            <small>
              All counts and links come from local records. The assistant has read-only access and can’t make
              care decisions.
            </small>
          </details>
        </div>
      )}
      <ReviewProgress />
      <RecentRuns busy={busy} cloud={!!cloud} retry={(r) => check(r.focus, r.sampleOnly)} />
    </Panel>
  );
}

type Review = { revision: number; findings: { kind: string; text: string; sourceId?: string }[] };
export function ReviewChecks({ visitId, revision }: { visitId: string; revision: number }) {
  const { data, error, isFetching } = useData<Review>(
    '/agent/visit/' + visitId + '/review?version=' + revision,
    0,
  );
  const { go } = useClinic();
  return (
    <div className="review-checks">
      <h3>
        <ListChecks /> Prescription & note checks
      </h3>
      {isFetching ? (
        <p>Checking this version…</p>
      ) : error || data?.revision !== revision ? (
        <Problem error="Checks unavailable for this version. Review the current record manually." />
      ) : data.findings.length ? (
        data.findings.map((r, i) => (
          <div key={i} className="finding">
            <mark>{r.text}</mark>
            {r.sourceId && (
              <button type="button" className="link" onClick={() => go('visit/' + r.sourceId)}>
                Open signed visit
                <ChevronRight />
              </button>
            )}
          </div>
        ))
      ) : (
        <p>No issues found by the limited checks.</p>
      )}
      <small>
        Checks exact allergy names, overlapping reminder times and missing fields. It does not evaluate
        dosing, interactions or clinical safety. Review the source before signing.
      </small>
    </div>
  );
}
