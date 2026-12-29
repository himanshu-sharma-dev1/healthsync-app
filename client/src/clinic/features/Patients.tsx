import { useState } from 'react';
import { ArrowUpRight, Search } from 'lucide-react';
import { useClinic, when } from '../api';
import { Avatar, Empty, Heading, Panel, VisitStatus } from '../ui';
import type { Visit } from '../types';

export function Patients() {
  const { visits, go, open } = useClinic();
  const [term, setTerm] = useState('');
  const [filter, select] = useState('all');
  // The server has already scoped this appointment list to the current doctor.
  const patients = new Map<string, Visit[]>();
  for (const v of visits) {
    if (!['confirmed', 'in-progress', 'completed', 'missed'].includes(v.status)) continue;
    const previous = patients.get(v.patient.id) || [];
    previous.push(v);
    patients.set(v.patient.id, previous);
  }
  const results = [...patients.values()]
    .map((rows) => {
      const ordered = rows.slice().sort((a, b) => a.start.localeCompare(b.start));
      const next =
        ordered.find((v) => v.status === 'in-progress') || ordered.find((v) => v.status === 'confirmed');
      const latest = ordered.at(-1)!;
      const signed = ordered.filter((v) => v.records?.length);
      const follow = ordered.find((v) => v.followUp?.status === 'due');
      return { person: latest.patient, next, signed, follow, visit: next ?? latest };
    })
    .filter(
      (p) =>
        p.person.name.toLowerCase().includes(term.trim().toLowerCase()) &&
        (filter === 'all' || (filter === 'visits' && p.next) || (filter === 'follow' && p.follow)),
    )
    .sort((a, b) => a.person.name.localeCompare(b.person.name));
  return (
    <>
      <Heading title="Patients" sub="People with a confirmed or previous visit with you." />
      <Panel>
        <div className="record-tools">
          <div className="search">
            <Search />
            <input
              type="search"
              aria-label="Search my patients"
              placeholder="Find a patient by name"
              value={term}
              onChange={(e) => setTerm(e.target.value)}
            />
          </div>
          <select aria-label="Patient list" value={filter} onChange={(e) => select(e.target.value)}>
            <option value="all">All my patients · {patients.size}</option>
            <option value="visits">With an open visit</option>
            <option value="follow">Follow-up outstanding</option>
          </select>
        </div>
        {results.map(({ person, visit, next, signed, follow }) => (
          <div className="item wrap person-row" key={person.id}>
            <Avatar name={person.name} />
            <div className="grow">
              <b>{person.name}</b>
              <small>
                {next ? 'Next or ongoing' : 'Last visit'} · {when(visit.date)} · {visit.time} IST
              </small>
              <small>
                {signed.length} signed {signed.length === 1 ? 'visit' : 'visits'}
                {follow?.followUp ? ' · Follow-up ' + when(follow.followUp.date) : ''}
              </small>
            </div>
            <VisitStatus v={visit} />
            <div className="wrap">
              {!!signed.length && (
                <button className="link" onClick={() => go('records?patient=' + person.id)}>
                  Signed history
                </button>
              )}
              {follow && (
                <button className="link" onClick={() => open(follow)}>
                  Review follow-up
                </button>
              )}
              <button className="secondary" onClick={() => open(visit)}>
                Open visit <ArrowUpRight />
              </button>
            </div>
          </div>
        ))}
        {!results.length && (
          <Empty
            title={patients.size ? 'No matching patients' : 'Your patients will appear after booking'}
          />
        )}
      </Panel>
    </>
  );
}
