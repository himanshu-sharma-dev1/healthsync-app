import { Journey } from './Journey';
import { Exchange, SharedRecords } from './Exchange';
import { Highlight } from './Highlight';
import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowUpRight, CalendarDays, Download, History, Pill, Search, Sparkles } from 'lucide-react';
import { api, appointment, stamp, title, useAction, useClinic, when } from '../api';
import { Dialog, Empty, Heading, Panel, Problem, VisitList } from '../ui';
import type { Visit, Signed } from '../types';
import { download } from './Documents';

function MedicineReports({ v }: { v: Visit }) {
  const { me } = useClinic();
  const [all, expand] = useState(false);
  if (!v.doses?.length || me.role !== 'doctor') return null;
  const past = v.doses.filter((d) => Date.parse(d.at) <= Date.now()).sort((a, b) => b.at.localeCompare(a.at));
  const taken = past.filter((d) => d.status === 'taken').length;
  const skipped = past.filter((d) => d.status === 'skipped').length;
  return (
    <details className="brief-details">
      <summary>Patient-reported medicine log</summary>
      <p>
        {taken} taken · {skipped} skipped · {past.length - taken - skipped} unreported past entries
      </p>
      <small>Across signed revisions. A missing report leaves the outcome unknown.</small>
      {past.slice(0, all ? past.length : 7).map((d) => (
        <div className="item" key={d.id}>
          <div className="grow">
            <b>{d.name}</b>
            <small>
              {stamp(d.at)} IST · Revision {d.revision}
            </small>
            {d.changes?.map((c, i) => (
              <small key={i}>
                {title(c.from)} → {c.to === 'scheduled' ? 'Unreported' : title(c.to)} · {stamp(c.at)}
              </small>
            ))}
          </div>
          <strong>{d.status === 'scheduled' ? 'Unreported' : title(d.status)}</strong>
        </div>
      ))}
      {past.length > 7 && (
        <button type="button" className="link" onClick={() => expand(!all)}>
          {all ? 'Show recent only' : 'Show full log'}
        </button>
      )}
    </details>
  );
}

export function Record({
  v,
  record: r,
  query = '',
  planLinks = false,
}: {
  v: Visit;
  record: Signed;
  query?: string;
  planLinks?: boolean;
}) {
  const { run, error, busy } = useAction();
  const { me, go } = useClinic();
  const currentPrescription = r.medicines.length > 0 && v.records?.at(-1)?.revision === r.revision;
  return (
    <div className="stack record">
      <small>
        {v.sample && <b>Fictional example · </b>}
        Signed by Dr. {r.signedBy} · {stamp(r.signedAt)} · Revision {r.revision}
      </small>
      {r.source === 'assisted' && <small>Reviewed assisted draft · Signed by Dr. {r.signedBy}</small>}
      <p className="prose" id={planLinks ? 'plan-summary' : undefined}>
        <Highlight text={r.summary} query={query} />
      </p>
      <div id={planLinks ? 'plan-instructions' : undefined}>
        <h3>Instructions</h3>
        <p className="prose">
          <Highlight text={r.instructions} query={query} />
        </p>
      </div>
      {r.medicines.length > 0 && (
        <div id={planLinks ? 'plan-prescription' : undefined}>
          <h3>Prescription</h3>
          {r.medicines.map((m, i) => (
            <div className="item" key={i}>
              <Pill />
              <div className="grow">
                <b>
                  <Highlight text={m.name} query={query} />
                </b>
                <p>
                  <Highlight text={m.instructions} query={query} />
                </p>
                <small>
                  {m.times.join(' · ')} IST · {m.days} days from {when(m.start)}
                </small>
              </div>
            </div>
          ))}
        </div>
      )}
      {r.followUp && <p>Follow-up requested for {when(r.followUp)}</p>}
      {v.records?.at(-1)?.revision === r.revision && <MedicineReports v={v} />}
      <div className="wrap">
        <button className="secondary" disabled={busy} onClick={() => run(() => download(v, r))}>
          <Download />
          Download PDF
        </button>
        {currentPrescription && (
          <button className="secondary" disabled={busy} onClick={() => run(() => download(v, r, true))}>
            <Pill /> Download prescription
          </button>
        )}
        {v.records?.at(-1)?.revision === r.revision && <Exchange v={v} />}
        {currentPrescription && me.role === 'patient' && (
          <button className="link" onClick={() => go('medicines?visit=' + v.id)}>
            View medicine schedule <ArrowUpRight />
          </button>
        )}
      </div>
      <Problem error={error} />
    </div>
  );
}

