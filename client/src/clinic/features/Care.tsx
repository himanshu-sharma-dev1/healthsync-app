import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  ArrowUpRight,
  CheckCircle2,
  ChevronRight,
  FileCheck2,
  FlaskConical,
  PackageCheck,
  Plus,
  Search,
} from 'lucide-react';
import { api, stamp, title, useAction, useClinic, useData, when } from '../api';
import { Empty, Heading, Panel, Problem, Status } from '../ui';
import type { Visit } from '../types';
import { SandboxGuide } from './SandboxGuide';
import { DrugReference } from './DrugReference';
import { Highlight } from './Highlight';

type Task = {
  visitId: string;
  doctor: string;
  patient: string;
  date: string;
  time: string;
  status: string;
};
type Step = { at: string; by: string; reason?: string };
type Report = Step & { version: number; text: string; review?: Step & { comment: string } };
export type Order = Task & {
  id: string;
  orderedAt: string;
  updatedAt: string;
  test?: string;
  reason?: string;
  reports?: Report[];
  history?: (Step & { status: string })[];
};
type Prescription = Task & {
  index: number;
  revision: number;
  signedAt: string;
  name?: string;
  instructions?: string;
  times?: string[];
  start?: string;
  total?: number;
  filled?: number;
  days?: number;
  remaining?: number;
  history?: (Step & { action: string; units?: number })[];
};
export type Worklist = { orders: Order[]; medicines: Prescription[] };
function AddOrder({ visitId }: { visitId: string }) {
  const { run, error, busy } = useAction();
  const [name, setName] = useState('');
  return (
    <form
      className="order-form"
      onSubmit={(e) => {
        e.preventDefault();
        run(async () => {
          await api('/care/' + visitId + '/orders', { test: name.trim() });
          setName('');
        });
      }}
    >
      <label>
        Test requested
        <input
          maxLength={120}
          placeholder="Name of the test"
          value={name}
          onChange={(e) => setName(e.target.value)}
          required
        />
      </label>
      <button className="secondary" disabled={busy || !name.trim()}>
        <Plus />
        Place order
      </button>
      <Problem error={error} />
    </form>
  );
}

