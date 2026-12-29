import { useState } from 'react';
import { Download, FileCheck2, Share2 } from 'lucide-react';
import { api, stamp, title, useAction, useClinic, useData, when } from '../api';
import { Dialog, Panel, Problem } from '../ui';
import type { Visit } from '../types';

type Doc = { title: string; key: string; version: number; kind: string; date: string };
type Grant = {
  id: string;
  doctor: string;
  document: string;
  doctorId: string;
  title: string;
  version: number;
  expiresAt: string;
  lastOpenedAt?: string;
  opened: number;
  status: string;
};
type Choices = {
  documents: Doc[];
  recipients: { id: string; name: string; specialty: string }[];
  grants: Grant[];
};
type Incoming = {
  id: string;
  title: string;
  version: number;
  patient: string;
  author: string;
  expiresAt: string;
};
type FhirDocument = { entry: [{ resource: { date: string; section: { text: { div: string } }[] } }] };

async function download(base: string, doc: Doc) {
  const data = await api<FhirDocument>(base + '/documents/' + doc.key);
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(data, null, 2)], { type: 'application/fhir+json' }),
  );
  const link = document.createElement('a');
  link.href = url;
  link.download = 'HealthSync-' + doc.kind + '-v' + doc.version + '-' + doc.date.slice(0, 10) + '.json';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