const latest = (v: Visit) => v.records!.at(-1)!;
function VisitStamp({ v }: { v: Visit }) {
  return (
    <span className="visit-stamp">
      <CalendarDays />
      {when(v.date)} · {v.time} IST
    </span>
  );
}

export function Records() {
  const { me, visits, open, config } = useClinic();
  const doctor = me.role === 'doctor';
  const [params, setParams] = useSearchParams();
  const person = doctor ? params.get('patient') : null;
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('');
  const matches = visits.filter((v) => !person || v.patient.id === person);
  const signed = matches.filter((v) => v.records?.length).sort((a, b) => b.start.localeCompare(a.start));
  const patients = new Map(
    visits.filter((v) => v.draft || v.records?.length).map((v) => [v.patient.id, v.patient.name]),
  );
  const visible = signed.filter((v) => {
    const record = latest(v);
    if (
      (filter === 'prescription' && !record.medicines.length) ||
      (filter === 'amended' && v.records!.length === 1) ||
      (filter === 'follow' && !v.followUp)
    )
      return false;
    const haystack = [
      v.patient.name,
      v.doctor.name,
      v.specialty,
      v.date,
      when(v.date),
      record.summary,
      record.instructions,
      ...record.medicines.flatMap((m) => [m.name, m.instructions]),
    ];
    return haystack.join(' ').toLowerCase().includes(query.trim().toLowerCase());
  });
  const drafts = matches.filter((v) => v.draft);
  const filtered = Boolean(query || filter || person);
  return (
    <>
      <Heading
        title={doctor ? 'Clinical records' : 'My records'}
        sub={
          person && patients.has(person)
            ? 'Timeline for ' + patients.get(person)
            : 'Signed consultation summaries, prescriptions and follow-ups'
        }
      >
        <div className="wrap">
          <b role="status" aria-label="Record count" className="record-count">
            {query.trim() || filter ? visible.length + ' of ' : ''}
            {signed.length} signed {signed.length === 1 ? 'visit' : 'visits'}
          </b>
          {!doctor && !!signed.length && <RelatedNotes initial={query} />}
          {filtered && (
            <button
              className="link"
              onClick={() => {
                setFilter('');
                setQuery('');
                setParams({});
              }}
            >
              Clear filters
            </button>
          )}
        </div>
      </Heading>
      {!doctor && <Journey />}
      {doctor && !filtered && <SharedRecords />}
      {doctor && drafts.length > 0 && (
        <Panel title="Unsigned drafts" className="history-drafts">
          <VisitList rows={drafts} />
        </Panel>
      )}
      <div className="record-tools">
        <div className="search">
          <Search />
          <input
            aria-label="Search signed records"
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search your records"
            title="Search names, dates, notes or medicines"
          />
        </div>
        {doctor && (
          <select
            aria-label="Patient records"
            value={person || ''}
            onChange={(e) => setParams(e.target.value ? { patient: e.target.value } : {})}
          >
            <option value="">All my patients</option>
            {[...patients]
              .sort((a, b) => a[1].localeCompare(b[1]))
              .map(([id, name]) => (
                <option key={id} value={id}>
                  {name} · {id.slice(-6).toUpperCase()}
                </option>
              ))}
          </select>
        )}
        <select aria-label="Record type" value={filter} onChange={(e) => setFilter(e.target.value)}>
          <option value="">All signed records</option>
          <option value="prescription">With prescriptions</option>
          <option value="follow">With follow-ups</option>
          <option value="amended">Amended</option>
        </select>
      </div>
      <div className="signed-timeline">
        {visible.map((v) => (
          <Panel key={v.id} className="dated-record">
            <div>
              <VisitStamp v={v} />
              <h2>
                <Highlight text={doctor ? v.patient.name : 'Dr. ' + v.doctor.name} query={query} />
              </h2>
              <p>
                <Highlight text={v.specialty} query={query} />
              </p>
              <button className="link spaced" onClick={() => open(v)}>
                Open visit <ArrowUpRight />
              </button>
            </div>
            <Record v={v} record={latest(v)} query={query} />
          </Panel>
        ))}
        {!visible.length && (
          <Panel>
            <Empty icon={History} title={filtered ? 'No matching records' : 'No signed records yet'}>
              {filtered ? (
                <small>Try a different name, date, note or medicine, or clear the filters above.</small>
              ) : (
                <small>
                  {doctor
                    ? 'Records appear when you sign a visit.'
                    : 'A visit appears here after your doctor signs the summary.'}
                </small>
              )}
              {!filtered && !doctor && (config.sandbox || config.hasDemo) && !me.demo && (
                <a
                  className="secondary"
                  target="_blank"
                  rel="noopener noreferrer"
                  href="/login?portal=patient"
                >
                  Open demo patient login <ArrowUpRight />
                </a>
              )}
            </Empty>
          </Panel>
        )}
      </div>
    </>
  );
}