const labActions: Record<string, [string, string]> = {
  ordered: ['accept', 'Accept order'],
  accepted: ['collect', 'Record collection'],
  collected: ['process', 'Begin processing'],
};
function ReportActions({ order: o }: { order: Order }) {
  const { me } = useClinic();
  const { run, error, busy } = useAction();
  const [extra, setExtra] = useState(false);
  const [text, setText] = useState('');
  const [reason, setReason] = useState('');
  const doctor = me.role === 'doctor',
    lab = me.role === 'lab';
  if (!doctor && !lab) return null;
  const version = o.reports?.length || 0;
  const act = (action: string, data = {}) =>
    run(async () => {
      await api('/care/' + o.visitId + '/orders/' + o.id, { action, ...data });
      setExtra(false);
      setText('');
      setReason('');
    });
  const reviewing = doctor && o.status === 'verified';
  const verifying = lab && o.status === 'processing';
  const amending = lab && ['reviewed', 'verified'].includes(o.status);
  const next = lab && labActions[o.status];
  const reject = lab && !amending && o.status !== 'rejected';
  return (
    <div className="stack order-actions">
      {doctor && o.status === 'rejected' && (
        <button className="secondary" disabled={busy} onClick={() => act('reorder')}>
          Reorder test
        </button>
      )}
      {next && !extra && (
        <button className="primary" disabled={busy} onClick={() => act(next[0])}>
          {next[1]}
          <ChevronRight />
        </button>
      )}
      {(reviewing || (verifying && !extra) || (amending && extra)) && (
        <label>
          {reviewing ? 'Review for the patient' : 'Report text'}
          <textarea
            value={text}
            maxLength={1200}
            rows={3}
            onChange={(e) => setText(e.target.value)}
            placeholder={reviewing ? 'What should the patient know?' : 'Enter the verified example result'}
          />
        </label>
      )}
      {extra && (
        <label>
          {amending ? 'Reason for amendment' : 'Reason for rejection'}
          <input maxLength={120} value={reason} onChange={(e) => setReason(e.target.value)} />
        </label>
      )}
      {reviewing && (
        <button
          className="primary"
          disabled={busy || !text.trim()}
          onClick={() => act('review', { version, comment: text })}
        >
          <FileCheck2 />
          Release to patient
        </button>
      )}
      {verifying && !extra && (
        <button
          className="primary"
          disabled={busy || !text.trim()}
          onClick={() => act('verify', { version, text })}
        >
          Verify report
        </button>
      )}
      {extra && amending && (
        <button
          className="primary"
          disabled={busy || !text.trim() || !reason.trim()}
          onClick={() => act('amend', { version, text, reason })}
        >
          Submit amendment
        </button>
      )}
      {extra && reject && (
        <button
          className="secondary danger"
          disabled={busy || !reason.trim()}
          onClick={() => act('reject', { reason })}
        >
          Confirm rejection
        </button>
      )}
      {(reject || amending) && (
        <button
          className="link"
          disabled={busy}
          onClick={() => {
            setExtra(!extra);
            setReason('');
            setText(amending && !extra ? o.reports?.at(-1)?.text || '' : '');
          }}
        >
          {extra ? 'Cancel' : amending ? 'Amend report' : 'Reject order'}
        </button>
      )}
      <Problem error={error} />
    </div>
  );
}
function LabDetail({ order: o }: { order: Order }) {
  const { me } = useClinic();
  const released = o.reports?.at(-1);
  const pending = o.status === 'verified' && me.role === 'patient';
  return (
    <div className="stack">
      <div className="split">
        <h3>{o.test || 'Lab request'}</h3>
        <Status value={pending ? 'awaiting review' : o.status} />
      </div>
      <p>
        Requested by Dr. {o.doctor} · {stamp(o.orderedAt)}
      </p>
      {o.reason && <p>Reason · {o.reason}</p>}
      {pending && (
        <p>
          The latest result is with your doctor. {released ? 'The previous version remains below.' : ''}
        </p>
      )}
      {o.reports
        ?.slice()
        .reverse()
        .map((r) => (
          <div key={r.version} className="result-sheet">
            <small>
              Version {r.version} · {stamp(r.at)} · {r.by}
              {released?.version !== r.version || pending ? ' · Previous report' : ''}
            </small>
            <p className="prose">{r.text}</p>
            {r.reason && <small>Amendment · {r.reason}</small>}
            {r.review && (
              <>
                <b>Reviewed by Dr. {r.review.by}</b>
                <p className="prose">{r.review.comment}</p>
                <small>Released {stamp(r.review.at)}</small>
              </>
            )}
          </div>
        ))}
      <ReportActions key={o.id + o.status + released?.version} order={o} />
      {!!o.history?.length && (
        <details>
          <summary>Order history</summary>
          {o.history.map((h, i) => (
            <p key={i} className="log-line">
              {stamp(h.at)} · {title(h.status)} · {h.by} {h.reason}
            </p>
          ))}
        </details>
      )}
    </div>
  );
}

