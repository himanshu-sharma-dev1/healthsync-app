import { useState } from 'react';
import {
  BadgeCheck,
  CalendarPlus,
  Search,
  Languages,
  BriefcaseMedical,
  ArrowRight,
  CalendarDays,
  Clock3,
} from 'lucide-react';
import { money, today, useData, useClinic, when } from '../api';
import { OpeningAssistant } from './OpeningAssistant';
import { useLanguage } from '../Preferences';
import type { Listing } from '../types';
import { Avatar, Empty, Heading, Panel, Problem } from '../ui';
import './directory.css';

export const initialFilters = { search: '', specialty: '', period: '' };
type Filters = typeof initialFilters;
type Calendar = {
  date: string;
  context: string;
  filters: Filters;
  setFilters: (f: Filters) => void;
  onDate: (date: string) => void;
};
type SelectDoctor = (id: string, time?: string, date?: string) => void;

export function Directory({
  doctors,
  onSelect,
  calendar,
}: {
  doctors?: Listing[];
  onSelect: SelectDoctor;
  calendar?: Calendar;
}) {
  const t = useLanguage();
  const [publicFilters, setPublicFilters] = useState(initialFilters);
  const filters = calendar?.filters || publicFilters;
  const setFilters = calendar?.setFilters || setPublicFilters;
  const { search, specialty, period } = filters;
  const filtered = doctors?.filter(
    (d) =>
      (!specialty || d.specialty === specialty) &&
      (d.name + ' ' + d.specialty + ' ' + d.language).toLowerCase().includes(search.trim().toLowerCase()),
  );
  const specialties = [...new Set(doctors?.map((d) => d.specialty))];
  const title = t('Find a doctor', 'डॉक्टर खोजें');
  return (
    <>
      {calendar ? (
        <Heading
          title={title}
          sub={t('30-minute video visits · All times in IST', '30 मिनट का वीडियो परामर्श · भारतीय समय')}
        >
          <div className="opening-day">
            {[today(), today(1)].map((day, i) => (
              <button key={day} aria-pressed={day === calendar.date} onClick={() => calendar.onDate(day)}>
                {i ? t('Tomorrow', 'कल') : t('Today', 'आज')}
              </button>
            ))}
            <input
              type="date"
              aria-label="Visit date"
              min={today()}
              max={today(90)}
              value={calendar.date}
              onChange={(e) => calendar.onDate(e.target.value)}
            />
          </div>
        </Heading>
      ) : (
        <div className="directory-heading">
          <h1 className="gradient-text">{title}</h1>
          <p>
            {t(
              'Explore our demo clinicians. Sign in to see appointment times.',
              'डेमो डॉक्टर चुनें। उपलब्ध समय देखने के लिए लॉग इन करें।',
            )}
          </p>
        </div>
      )}
      <div className={calendar ? 'opening-filters' : 'filters'}>
        <div className="search">
          <Search />
          <input
            type="search"
            aria-label="Search doctors"
            placeholder={t('Name, specialty or language', 'नाम, विशेषज्ञता या भाषा से खोजें')}
            value={search}
            onChange={(e) => setFilters({ ...filters, search: e.target.value })}
          />
        </div>
        <select
          aria-label="Specialty"
          value={specialty}
          onChange={(e) => setFilters({ ...filters, specialty: e.target.value })}
        >
          <option value="">{t('All specialties', 'सभी विशेषताएँ')}</option>
          {specialties.map((name) => (
            <option key={name}>{name}</option>
          ))}
        </select>
        {calendar && (
          <select
            aria-label="Time of day"
            value={period}
            onChange={(e) => setFilters({ ...filters, period: e.target.value })}
          >
            <option value="">{t('Any time', 'किसी भी समय')}</option>
            <option value="morning">{t('Morning', 'सुबह')} · &lt;12:00</option>
            <option value="afternoon">{t('Afternoon', 'दोपहर')} · 12–17</option>
            <option value="evening">{t('Evening', 'शाम')} · 17:00+</option>
          </select>
        )}
      </div>
      {calendar ? (
        <Openings calendar={calendar} doctors={filtered} onSelect={onSelect} />
      ) : (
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
      )}
      {!doctors ? (
        <p>{t('Loading doctors…', 'डॉक्टर लोड हो रहे हैं…')}</p>
      ) : (
        filtered?.length === 0 && (
          <Empty title={t('No matching doctors', 'कोई डॉक्टर नहीं मिला')}>
            {(search || specialty) && (
              <button className="secondary" onClick={() => setFilters(initialFilters)}>
                {t('Clear filters', 'फ़िल्टर हटाएँ')}
              </button>
            )}
          </Empty>
        )
      )}
    </>
  );
}

