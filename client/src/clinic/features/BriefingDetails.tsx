import { TraceGraph } from './TraceGraph';
import { useState } from 'react';
import { api, appointment, useAction, useClinic } from '../api';
import type { Visit } from '../types';
import { Problem } from '../ui';

export type TraceEntry = {
  kind: 'planner' | 'queue';
  key: string;
  status: 'ok' | 'failed' | 'invalid' | 'recovered';
  elapsedMs: number;
  total?: number;
  tokens?: number;
};

export function Execution({ trace }: { trace?: TraceEntry[] }) {
  if (!trace?.length) return null;
  return (
    <details>
      <summary>Execution details · {trace.length} steps</summary>
      <TraceGraph trace={trace} />
    </details>
  );
}

export function ReviewAssignment({ id, label }: { id: string; label: string }) {
  const { me } = useClinic();
  const [state, setState] = useState<'suggested' | 'review' | 'verify' | 'assigned' | 'changed'>('suggested');
  const { busy, run, error } = useAction();
  const verify = async () => {
    const visit = await api<Visit>(appointment(id));
    const owner = visit.followUp?.outreach.owner;
    setState(owner?.id === me.id ? 'assigned' : 'changed');
  };
  const approve = () =>
    run(async () => {
      setState('verify');
      try {
        await api(appointment(id, 'outreach'), { action: 'claim' });
      } catch {
        // A response may be lost after the database commits. Only repeat the read.
      }
      await verify();
    });
  return (
    <div className="agent-review" role="group" aria-label={'Assignment for ' + label}>
      {state === 'suggested' && (
        <button className="link" onClick={() => setState('review')}>
          Review assignment
        </button>
      )}
      {state === 'review' && (
        <>
          <small>Take responsibility for this follow-up as {me.name}? No invitation will be sent.</small>
          <button className="link" disabled={busy} onClick={approve}>
            Approve assignment
          </button>
          <button className="link" disabled={busy} onClick={() => setState('suggested')}>
            Cancel
          </button>
        </>
      )}
      {state === 'verify' &&
        (busy ? (
          <small>Verifying ownership…</small>
        ) : (
          <button className="link" onClick={() => run(verify)}>
            Check ownership again
          </button>
        ))}
      {state === 'assigned' && (
        <small role="status">Assigned to you. Open the visit to arrange outreach.</small>
      )}
      {state === 'changed' && (
        <small role="status">Assignment unconfirmed. Open the visit for the current status.</small>
      )}
      <Problem error={error} />
    </div>
  );
}