type Passages = {
  engine?: 'MiniLM' | 'keyword';
  total: number;
  sources: {
    id: string;
    date: string;
    field: 'summary' | 'instructions';
    revision: number;
    text: string;
  }[];
};
function RelatedNotes({ initial }: { initial: string }) {
  const [visible, show] = useState(false);
  const [query, set] = useState('');
  const [found, update] = useState<Passages>();
  const { run, error, busy, clear } = useAction();
  const { visits, open } = useClinic();
  return (
    <>
      <button
        className="link"
        onClick={() => {
          set(initial.slice(0, 300));
          update(undefined);
          clear();
          show(true);
        }}
      >
        <Sparkles /> Find related notes
      </button>
      {visible && (
        <Dialog title="Find related notes" close={() => show(false)}>
          <form
            className="stack"
            onSubmit={(e) => {
              e.preventDefault();
              run(async () => {
                update(undefined);
                update(await api<Passages>('/ai/records/search', { question: query }));
              });
            }}
          >
            <label>
              What do you remember?
              <input
                type="search"
                maxLength={300}
                value={query}
                disabled={busy}
                onChange={(e) => {
                  set(e.target.value);
                  update(undefined);
                  clear();
                }}
                placeholder="e.g. keeping a diary"
              />
            </label>
            <small>
              Search summaries and instructions from up to 20 of your latest signed visits on the clinic
              server. Related results can be imperfect. Open the source to check.
            </small>
            <button className="primary" disabled={!query.trim() || busy}>
              <Sparkles />
              {busy ? 'Searching…' : 'Find passages'}
            </button>
            <Problem error={error} />
            {found && (
              <div className="stack" aria-live="polite">
                <small>
                  {found.engine === 'MiniLM' ? 'Local MiniLM + keywords' : 'Local keywords'} · {found.total}{' '}
                  signed {found.total === 1 ? 'visit' : 'visits'}
                </small>
                {!found.sources.length && (
                  <p>No related excerpts found. Try an exact word or browse My records.</p>
                )}
                {found.sources.map((row) => {
                  const visit = visits.find((v) => v.id === row.id);
                  if (!visit || visit.records?.at(-1)?.revision !== row.revision)
                    return <p key={row.id + row.field}>The signed record changed. Search again.</p>;
                  return (
                    <div className="source-answer" key={row.id + row.field}>
                      <b>Dr. {visit.doctor.name}</b>
                      <small>
                        {when(row.date)} · {row.field} · Revision {row.revision}
                      </small>
                      <p className="prose">
                        <Highlight text={row.text} query={query} />
                      </p>
                      <button
                        type="button"
                        className="link"
                        onClick={() => {
                          show(false);
                          open(visit);
                        }}
                      >
                        Open signed visit <ArrowUpRight />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </form>
        </Dialog>
      )}
    </>
  );
}

export function VisitHistory({
  v,
  inRoom = false,
  briefShown = false,
}: {
  v: Visit;
  inRoom?: boolean;
  briefShown?: boolean;
}) {
  const { visits, go } = useClinic();
  const navigate = useNavigate();
  const { busy, error, run, clear } = useAction();
  const [input, setInput] = useState('');
  const [sourceId, setSourceId] = useState<string>();
  const [matches, setMatches] = useState<Passages>();
  const previous = visits
    .filter(
      (row) =>
        row.patient.id === v.patient.id &&
        row.doctor.id === v.doctor.id &&
        row.start < v.start &&
        row.records?.length,
    )
    .sort((a, b) => b.start.localeCompare(a.start));
  const source = previous.find((row) => row.id === sourceId);
  const last = previous[0];
  if (!last)
    return inRoom ? null : (
      <Panel title="Previous visits">
        <p>No earlier signed visits with this doctor.</p>
      </Panel>
    );
  const note = latest(last);
  const compare = previous[1] && latest(previous[1]);
  const changed = note.medicines.filter((m) =>
    compare?.medicines.some(
      (old) =>
        old.name.trim().toLowerCase() === m.name.trim().toLowerCase() &&
        (old.instructions !== m.instructions || old.times.join() !== m.times.join()),
    ),
  );
  const show = (id: string) => {
    if (inRoom) setSourceId(id);
    else navigate('/doctor/visit/' + id, { state: { returnVisit: v.id } });
  };
  return (
    <Panel
      title="Previous visits"
      className="history-brief"
      action={
        !inRoom && (
          <button className="link" onClick={() => go('records?patient=' + v.patient.id)}>
            Patient timeline
          </button>
        )
      }
    >
      <div className="stack">
        <div>
          <VisitStamp v={last} />
          <p>
            Latest of {previous.length} earlier {previous.length === 1 ? 'visit' : 'visits'} with you
          </p>
        </div>
        <div>
          {!briefShown && <p className="prose">{note.summary}</p>}
          <details className="brief-details">
            <summary>Instructions and prescriptions</summary>
            <p className="prose">{note.instructions}</p>
            {note.medicines.map((m, i) => (
              <div className="spaced" key={i}>
                <b>
                  <Highlight text={m.name} query={input} />
                </b>
                <p>
                  <Highlight text={m.instructions} query={input} />
                </p>
                <small>
                  {m.start} · {m.days} days at {m.times.join(', ')} IST
                </small>
              </div>
            ))}
            {!note.medicines.length && <small>No medicines listed on this record.</small>}
          </details>
          {changed.length > 0 && (
            <div className="hint spaced">
              Instructions or times for {changed.map((m) => m.name).join(', ')} differ from the previous
              signed visit on {when(previous[1].date)}. Review both records.
            </div>
          )}
          <button className="link spaced" onClick={() => show(last.id)}>
            View signed visit <ArrowUpRight />
          </button>
        </div>
        <form
          className="stack history-search"
          onSubmit={(e) => {
            e.preventDefault();
            run(async () => {
              setMatches(undefined);
              setMatches(await api<Passages>(appointment(v.id, 'history-search'), { question: input }));
            });
          }}
        >
          <label>
            Search signed history
            <input
              type="search"
              disabled={busy}
              value={input}
              maxLength={300}
              required
              onChange={(e) => {
                setInput(e.target.value);
                clear();
                setMatches(undefined);
              }}
              placeholder="e.g. evening journal"
            />
          </label>
          <button className="secondary" disabled={busy || !input.trim()}>
            <Sparkles />
            {busy ? 'Searching…' : 'Find passages'}
          </button>
          <small>
            Local search across the last {Math.min(20, previous.length)} signed visits with you. Results quote
            summaries and instructions.
          </small>
        </form>
        <Problem error={error} />
        {matches?.engine && (
          <small>
            {matches.engine === 'MiniLM' ? 'Local MiniLM + keywords' : 'Local keywords'} · Check each match
            against the signed visit.
          </small>
        )}
        {matches && !matches.sources.length && (
          <p role="status">No matching passages. Try a keyword or check the original records.</p>
        )}
        {matches?.sources.map((row) => {
          const updated = previous.find((item) => item.id === row.id);
          if (!updated || latest(updated).revision !== row.revision)
            return <p key={row.id + row.field}>Record changed. Run the search again.</p>;
          return (
            <div className="source-answer" key={row.id + row.field}>
              <small>
                {when(row.date)} · {row.field} · Revision {row.revision}
              </small>
              <p className="prose">
                <Highlight text={row.text} query={input} />
              </p>
              <button className="link" onClick={() => show(row.id)}>
                Open source <ArrowUpRight />
              </button>
            </div>
          );
        })}
      </div>
      {source && (
        <Dialog title={'Signed visit · ' + when(source.date)} close={() => setSourceId(undefined)}>
          <Record v={source} record={latest(source)} />
        </Dialog>
      )}
    </Panel>
  );
}
