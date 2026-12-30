import { useState } from 'react';
import { ArrowDown, Check, RotateCcw, AlertCircle, Sparkles, Database } from 'lucide-react';
import type { TraceEntry } from './BriefingDetails';
import { title } from '../api';
import './trace.css';

const matches = (count: number) => count + (count === 1 ? ' match' : ' matches');
const label = (e: TraceEntry) =>
  e.kind === 'queue' ? title(e.key) : e.key === 'plan' ? 'Select queues' : 'Prioritize results';
export function TraceGraph({ trace }: { trace: TraceEntry[] }) {
  const [index, select] = useState(0);
  const current = trace[index] || trace[0];
  const longest = Math.max(1, ...trace.map((e) => e.elapsedMs));
  const failed = trace.filter((e) => ['failed', 'invalid'].includes(e.status)).length;
  return (
    <div className="execution-map">
      <div className="split">
        <b>Execution path</b>
        <small>
          {trace.filter((e) => e.kind === 'queue').length} reads · {failed} failed or invalid attempts
        </small>
      </div>
      <div className="execution-layout">
        <ol aria-label="Execution sequence" className="agent-trace flow-path">
          {trace.map((e, i) => {
            const Icon = e.status === 'recovered' ? RotateCcw : e.status === 'ok' ? Check : AlertCircle;
            return (
              <li key={i} data-state={e.status}>
                {i > 0 && <ArrowDown className="flow-edge" aria-hidden="true" />}
                <button type="button" aria-pressed={i === index} onClick={() => select(i)}>
                  <span className="flow-icon">
                    <Icon size={15} />
                  </span>
                  <span className="flow-text">
                    <b>
                      {i + 1}. {label(e)}
                    </b>
                    <small>
                      {e.status === 'ok' ? 'Completed' : title(e.status)}
                      {e.total !== undefined ? ' · ' + matches(e.total) : ''}
                    </small>
                    <span
                      className="flow-bar"
                      style={{ width: Math.max(1, (100 * e.elapsedMs) / longest) + '%' }}
                    />
                  </span>
                  <small>{e.elapsedMs} ms</small>
                </button>
              </li>
            );
          })}
        </ol>
        <aside className="flow-inspector" aria-live="polite">
          {current.kind === 'planner' ? <Sparkles /> : <Database />}
          <small>
            Step {trace.indexOf(current) + 1} of {trace.length} ·{' '}
            {current.kind === 'planner' ? 'Model call' : 'Local read'}
          </small>
          <h3>{label(current)}</h3>
          <p>
            {current.status === 'failed'
              ? 'The operation did not return a usable result.'
              : current.status === 'invalid'
                ? 'The planner response was rejected.'
                : current.status === 'recovered'
                  ? 'A fresh read succeeded after a failed attempt.'
                  : current.kind === 'planner'
                    ? 'The tool selection passed validation.'
                    : 'Read the authorized worklist.'}
          </p>
          <b>{current.elapsedMs} ms</b>
          <small>
            {current.kind === 'planner'
              ? current.tokens === undefined
                ? 'Token count unavailable'
                : current.tokens + ' tokens'
              : current.total === undefined
                ? 'No count available'
                : matches(current.total)}
          </small>
          <small>Bars compare elapsed time with the longest step.</small>
        </aside>
      </div>
    </div>
  );
}