function Dispense({ item: m }: { item: Prescription }) {
  const { me } = useClinic();
  const { run, busy, error } = useAction();
  const [count, setCount] = useState('');
  const [hold, setHold] = useState(false);
  const [reason, setReason] = useState('');
  const [requestId, setRequestId] = useState(() => crypto.randomUUID());
  const act = (action: string, fields = {}) =>
    run(async () => {
      await api('/care/' + m.visitId + '/medicines', {
        index: m.index,
        revision: m.revision,
        requestId,
        action,
        ...fields,
      });
      setRequestId(crypto.randomUUID());
    });
  if (me.role !== 'pharmacy' || !m.remaining) return null;
  const held = m.status === 'on hold';
  return (
    <div className="stack">
      {held ? (
        <button className="primary" disabled={busy} onClick={() => act('resume')}>
          Resume handoff
        </button>
      ) : (
        <>
          {hold ? (
            <label>
              Reason for hold
              <input maxLength={120} value={reason} onChange={(e) => setReason(e.target.value)} />
            </label>
          ) : (
            <div className="handoff-units">
              <label>
                Units to hand over
                <input
                  type="number"
                  min={1}
                  max={m.remaining}
                  step={1}
                  value={count}
                  onChange={(e) => setCount(e.target.value)}
                  placeholder="Enter quantity"
                />
              </label>
              <button className="link" type="button" onClick={() => setCount(String(m.remaining))}>
                Use remaining ({m.remaining})
              </button>
            </div>
          )}
          <div className="wrap">
            {hold ? (
              <button
                className="secondary"
                disabled={busy || !reason.trim()}
                onClick={() => act('hold', { reason })}
              >
                Confirm hold
              </button>
            ) : (
              <button
                className="primary"
                disabled={busy || !Number.isInteger(+count) || +count < 1 || +count > m.remaining}
                onClick={() => act('dispense', { units: +count })}
              >
                Record handoff{count ? ' · ' + count + ' ' + (+count === 1 ? 'unit' : 'units') : ''}
              </button>
            )}
            <button className="link" disabled={busy} onClick={() => setHold(!hold)}>
              {hold ? 'Cancel' : 'Place on hold'}
            </button>
          </div>
        </>
      )}
      <Problem error={error} />
    </div>
  );
}
const lineId = (m: Prescription) => m.visitId + '-' + m.index;
function Pickup({ item: m }: { item: Prescription }) {
  const { go, me } = useClinic();
  return (
    <div className="stack">
      <div className="split">
        <h3>{m.name || 'Prescription'}</h3>
        <Status value={m.status} />
      </div>
      <p>
        Signed by Dr. {m.doctor} · {stamp(m.signedAt)} · Revision {m.revision}
      </p>
      {m.total && (
        <>
          <p className="prose">{m.instructions}</p>
          <b>
            {m.filled} of {m.total} units handed over
          </b>
          <progress value={m.filled} max={m.total} aria-label="Handoff progress" />
          <small>Practice count only · One unit per scheduled reminder. This is not dosing guidance.</small>
          {me.role === 'pharmacy' && <DrugReference />}
          <Dispense key={[lineId(m), m.revision, m.filled, m.status].join(':')} item={m} />
          {me.role === 'patient' && (
            <button className="link" onClick={() => go('medicines')}>
              Open my reminders
              <ArrowUpRight />
            </button>
          )}
        </>
      )}
      {!!m.history?.length && (
        <details>
          <summary>Handoff history</summary>
          {m.history.map((h, i) => (
            <p key={i} className="log-line">
              {stamp(h.at)} · {title(h.action)} {h.units} · {h.by} {h.reason}
            </p>
          ))}
        </details>
      )}
    </div>
  );
}

export function VisitOrders({ v }: { v: Visit }) {
  const { me, go } = useClinic();
  const { data, error } = useData<Worklist>('/care', 7500);
  const orders = data?.orders.filter((o) => o.visitId === v.id) || [];
  const items = data?.medicines.filter((m) => m.visitId === v.id) || [];
  if (me.role !== 'doctor' && !orders.length && !items.length && !error) return null;
  return (
    <Panel title="Tests & pickup">
      <div className="stack">
        {me.role === 'doctor' && <AddOrder visitId={v.id} />}
        {orders.map((o) => (
          <LabDetail order={o} key={o.id} />
        ))}
        {items.map((m) => (
          <button className="item" key={m.index} onClick={() => go('care?view=pharmacy&item=' + lineId(m))}>
            <PackageCheck />
            <span className="grow">
              {items.length === 1 ? 'Prescription pickup' : m.name || 'Pickup ' + (m.index + 1)}
            </span>
            <Status value={m.status} />
            <ChevronRight />
          </button>
        ))}
        <Problem error={error?.message} />
      </div>
    </Panel>
  );
}

