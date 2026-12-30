import { ReviewAssignment } from './BriefingDetails';
import { useState, useEffect, useRef } from 'react';
import { api, stamp, useAction, useClinic } from '../api';
import { Panel, Problem } from '../ui';
type Item = { issue: string; owner: string; action: string; path: string };
type Case = {
  canClaim: boolean;
  id: string;
  patient: string;
  date: string;
  time: string;
  items: Item[];
  last?: string;
};
type Report = { cases: Case[]; yesterday: string; checkedAt: string };
export function Coordination({ request }: { request?: { day: string } }) {
  const { go, me } = useClinic();
  const [report, setReport] = useState<Report>();
  const [day, setDay] = useState('all');
  const [changed, setChanged] = useState<Case[]>([]);
  const { busy, error, run } = useAction();

  const check = (period: string) =>
    run(async () => {
      const next = await api<Report>('/agent/coordination?day=' + period);
      setChanged(
        day === period ? report?.cases.filter((c) => !next.cases.some((n) => n.id === c.id)) || [] : [],
      );
      setDay(period);
      setReport(next);
    });
  const anchor = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (request && ['doctor', 'admin'].includes(me.role)) {
      check(request.day);
      anchor.current?.scrollIntoView({ block: 'center' });
    }
  }, [request]);
  if (!['doctor', 'admin'].includes(me.role)) return null;
  return (
    <Panel title="Care coordination">
      <div ref={anchor} />
      <p>
        Check open work across visits.{' '}
        {me.role === 'admin'
          ? 'Includes delivery and payment exceptions.'
          : 'Includes unanswered patient messages and missing reminder schedules.'}
      </p>
      <div className="wrap">
        <button className="secondary" disabled={busy} onClick={() => check('yesterday')}>
          Who needs attention from yesterday?
        </button>
        <button className="secondary" disabled={busy} onClick={() => check('all')}>
          Check all visits
        </button>
        {report && (
          <button className="link" disabled={busy} onClick={() => check(day)}>
            Verify again
          </button>
        )}
      </div>
      <Problem error={error} />
      {report && (
        <div className="stack">
          <small role="status">
            {report.cases.length} visits with open work · {day === 'all' ? 'All dates' : report.yesterday} ·
            Checked {stamp(report.checkedAt)} IST
          </small>
          {changed.map((c) => (
            <button key={c.id} className="link" onClick={() => go('visit/' + c.id)}>
              {c.patient} · No longer flagged · Check visit history
            </button>
          ))}
          {report.cases.map((c) => (
            <details key={c.id} className="hint">
              <summary>
                {c.patient} · {c.date} {c.time} · {c.items.length} open
              </summary>
              {c.items.map((item, i) => (
                <button key={i} className="item" onClick={() => go(item.path)}>
                  <span className="grow">
                    {item.issue}
                    <small>Owner · {item.owner}</small>
                  </span>
                  {item.action} ↗
                </button>
              ))}
              {c.canClaim && <ReviewAssignment id={c.id} label={c.patient + ' · ' + c.date} />}
              <button className="link" onClick={() => go('visit/' + c.id)}>
                Visit history · {c.last || 'Open record'}
              </button>
            </details>
          ))}
        </div>
      )}
    </Panel>
  );
}
