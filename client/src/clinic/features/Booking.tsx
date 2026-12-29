import { useEffect, useState } from 'react';
import { CalendarPlus, Check, ChevronLeft, Clock, Video } from 'lucide-react';
import { api, appointment, money, today, useAction, useClinic, useData, when } from '../api';
import { useSearchParams } from 'react-router-dom';
import { Directory, initialFilters } from './Directory';
import type { Doctor, Visit, Person } from '../types';
import { Avatar, Empty, Heading, Panel, Problem } from '../ui';

export function Booking({
  reschedule,
  follow,
  forPatient,
  fromIntake = false,
}: {
  reschedule?: Visit;
  follow?: Visit;
  forPatient?: Person;
  fromIntake?: boolean;
}) {
  const { open, go, me, visitNote, setVisitNote, visits, retryVisits } = useClinic();
  const reception = me.role === 'admin';
  const patient = forPatient || follow?.patient || reschedule?.patient;
  const { data: doctors, error: loadError } = useData<Doctor[]>('/doctors');
  const [params, setParams] = useSearchParams();
  const id = reschedule?.doctor.id || follow?.doctor.id || params.get('doctor') || '';
  const context = reschedule
    ? '&visitId=' + reschedule.id
    : reception && patient
      ? '&patientId=' + patient.id
      : '';
  const [filters, setFilters] = useState(initialFilters);
  const preferredDay = follow?.followUp?.date;
  const defaultDay =
    preferredDay && preferredDay >= today() && preferredDay <= today(90) ? preferredDay : today(1);
  const requestedDay = params.get('date') ?? defaultDay;
  const date =
    /^\d{4}-\d{2}-\d{2}$/.test(requestedDay) &&
    Number.isFinite(Date.parse(requestedDay)) &&
    new Date(requestedDay).toISOString().slice(0, 10) === requestedDay
      ? requestedDay
      : '';
  const preferredTime = params.get('time') || '';
  const time = date && /^([01][0-9]|2[0-3]):(00|30)$/.test(preferredTime) ? preferredTime : '';
  const [followReason, setFollowReason] = useState(
    follow?.status === 'missed' ? follow.symptoms || '' : 'Follow-up consultation',
  );
  const reason = follow ? followReason : visitNote;
  const setReason = follow ? setFollowReason : setVisitNote;
  const [key, setKey] = useState(() => crypto.randomUUID());
  const doctor = doctors?.find((d) => d.id === id);
  const {
    data: available,
    error: slotError,
    isLoading,
    isFetching,
  } = useData<{ slots: string[]; nextAvailable?: { date: string; time: string } | null }>(
    '/doctors/' + id + '/availability?date=' + date + context,
    12000,
    !!id && !!date && date >= today() && date <= today(90),
  );
  const { run, busy, error, clear } = useAction();
  useEffect(() => {
    setKey(crypto.randomUUID());
  }, [date, time, reason, id]);
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [id]);
  // A successful hold may outlive its response. Match the refreshed list by
  // this request, never by a doctor's name or a time someone else could take.
  const saved =
    !reschedule &&
    error &&
    visits.find((v) => v.bookingReference === key && v.patient.id === (reception ? patient?.id : me.id));
  useEffect(() => {
    if (!saved) return;
    if (!reception && !follow) setVisitNote((current) => (current === reason ? '' : current));
    open(saved);
  }, [saved, open, reception, follow, setVisitNote, reason]);
  if (!reschedule && error && retryVisits)
    return (
      <Panel title="Check your reservation">
        <p>
          We couldn’t confirm whether your time was saved. Reconnect and check before choosing another time.
        </p>
        <button className="primary spaced" disabled={busy} onClick={retryVisits}>
          Check reservation
        </button>
      </Panel>
    );
  const slots = !slotError && date >= today() && date <= today(90) ? available?.slots || [] : [];
  const choose = (day: string, at = '', doctor = id) => {
    clear();
    setParams(
      {
        ...(forPatient ? { patient: forPatient.id } : {}),
        ...(doctor && !reschedule && !follow ? { doctor } : {}),
        ...(fromIntake ? { choose: '1' } : {}),
        date: day,
        ...(at ? { time: at } : {}),
      },
      { replace: doctor === id },
    );
  };
  return (
    <>
      <Problem error={loadError?.message} />
      {!id ? (
        <>
          {!fromIntake && !reception && visitNote.trim() && (
            <div className="intake-saved">
              <Check />
              <span className="grow">Your note is ready to review before booking.</span>
              <button className="link" onClick={() => go('start')}>
                Edit note
              </button>
            </div>
          )}
          <Directory
            doctors={doctors}
            onSelect={(doctor, at, day = date) => choose(day, at, doctor)}
            calendar={{ date, context, filters, setFilters, onDate: (day) => choose(day) }}
          />
        </>
      ) : doctor ? (
        <>
          <Heading
            title={
              reschedule
                ? 'Reschedule visit'
                : follow?.status === 'missed'
                  ? 'Rebook missed visit'
                  : follow
                    ? 'Book a follow-up'
                    : 'Book appointment'
            }
            sub="Video consultations · 30 minutes · All times in IST"
          />
          <div className="grid">
            <Panel>
              <button
                className="link"
                onClick={() => {
                  if (reschedule || follow) open((reschedule || follow)!);
                  else choose(date, '', '');
                }}
              >
                <ChevronLeft />
                Back
              </button>
              <div className="person">
                <Avatar name={doctor.name} size={52} />
                <div>
                  <h2>Dr. {doctor.name}</h2>
                  <p>{doctor.specialty}</p>
                </div>
              </div>
              <label>
                Consultation date
                <input
                  type="date"
                  min={today()}
                  max={today(90)}
                  value={date}
                  onChange={(e) => choose(e.target.value)}
                />
              </label>
              <div className="date-strip">
                {Array.from({ length: 7 }, (_, i) => today(i)).map((day) => (
                  <button key={day} aria-pressed={date === day} onClick={() => choose(day)}>
                    <small>{when(day, { weekday: 'short' })}</small>
                    {day.slice(-2)}
                  </button>
                ))}
              </div>
              <h3>Available times</h3>
              {date && (date < today() || date > today(90)) ? (
                <Problem error="Choose a date within the next 90 days." />
              ) : isLoading ? (
                <p>Checking availability…</p>
              ) : slotError ? (
                <Problem error={slotError.message} />
              ) : slots.length ? (
                <div className="slots">
                  {slots.map((t) => (
                    <button key={t} aria-pressed={t === time} onClick={() => choose(date, t)}>
                      {t}
                    </button>
                  ))}
                </div>
              ) : available?.nextAvailable ? (
                <div className="stack">
                  <p>No slots on this day.</p>
                  <button
                    className="secondary"
                    onClick={() => {
                      const next = available.nextAvailable!;
                      choose(next.date, next.time);
                    }}
                  >
                    <CalendarPlus />
                    Next available · {when(available.nextAvailable.date)} at {available.nextAvailable.time}
                  </button>
                </div>
              ) : (
                <p>
                  {date
                    ? 'No more times in this booking window. Try an earlier date or a different doctor.'
                    : 'Choose a date to check availability.'}
                </p>
              )}
              {time &&
                !busy &&
                !saved &&
                available &&
                !slotError &&
                !isFetching &&
                !slots.includes(time) && (
                  <p role="status" className="spaced">
                    That slot just became unavailable. Select a new time.
                  </p>
                )}
              {!reschedule && !reception && (
                <label className="spaced">
                  Reason for visit
                  <textarea
                    disabled={busy}
                    value={reason}
                    maxLength={1200}
                    rows={3}
                    onChange={(e) => setReason(e.target.value)}
                    placeholder="What would you like to discuss? Use synthetic data."
                  />
                </label>
              )}
            </Panel>
            <Panel title="Visit details">
              {follow && (
                <p className="hint">
                  {follow.status === 'missed'
                    ? 'This is a new booking. The original missed appointment stays in history.'
                    : 'This appointment will be linked to the earlier consultation.'}{' '}
                  The displayed fee applies to this visit.
                </p>
              )}
              {reception && patient && <p>Patient · {patient.name}</p>}
              <div className="summary-line">
                <Video />
                Video consultation
              </div>
              <div className="summary-line">
                <CalendarPlus />
                {date ? when(date) : 'Select a date'}
              </div>
              <div className="summary-line">
                <Clock />
                {time ? time + ' IST' : 'Select a time'}
              </div>
              <div className="rule" />
              <div className="split">
                <b>Visit fee</b>
                <strong>{money(reschedule?.amount ?? doctor.fee)}</strong>
              </div>
              <p className="spaced">
                {reschedule
                  ? 'Your original slot stays reserved until the new time is confirmed.'
                  : 'We’ll hold your slot for 15 minutes during checkout. No money will be charged.'}
              </p>
              <Problem error={error} />
              <button
                className="primary wide spaced"
                disabled={
                  busy ||
                  isFetching ||
                  !slots.includes(time) ||
                  (!reschedule && !reception && !reason.trim())
                }
                onClick={() =>
                  run(async () => {
                    if (reschedule)
                      open(
                        await api<Visit>(appointment(reschedule.id, 'reschedule'), { date, time }, 'PATCH'),
                      );
                    else {
                      const result = await api<{ appointment: Visit }>('/appointments', {
                        doctorId: id,
                        date,
                        time,
                        ...(reception ? { patientId: patient?.id } : { symptoms: reason }),
                        requestId: key,
                        followUpOf: follow?.id,
                      });
                      if (!reception && !follow)
                        setVisitNote((current) => (current === reason ? '' : current));
                      open(result.appointment);
                    }
                  })
                }
              >
                {busy ? 'Checking…' : reschedule ? 'Confirm new time' : 'Reserve appointment'}
              </button>
            </Panel>
          </div>
        </>
      ) : doctors ? (
        <Empty title="Doctor unavailable">
          <button className="secondary" onClick={() => go(reception ? 'reception' : 'book')}>
            Find doctors
          </button>
        </Empty>
      ) : null}
    </>
  );
}