function Openings({
  calendar,
  doctors,
  onSelect,
}: {
  calendar: Calendar;
  doctors?: Listing[];
  onSelect: SelectDoctor;
}) {
  const { date, context, filters, setFilters } = calendar;
  const { me } = useClinic();
  const t = useLanguage();
  const valid = date >= today() && date <= today(90);
  const { data, error, refetch, isLoading } = useData<{ doctorId: string; slots: string[] }[]>(
    '/directory/openings?date=' + date + context,
    15000,
    valid,
  );
  if (!doctors?.length) return null;
  const slotsById = new Map(data?.map(({ doctorId, slots }) => [doctorId, slots]));
  const period = filters.period;
  const matches = doctors
    .map((doctor) => {
      const slots = valid && !error ? slotsById.get(doctor.id) : undefined;
      const times = slots?.filter(
        (time) =>
          !period || period === (time < '12:00' ? 'morning' : time < '17:00' ? 'afternoon' : 'evening'),
      );
      return { doctor, times, slots };
    })
    .sort((a, b) => (a.times?.[0] || '99').localeCompare(b.times?.[0] || '99'));
  const count = matches.filter((row) => row.times?.length).length;
  return (
    <div className="opening-results">
      {!valid ? (
        <Problem error="Choose a visit date from today through the next 90 days." />
      ) : error ? (
        <div className="wrap" role="alert">
          Couldn’t load times. Choose a doctor to check their calendar.
          <button className="link" onClick={() => void refetch()}>
            Try again
          </button>
        </div>
      ) : (
        <div className="split">
          <div className="wrap" role="status">
            <b>
              <CalendarDays />
              {when(date, { weekday: 'short', day: 'numeric', month: 'short' })}
            </b>
            <small>
              {isLoading
                ? t('Checking availability…', 'उपलब्धता देख रहे हैं…')
                : count +
                  ' ' +
                  (count === 1
                    ? t('doctor available', 'डॉक्टर उपलब्ध')
                    : t('doctors available', 'डॉक्टर उपलब्ध'))}
            </small>
          </div>
          {me.role === 'patient' && <OpeningAssistant select={onSelect} />}
        </div>
      )}
      {period && data && !error && !count && valid && (
        <button className="link" onClick={() => setFilters({ ...filters, period: '' })}>
          Show all times on this day
        </button>
      )}
      {matches.map(({ doctor: d, times, slots }) => (
        <article key={d.id} className="opening-row" aria-label={'Dr. ' + d.name}>
          <div className="opening-profile">
            <Avatar name={d.name} size={58} />
            <div>
              <h2>
                Dr. {d.name} <BadgeCheck aria-label="Clinic approved" />
              </h2>
              <strong>{d.specialty}</strong>
              <small>
                {d.experience} {t('years', 'वर्ष')} · {d.language}
              </small>
            </div>
          </div>
          <div className="opening-options">
            <div className="split">
              <small>
                <Clock3 />
                {times?.length
                  ? times.length + ' ' + (times.length === 1 ? t('opening', 'समय') : t('openings', 'समय'))
                  : slots?.length
                    ? t('Other times available', 'अन्य समय उपलब्ध')
                    : slots
                      ? t('No times this day', 'इस दिन उपलब्ध नहीं')
                      : t('Video visit', 'वीडियो परामर्श')}
              </small>
              <strong>{money(d.fee)}</strong>
            </div>
            <div className="opening-actions">
              {times?.slice(0, 3).map((at) => (
                <button key={at} aria-label={d.name + ' at ' + at} onClick={() => onSelect(d.id, at)}>
                  {at}
                </button>
              ))}
              <button className="link" aria-label={'Choose ' + d.name} onClick={() => onSelect(d.id)}>
                {slots && !slots.length ? t('Other dates', 'अन्य तारीखें') : t('All times', 'सभी समय')}
                <ArrowRight />
              </button>
            </div>
          </div>
        </article>
      ))}
    </div>
  );
}