export function CareBoard() {
  const { me, go } = useClinic();
  const [params, setParams] = useSearchParams();
  const staff = ['lab', 'pharmacy'].includes(me.role);
  const pharmacy = staff ? me.role === 'pharmacy' : params.get('view') === 'pharmacy';
  const view = pharmacy ? 'pharmacy' : 'labs';
  const { data, error } = useData<Worklist>('/care', 6500);
  const [q, setQuery] = useState('');
  const [filter, setFilter] = useState('');
  const heading = staff
    ? pharmacy
      ? 'Prescription queue'
      : 'Lab worklist'
    : me.role === 'patient'
      ? 'Tests & pickup'
      : me.role === 'doctor'
        ? 'Orders & results'
        : 'Care handoffs';
  const hint = staff
    ? pharmacy
      ? 'Track each signed item from first handoff to completion.'
      : 'Collect samples and submit reports for doctor review.'
    : me.role === 'patient'
      ? 'Read reviewed reports and check prescription pickup.'
      : 'Follow lab requests and prescription handoffs for each visit.';
  const priority = (row: Task) => {
    if (me.role === 'lab')
      return ['ordered', 'accepted', 'collected', 'processing'].includes(row.status) ? 0 : 1;
    if (me.role === 'pharmacy') return ['partial', 'ready'].includes(row.status) ? 0 : 1;
    if (me.role === 'doctor' || me.role === 'admin')
      return ['verified', 'rejected', 'on hold'].includes(row.status) ? 0 : 1;
    return 0;
  };
  const rows = [...((pharmacy ? data?.medicines : data?.orders) || [])].sort(
    (a, b) => priority(a) - priority(b),
  );
  const itemId = (row: Order | Prescription) => ('id' in row ? row.id : lineId(row));
  const itemName = (row: Order | Prescription) =>
    'id' in row ? row.test || 'Lab request' : row.name || 'Prescription';
  const person = (row: Task) => (me.role === 'patient' ? 'Dr. ' + row.doctor : row.patient);
  const visible = rows.filter(
    (row) =>
      (!filter || row.status === filter) &&
      [person(row), row.doctor, itemName(row), row.date, row.status]
        .join(' ')
        .toLowerCase()
        .includes(q.trim().toLowerCase()),
  );
  const selected = visible.find((r) => itemId(r) === params.get('item')) || visible[0];
  const change = (section: string) => {
    setQuery('');
    setFilter('');
    setParams({ view: section });
  };
  const statuses = pharmacy
    ? ['ready', 'partial', 'on hold', 'fulfilled']
    : ['ordered', 'accepted', 'collected', 'processing', 'verified', 'reviewed', 'rejected'];
  return (
    <>
      <Heading title={heading} sub={hint}>
        {staff && <SandboxGuide />}
      </Heading>
      {!staff && (
        <div className="tabs care-tabs">
          <button aria-pressed={!pharmacy} onClick={() => change('labs')}>
            <FlaskConical />
            Lab tests · {data?.orders.length ?? '…'}
          </button>
          <button aria-pressed={pharmacy} onClick={() => change('pharmacy')}>
            <PackageCheck />
            Prescription pickup · {data?.medicines.length ?? '…'}
          </button>
        </div>
      )}
      <Problem error={error?.message} />
      {data && (
        <div className="care-grid">
          <Panel className="worklist">
            <div className="worklist-controls">
              <div className="search">
                <Search />
                <input
                  type="search"
                  value={q}
                  aria-label="Search worklist"
                  placeholder="Search"
                  onChange={(e) => setQuery(e.target.value)}
                />
              </div>
              <select
                aria-label="Filter by status"
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
              >
                <option value="">All ({rows.length})</option>
                {statuses.map((s) => (
                  <option value={s} key={s}>
                    {title(s)} ({rows.filter((r) => r.status === s).length})
                  </option>
                ))}
              </select>
            </div>
            <div className="worklist-items">
              {visible.map((row) => (
                <button
                  className="item"
                  key={itemId(row)}
                  aria-pressed={row === selected}
                  onClick={() => {
                    setParams({ view, item: itemId(row) }, { replace: true });
                    if (matchMedia('(max-width: 760px)').matches)
                      document.getElementById('work-detail')?.scrollIntoView();
                  }}
                >
                  <span className="grow">
                    <b>
                      <Highlight text={person(row)} query={q} />
                    </b>
                    <small>
                      <Highlight text={itemName(row)} query={q} /> · {when(row.date)}
                    </small>
                  </span>
                  <Status value={row.status} />
                  <ChevronRight />
                </button>
              ))}
              {!visible.length && (
                <Empty title={filter || q ? 'No matching items' : 'The list is clear'} icon={CheckCircle2}>
                  {filter || q ? (
                    <button className="link" onClick={() => change(view)}>
                      Clear search and filters
                    </button>
                  ) : (
                    <small>
                      {pharmacy
                        ? 'Signed prescriptions appear here.'
                        : 'Test requests appear here after your consultation.'}
                    </small>
                  )}
                </Empty>
              )}
            </div>
          </Panel>
          <div id="work-detail">
            {selected && (
              <Panel
                key={itemId(selected)}
                title={person(selected)}
                action={
                  !staff && (
                    <button className="link" onClick={() => go('visit/' + selected.visitId)}>
                      Open visit
                      <ArrowUpRight />
                    </button>
                  )
                }
              >
                <small>
                  {when(selected.date)} · {selected.time} IST
                </small>
                <div className="rule" />
                {'id' in selected ? <LabDetail order={selected} /> : <Pickup item={selected} />}
              </Panel>
            )}
          </div>
        </div>
      )}
    </>
  );
}