function ShareDialog({ v, close }: { v: Visit; close: () => void }) {
  const { me } = useClinic();
  const patient = me.role === 'patient';
  const base = '/exchange/' + v.id;
  const { data, isError, isLoading } = useData<Choices>(base, 8000);
  const [key, select] = useState('');
  const [doctorId, setDoctor] = useState('');
  const [hours, setHours] = useState(1);
  const [consent, approve] = useState('');
  const { run, busy, error } = useAction();
  const doc = key ? data?.documents.find((d) => d.key === key) : data?.documents[0];
  const clinician = data?.recipients.find((d) => d.id === doctorId);
  const choice = doc && clinician ? [doc.key, clinician.id, hours].join('/') : undefined;
  const shared = data?.grants.some(
    (g) => g.document === doc?.key && g.doctorId === doctorId && g.status === 'active',
  );
  return (
    <Dialog close={close} title={patient ? 'Export or share' : 'Export a record'}>
      <div className="stack exchange">
        <p>
          {v.patient.name} · Dr. {v.doctor.name} · {when(v.date)}
        </p>
        {isLoading && <p role="status">Checking signed versions…</p>}
        <Problem error={isError ? 'Could not check these documents. Close and reopen to retry.' : error} />
        {data && (
          <>
            <label>
              Document to export or share
              <select
                value={doc?.key ?? ''}
                disabled={busy}
                onChange={(e) => {
                  select(e.target.value);
                  approve('');
                }}
              >
                {!doc && <option value="">Choose a current version</option>}
                {data.documents.map((d) => (
                  <option key={d.key} value={d.key}>
                    {d.title} · v{d.version}
                  </option>
                ))}
              </select>
            </label>
            <button
              className="secondary"
              disabled={!doc || busy}
              onClick={() => doc && run(() => download(base, doc))}
            >
              <Download />
              Download FHIR JSON
            </button>
            <small>
              FHIR R4 · ABDM document format. The download includes names. No data goes to ABHA or a
              national network.
            </small>
            {patient && data.recipients.length > 0 && (
              <fieldset className="stack">
                <legend>Share inside this clinic</legend>
                <label>
                  Share with
                  <select
                    value={clinician?.id ?? ''}
                    disabled={busy}
                    onChange={(e) => {
                      setDoctor(e.target.value);
                      approve('');
                    }}
                  >
                    <option value="">Select a doctor</option>
                    {data.recipients.map((d) => (
                      <option key={d.id} value={d.id}>
                        Dr. {d.name} · {d.specialty}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Allow access for
                  <select
                    value={hours}
                    disabled={busy}
                    onChange={(e) => {
                      setHours(+e.target.value);
                      approve('');
                    }}
                  >
                    <option value="1">1 hour</option>
                    <option value="24">24 hours</option>
                  </select>
                </label>
                {shared ? (
                  <p>This version is already shared. You can revoke access below.</p>
                ) : (
                  <>
                    <label className="checkbox">
                      <input
                        type="checkbox"
                        checked={!!choice && consent === choice}
                        disabled={!choice || busy}
                        onChange={(e) => approve(e.target.checked && choice ? choice : '')}
                      />
                      <span>
                        I allow {clinician ? 'Dr. ' + clinician.name : 'the selected doctor'} to read only
                        this {doc?.title.toLowerCase() || 'document'} for my care. I can stop future access
                        at any time.
                      </span>
                    </label>
                    <button
                      className="primary"
                      disabled={busy || !choice || choice !== consent}
                      onClick={() =>
                        run(async () => {
                          await api(base + '/grants', {
                            document: doc?.key,
                            doctorId,
                            hours,
                            approved: true,
                          });
                          approve('');
                        })
                      }
                    >
                      <Share2 />
                      Share document
                    </button>
                  </>
                )}
              </fieldset>
            )}
            {patient && !data.recipients.length && (
              <small>Other verified doctors will appear here after you book a visit with them.</small>
            )}
            {data.grants.length > 0 && (
              <section className="stack">
                <h3>Sharing history</h3>
                {data.grants.map((g) => (
                  <div className="item" key={g.id}>
                    <div className="grow">
                      <b>
                        {g.title} · v{g.version} · Dr. {g.doctor}
                      </b>
                      <small>
                        {title(g.status)}
                        {g.status === 'active' ? ' until ' + stamp(g.expiresAt) + ' IST' : ''}
                      </small>
                      <small>
                        {g.lastOpenedAt
                          ? 'Opened ' +
                            g.opened +
                            ' time' +
                            (g.opened === 1 ? '' : 's') +
                            ' · ' +
                            stamp(g.lastOpenedAt) +
                            ' IST'
                          : 'No opens yet'}
                      </small>
                      {['active', 'unavailable'].includes(g.status) && (
                        <button
                          className="link"
                          disabled={busy}
                          onClick={() => run(() => api(base + '/grants/' + g.id + '/revoke', {}))}
                        >
                          Revoke access
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </section>
            )}
          </>
        )}
      </div>
    </Dialog>
  );
}

export function Exchange({ v }: { v: Visit }) {
  const [visible, show] = useState(false);
  const { me } = useClinic();
  return (
    <>
      <button className="secondary" onClick={() => show(true)}>
        <Share2 />
        {me.role === 'patient' ? 'Export or share' : 'Export FHIR'}
      </button>
      {visible && <ShareDialog v={v} close={() => show(false)} />}
    </>
  );
}

export function SharedRecords() {
  const [current, show] = useState<{ id: string; date: string; lines: string[] } | null>(null);
  const { data, isError } = useData<Incoming[]>('/exchange/incoming', current ? 3000 : 10000);
  const { run, busy, error } = useAction();
  const selected = data?.find((g) => g.id === current?.id && Date.parse(g.expiresAt) > Date.now());
  if (isError) return <Problem error="Shared documents could not be checked. Reload to retry." />;
  if (!data?.length) return null;
  return (
    <Panel title="Shared with me">
      {data.map((g) => (
        <div className="item wrap" key={g.id}>
          <FileCheck2 />
          <div className="grow">
            <b>
              {g.patient} · {g.title}
            </b>
            <small>
              Dr. {g.author} · v{g.version} · Until {stamp(g.expiresAt)} IST
            </small>
          </div>
          <button
            className="secondary"
            disabled={busy}
            onClick={() =>
              run(async () => {
                const doc = await api<FhirDocument>('/exchange/incoming/' + g.id + '/open', {});
                const { section, date } = doc.entry[0].resource;
                // Read plain paragraphs from the server-generated FHIR narrative. No HTML injection.
                const lines = section.flatMap((s) =>
                  Array.from(
                    new DOMParser()
                      .parseFromString(s.text.div, 'application/xml')
                      .getElementsByTagName('p'),
                    (p) => p.textContent || '',
                  ),
                );
                show({ id: g.id, date, lines });
              })
            }
          >
            Open shared document
          </button>
        </div>
      ))}
      <Problem error={error} />
      {selected && current && (
        <Dialog title={selected.title} close={() => show(null)}>
          <div className="stack">
            <b>
              {selected.patient} · Dr. {selected.author}
            </b>
            <small>
              {when(current.date)} · Version {selected.version}
            </small>
            {current.lines.map((line, i) => (
              <p className="prose" key={i}>
                {line}
              </p>
            ))}
            <small>Shared for care until {stamp(selected.expiresAt)} IST. Your access is recorded.</small>
          </div>
        </Dialog>
      )}
    </Panel>
  );
}
