import { useState } from 'react';
import { Search } from 'lucide-react';
import type { Visit } from '../types';
import { VisitList, More } from '../ui';
import { when } from '../api';

// Filter only the appointment details already visible to this member of staff.
export function useQueueSearch(rows: Visit[], desk = false) {
  const [query, set] = useState('');
  const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const results = !terms.length
    ? rows
    : rows.filter((v) => {
        const fields = [v.patient.name, v.time, v.date, when(v.date)];
        if (desk) fields.push(v.doctor.name);
        const text = fields.join(' ').toLowerCase();
        return terms.every((word) => text.includes(word));
      });
  const input = (
    <div className="search">
      <Search aria-hidden />
      <input
        type="search"
        aria-label={desk ? 'Find an open visit' : 'Find in patient queue'}
        placeholder={desk ? 'Patient, doctor, date or time' : 'Patient, date or time'}
        value={query}
        onChange={(event) => set(event.target.value)}
      />
    </div>
  );
  return { results, input, active: Boolean(terms.length), clear: () => set('') };
}

export function FrontDeskQueue({ visits }: { visits: Visit[] }) {
  const search = useQueueSearch(visits, true);
  const waiting = visits
    .filter((v) => v.status === 'confirmed' && !!v.checkedInAt)
    .sort((a, b) => a.checkedInAt!.localeCompare(b.checkedInAt!));
  return (
    <section className="panel stack" aria-label="Front desk queue">
      <div className="panel-head">
        <h2>
          {search.active
            ? 'Open visits · ' + search.results.length
            : 'Waiting to be seen · ' + waiting.length}
        </h2>
        <More to="appointments">All visits</More>
      </div>
      {search.input}
      {search.active ? (
        <VisitList rows={search.results} empty="No matching open visits" />
      ) : waiting.length ? (
        <VisitList rows={waiting} />
      ) : (
        <small>No patients waiting. Search all open visits above.</small>
      )}
    </section>
  );
}
