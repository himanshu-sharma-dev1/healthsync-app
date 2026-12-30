import { useState } from 'react';
import { api, appointment, stamp, useAction, useClinic } from '../api';
import { Problem } from '../ui';
type Result = {
  query?: string;
  engine?: string;
  sources: { id: string; date: string; revision: number; field: string; text: string }[];
  comparison?: { text: string; sources: { id: string; label: string }[] };
};
export function RelatedEvidence({ id }: { id: string }) {
  const { go, visits } = useClinic();
  const { busy, error, run } = useAction();
  const [data, set] = useState<Result>();
  return (
    <div className="stack">
      <button
        className="link"
        disabled={busy}
        onClick={() =>
          run(async () => {
            set(undefined);
            set(await api<Result>(appointment(id, 'related-evidence'), {}));
          })
        }
      >
        {busy ? 'Searching signed history…' : 'Find past notes related to this intake'}
      </button>
      <Problem error={error} />
      {data && (
        <div className="hint">
          <small>Local search · {data.engine || 'No search results'} · Open each source to verify</small>
          <p className="prose">{data.query || 'No intake to compare.'}</p>
          {data.sources.length === 0 && <small>No related signed passages found.</small>}
          {data.sources.map((s) => {
            const current = visits.find((v) => v.id === s.id)?.records?.at(-1);
            return (
              <button key={s.id + s.field} className="item" onClick={() => go('visit/' + s.id)}>
                <span className="grow">
                  <small>
                    {s.date} · {s.field} · Revision {s.revision}
                  </small>
                  {current?.revision === s.revision ? s.text : 'Refresh to check the latest revision.'}
                </span>
                ↗
              </button>
            );
          })}
          {data.comparison && (
            <>
              <p>{data.comparison.text}</p>
              {data.comparison.sources.map((s) => (
                <button className="link" key={s.id} onClick={() => go('visit/' + s.id)}>
                  {s.label} ↗
                </button>
              ))}
            </>
          )}
        </div>
      )}
    </div>
  );
}

type Finding = { at: string; steps: { tool: string; finding: string; path: string }[] };
export function Investigation({ id }: { id: string }) {
  const { go } = useClinic();
  const { busy, error, run } = useAction();
  const [data, set] = useState<Finding>();
  return (
    <div>
      <button
        className="secondary"
        disabled={busy}
        onClick={() =>
          run(async () => {
            set(undefined);
            set(await api<Finding>('/agent/coordination/' + id + '/investigate'));
          })
        }
      >
        {busy ? 'Checking sources…' : 'Investigate case'}
      </button>
      <Problem error={error} />
      {data && (
        <>
          <button
            className="link"
            disabled={busy}
            onClick={() =>
              run(async () => {
                await api('/ai/context', { visitId: id });
                document.getElementById('assistant-question')?.focus();
              })
            }
          >
            Continue in assistant
          </button>
          <small>Local investigation · {stamp(data.at)} IST</small>
          <ol className="agent-trace">
            {data.steps.map((s, i) => (
              <li key={i}>
                <button className="link" onClick={() => go(s.path)}>
                  {s.tool} ↗
                </button>
                <small>{s.finding}</small>
              </li>
            ))}
          </ol>
        </>
      )}
    </div>
  );
}
