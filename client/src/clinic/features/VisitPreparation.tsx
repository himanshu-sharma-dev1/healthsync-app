import { RelatedEvidence } from './AgentEvidence';
import { useState } from 'react';
import { CalendarPlus, ClipboardPenLine } from 'lucide-react';
import type { Visit } from '../types';
import { api, appointment, useAction, useClinic, useData } from '../api';
import { Dialog, Problem } from '../ui';
import { VisitDocument } from './VisitDocument';

function calendar(v: Visit) {
  const utc = (date: number) =>
    new Date(date)
      .toISOString()
      .replace(/[-:]/g, '')
      .replace(/\.\d{3}/, '');
  const start = Date.parse(v.start);
  const body = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//HealthSync//Clinic//EN',
    'BEGIN:VEVENT',
    'UID:' + v.id + '@healthsync.example.test',
    'DTSTAMP:' + utc(Date.now()),
    'SEQUENCE:' + v.version,
    'DTSTART:' + utc(start),
    'DTEND:' + utc(start + 30 * 60000),
    'CLASS:PRIVATE',
    'SUMMARY:HealthSync video visit',
    'DESCRIPTION:Open the HealthSync portal to join. Personal project.',
    'URL:' + location.origin + '/patient/visit/' + v.id,
    'END:VEVENT',
    'END:VCALENDAR',
    '',
  ].join('\r\n');
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([body], { type: 'text/calendar;charset=utf-8' }));
  link.download = 'HealthSync-' + v.date + '.ics';
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}
export function Presence({ id }: { id: string }) {
  const { me } = useClinic();
  const { data, error } = useData<{ peerPresent: boolean }>('/video/room/' + id, 3000);
  const who = me.role === 'doctor' ? 'Patient' : 'Doctor';
  return (
    <small aria-live="polite" className={'room-presence ' + (data?.peerPresent && !error ? 'online' : '')}>
      {error
        ? 'Room status unavailable'
        : !data
          ? 'Checking room…'
          : who + (data.peerPresent ? ' is in the room' : ' is out of the room')}
    </small>
  );
}
export function VisitPreparation({ v }: { v: Visit }) {
  const { me } = useClinic();
  const [edit, setEdit] = useState(false);
  const { busy, error, run, clear } = useAction();
  if (me.role === 'admin') return null;
  const canEdit = me.role === 'patient' && ['confirmed', 'reserved'].includes(v.status);
  return (
    <div className="stack">
      <div>
        <h3>Reason for visit</h3>
        {v.symptoms ? <p className="prose">{v.symptoms}</p> : <p>The patient hasn’t added visit details.</p>}
      </div>
      {v.symptoms && ['confirmed', 'in-progress', 'completed'].includes(v.status) && (
        <RelatedEvidence key={v.id + v.version} id={v.id} />
      )}
      {(canEdit || v.preparation) && (
        <div className="wrap">
          {canEdit && (
            <button
              className="link"
              onClick={() => {
                clear();
                setEdit(true);
              }}
            >
              <ClipboardPenLine />
              {v.symptoms ? 'Edit visit details' : 'Add visit details'}
            </button>
          )}
          <VisitDocument v={v} />
          {canEdit && v.status === 'confirmed' && (
            <button className="link" onClick={() => calendar(v)}>
              <CalendarPlus />
              Add to calendar
            </button>
          )}
        </div>
      )}
      {edit && (
        <Dialog title="Prepare for your visit" close={() => setEdit(false)}>
          <form
            className="stack"
            onSubmit={(e) => {
              e.preventDefault();
              const symptoms = new FormData(e.currentTarget).get('symptoms');
              run(async () => {
                await api(appointment(v.id, 'intake'), { symptoms }, 'PATCH');
                setEdit(false);
              });
            }}
          >
            <p>Only you and Dr. {v.doctor.name} can see these details. Use fictional information.</p>
            <label>
              Reason for visit
              <textarea rows={5} name="symptoms" defaultValue={v.symptoms} required maxLength={1200} />
            </label>
            <Problem error={error} />
            <button className="primary" disabled={busy}>
              Save visit details
            </button>
          </form>
        </Dialog>
      )}
    </div>
  );
}

export function VisitProgress({ v }: { v: Visit }) {
  const { go, me } = useClinic();
  if (v.status === 'missed') return null;
  if (v.status === 'cancelled' || v.status === 'expired') {
    const retry = () =>
      go(
        v.followUpOf
          ? 'visit/' + v.followUpOf
          : me.role === 'admin'
            ? 'reception?patient=' + v.patient.id + '&doctor=' + v.doctor.id
            : 'book?doctor=' + v.doctor.id,
      );
    return (
      <div className="visit-closed">
        <div>
          <h3>{v.status === 'expired' ? 'The payment window ended' : 'This appointment was cancelled'}</h3>
          <p>
            {v.paymentStatus === 'refunded'
              ? 'The full test refund is on the receipt.'
              : 'The time slot has been released.'}
          </p>
        </div>
        {me.role !== 'doctor' && (
          <button className="secondary" onClick={retry}>
            {v.followUpOf ? 'Return to follow-up' : 'Book another time'}
          </button>
        )}
      </div>
    );
  }
  const stage =
    v.status === 'reserved'
      ? 0
      : v.status === 'confirmed'
        ? v.checkedInAt
          ? 2
          : 1
        : v.status === 'in-progress'
          ? 2
          : 3;
  const dueAtDesk = v.paymentMethod === 'desk' && v.paymentStatus === 'pending';
  const finished = (step: number) =>
    step === 0 ? v.paymentStatus === 'paid' : step < stage || v.status === 'completed';
  const steps = [
    dueAtDesk ? 'Due at desk' : 'Payment',
    'Check-in',
    'Consultation',
    me.role === 'admin' ? 'Completion' : 'Visit record',
  ];
  return (
    <ol className="visit-steps" aria-label="Visit progress">
      {steps.map((label, i) => (
        <li
          key={label}
          aria-current={i === stage ? 'step' : undefined}
          className={finished(i) ? 'finished' : ''}
        >
          <span aria-hidden="true">{finished(i) ? '✓' : i + 1}</span>
          <small>{label}</small>
        </li>
      ))}
    </ol>
  );
}
