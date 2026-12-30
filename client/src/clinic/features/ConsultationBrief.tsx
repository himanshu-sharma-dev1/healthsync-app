import { Comparison } from './Copilot';
import { ArrowUpRight, Sparkles } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { appointment, title, useClinic, useData, when } from '../api';
import { Panel, Problem } from '../ui';
import type { Background, Visit } from '../types';

type VisitBrief = {
  asOf: string;
  latest?: { id: string; date: string; summary: string; instructions: string; revision: number };
  schedules: { visitId: string; date: string; name: string; start: string; end: string; times: string[] }[];
  pending: { visitId: string; order: string; test: string; status: string }[];
  followUps: { visitId: string; date: string }[];
  intake: { missing: { key: string; label: string }[] };
};
export function ConsultationBrief({ v }: { v: Visit }) {
  const navigate = useNavigate();
  const { go } = useClinic();
  const profile = useData<Background>(appointment(v.id, 'background'));
  const { data, error } = useData<VisitBrief>('/agent/visit/' + v.id + '/brief', 15000);
  const view = (id: string) => navigate('/doctor/visit/' + id, { state: { returnVisit: v.id } });
  return (
    <Panel
      title="Consultation brief"
      action={
        <small className="engine-label">
          <Sparkles size={13} /> Local
        </small>
      }
      className="consult-brief"
    >
      <div className="stack">
        <small>Based on this intake, the patient’s profile and your own visits with them.</small>
        <Problem error={profile.error?.message || error?.message} />
        {profile.data && (
          <div className="brief-profile">
            <small>Patient-reported allergies</small>
            <b>{profile.data.allergies?.join(', ') || 'Not provided'}</b>
            <details>
              <summary>Patient-reported background</summary>
              <p>Conditions · {profile.data.conditions?.join(', ') || 'Not provided'}</p>
              <p className="prose">{profile.data.medicalHistory || 'No history provided.'}</p>
            </details>
          </div>
        )}
        {data && (
          <>
            {data.latest ? (
              <div>
                <small>
                  Last signed note · {when(data.latest.date)} · Revision {data.latest.revision}
                </small>
                <p className="prose">{data.latest.summary}</p>
                <small>Previous instructions</small>
                <p className="prose">{data.latest.instructions}</p>
                <Comparison v={v} />
                <button className="link" onClick={() => view(data.latest!.id)}>
                  Review source & directions <ArrowUpRight />
                </button>
              </div>
            ) : (
              <p>First visit with you. No earlier signed notes.</p>
            )}
            <div>
              <b>Reminder schedules · {when(data.asOf)}</b>
              {data.schedules.length ? (
                data.schedules.map((m, i) => (
                  <button key={i} className="item" onClick={() => view(m.visitId)}>
                    <span className="grow">
                      {m.name}
                      <small>
                        {m.times.join(' · ')} IST through {when(m.end)} · Signed visit {when(m.date)}
                      </small>
                    </span>
                    <ArrowUpRight />
                  </button>
                ))
              ) : (
                <p>None scheduled today in these records.</p>
              )}
              <small>Confirm current medicines with the patient.</small>
            </div>
            {(data.pending.length > 0 || data.followUps.length > 0) && (
              <div>
                <b>Open handoffs</b>
                {data.pending.map((p) => (
                  <button className="link" key={p.order} onClick={() => go('care?view=labs&item=' + p.order)}>
                    {p.test} · {title(p.status)} <ArrowUpRight />
                  </button>
                ))}
                {data.followUps.map((f) => (
                  <button className="link" key={f.visitId} onClick={() => view(f.visitId)}>
                    Follow-up requested for {when(f.date)} <ArrowUpRight />
                  </button>
                ))}
              </div>
            )}
            {!!data.intake.missing.length && (
              <details>
                <summary>Questions to clarify · {data.intake.missing.length}</summary>
                <small>These details may be absent from the intake. Confirm directly.</small>
                {data.intake.missing.map((q) => (
                  <p key={q.key}>{q.label}</p>
                ))}
              </details>
            )}
          </>
        )}
      </div>
    </Panel>
  );
}
