import { useEffect, useState } from 'react';
import {
  BadgeCheck,
  CalendarPlus,
  ChevronLeft,
  Clock,
  Search,
  Video,
  Languages,
  BriefcaseMedical,
} from 'lucide-react';
import { api, appointment, money, today, useAction, useClinic, useData, when } from '../api';
import { useSearchParams } from 'react-router-dom';
import { useLanguage } from '../Preferences';
import type { Doctor, Visit, Listing, Person } from '../types';
import { Avatar, Empty, Heading, Panel, Problem } from '../ui';

export function Booking({
  reschedule,
  follow,
  forPatient,
  initialReason,
  onReasonChange,
}: {
  reschedule?: Visit;
  follow?: Visit;
  forPatient?: Person;
  initialReason?: string;
  onReasonChange?: (text: string) => void;
}) {
  const { open, go, me } = useClinic();
  const reception = me.role === 'admin';
  const patient = forPatient || follow?.patient || reschedule?.patient;
  const { data: doctors, error: loadError } = useData<Doctor[]>('/doctors');
  const [params, setParams] = useSearchParams();
  const id = reschedule?.doctor.id || follow?.doctor.id || params.get('doctor') || '';
  const setId = (doctor: string) =>
    setParams({
      ...(forPatient ? { patient: forPatient.id } : {}),
      ...(doctor ? { doctor } : {}),
      ...(initialReason !== undefined ? { choose: '1' } : {}),
    });
  const context = reschedule
    ? '&visitId=' + reschedule.id
    : reception && patient
      ? '&patientId=' + patient.id
      : '';
  const [date, setDate] = useState(
    follow?.followUp?.date && follow.followUp.date >= today() && follow.followUp.date <= today(90)
      ? follow.followUp.date
      : today(1),
  );
  const [time, setTime] = useState('');
  const [reason, setReason] = useState(
    follow?.status === 'missed'
      ? follow.symptoms || ''
      : follow
        ? 'Follow-up consultation'
        : initialReason || '',
  );
  const [key, setKey] = useState(() => crypto.randomUUID());
  const doctor = doctors?.find((d) => d.id === id);
  const {
    data: available,
    error: slotError,
    isLoading,
  } = useData<{ slots: string[]; nextAvailable?: { date: string; time: string } | null }>(
    '/doctors/' + id + '/availability?date=' + date + context,
    12000,
    !!id && !!date,
  );
  const { run, busy, error, clear } = useAction();
  useEffect(() => {
    setKey(crypto.randomUUID());
  }, [date, time, reason, id]);
  const slots = available?.slots || [];
  return (
    <>
      <Problem error={loadError?.message} />
      {!id ? (
        <Directory doctors={doctors} onSelect={setId} />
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
                  else {
                    setId('');
                    setTime('');
                    clear();
                  }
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
                  onChange={(e) => {
                    clear();
                    setTime('');
                    setDate(e.target.value);
                  }}
                />
              </label>
              <div className="date-strip">
                {Array.from({ length: 7 }, (_, i) => today(i)).map((day) => (
                  <button
                    key={day}
                    aria-pressed={date === day}
                    onClick={() => {
                      clear();
                      setTime('');
                      setDate(day);
                    }}
                  >
                    <small>{when(day, { weekday: 'short' })}</small>
                    {day.slice(-2)}
                  </button>
                ))}
              </div>
              <h3>Available times</h3>
              {isLoading ? (
                <p>Checking availability…</p>
              ) : slotError ? (
                <Problem error={slotError.message} />
              ) : slots.length ? (
                <div className="slots">
                  {slots.map((t) => (
                    <button
                      key={t}
                      aria-pressed={t === time}
                      onClick={() => {
                        clear();
                        setTime(t);
                      }}
                    >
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
                      clear();
                      setDate(next.date);
                      setTime(next.time);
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
              {time && available && !slots.includes(time) && (
                <p role="status" className="spaced">
                  That slot just became unavailable. Select a new time.
                </p>
              )}
              {!reschedule && !reception && (
                <label className="spaced">
                  Reason for visit
                  <textarea
                    value={reason}
                    maxLength={1200}
                    rows={3}
                    onChange={(e) => {
                      setReason(e.target.value);
                      onReasonChange?.(e.target.value);
                    }}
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
                disabled={busy || !slots.includes(time) || (!reschedule && !reception && !reason.trim())}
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

export function Directory({
  doctors,
  onSelect,
  preview = false,
}: {
  doctors?: Listing[];
  onSelect: (id: string) => void;
  preview?: boolean;
}) {
  const t = useLanguage();
  const [search, setSearch] = useState('');
  const [specialty, setSpecialty] = useState('');
  const filtered = doctors?.filter(
    (d) =>
      (!specialty || d.specialty === specialty) &&
      (d.name + ' ' + d.specialty + ' ' + d.language).toLowerCase().includes(search.trim().toLowerCase()),
  );
  const specialties = [...new Set(doctors?.map((d) => d.specialty))];
  return (
    <>
      <div className="directory-heading">
        <h1 className="gradient-text">{t('Find a doctor', 'डॉक्टर खोजें')}</h1>
        <p>
          {preview
            ? t(
                'Explore our demo clinicians. Sign in to see appointment times.',
                'डेमो डॉक्टर चुनें। उपलब्ध समय देखने के लिए लॉग इन करें।',
              )
            : t(
                '30-minute video visits · All times in IST',
                '30 मिनट का वीडियो परामर्श बुक करें। सभी समय IST में हैं।',
              )}
        </p>
      </div>
      <div className="filters">
        <div className="search">
          <Search />
          <input
            type="search"
            aria-label="Search doctors"
            placeholder={t('Name, specialty or language', 'नाम, विशेषज्ञता या भाषा से खोजें')}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <select aria-label="Specialty" value={specialty} onChange={(e) => setSpecialty(e.target.value)}>
          <option value="">{t('All specialties', 'सभी विशेषताएँ')}</option>
          {specialties.map((name) => (
            <option key={name}>{name}</option>
          ))}
        </select>
      </div>
      <div className="cards directory-cards">
        {filtered?.map((d) => (
          <Panel key={d.id} className="doctor-card">
            <div className="doctor-art">
              <Avatar name={d.name} size={96} />
              <span title="Clinic approved">
                <BadgeCheck />
              </span>
            </div>
            <div className="doctor-info">
              <h2>Dr. {d.name}</h2>
              <p>{d.specialty}</p>
              <div className="summary-line">
                <BriefcaseMedical />
                {d.experience} {t('years of experience', 'वर्ष का अनुभव')}
              </div>
              <div className="summary-line">
                <Languages />
                {d.language}
              </div>
              <div className="rule" />
              <div className="split">
                <small>{t('Consultation fee', 'परामर्श शुल्क')}</small>
                <strong>{money(d.fee)}</strong>
              </div>
              <button
                className="primary wide"
                aria-label={'Choose ' + d.name}
                onClick={() => onSelect(d.id)}
              >
                <CalendarPlus />
                {t('Book appointment', 'अपॉइंटमेंट बुक करें')}
              </button>
            </div>
          </Panel>
        ))}
      </div>
      {!doctors ? (
        <p>{t('Loading doctors…', 'डॉक्टर लोड हो रहे हैं…')}</p>
      ) : (
        filtered?.length === 0 && (
          <Empty title={t('No matching doctors', 'कोई डॉक्टर नहीं मिला')}>
            {(search || specialty) && (
              <button
                className="secondary"
                onClick={() => {
                  setSearch('');
                  setSpecialty('');
                }}
              >
                {t('Clear filters', 'फ़िल्टर हटाएँ')}
              </button>
            )}
          </Empty>
        )
      )}
    </>
  );
}
