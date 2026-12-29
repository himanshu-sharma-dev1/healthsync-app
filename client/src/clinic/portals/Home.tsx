import { NextVisit, ClinicalLinks } from '../features/Today';
import { FrontDeskQueue, useQueueSearch } from '../features/QueueSearch';
import { needsReply } from '../features/Messages';
import { useState } from 'react';
import { useLocation } from 'react-router-dom';
import {
  AlarmClock,
  ArrowRight,
  CalendarCheck2,
  CalendarDays,
  CalendarPlus,
  ChartNoAxesColumn,
  CheckCircle2,
  ChevronRight,
  Clock3,
  FileText,
  History,
  IndianRupee,
  Layers3,
  MessagesSquare,
  NotebookPen,
  Pill,
  ReceiptText,
  RefreshCcw,
  ShieldCheck,
  Sparkles,
  Stethoscope,
  Sun,
  Moon,
  Users,
  Video,
  type LucideIcon,
} from 'lucide-react';
import {
  roomOpen,
  dateInClinic,
  useClinic,
  money,
  today,
  upcoming,
  when,
  time,
  useData,
  stamp,
} from '../api';
import { Avatar, Empty, Heading, More, Panel, Shortcut, Status, VisitStatus, VisitList } from '../ui';
import type { Visit, AdminData, Doctor } from '../types';
import { useLanguage } from '../Preferences';
import { Schedule } from './Management';
import { Medicines, PatientReminder } from '../features/Medicines';
import { SandboxGuide } from '../features/SandboxGuide';
import calendar from '../../assets/images/appointment_calendar_1768411210779.png';

function Stats({ items }: { items: [string, string | number, LucideIcon, () => void][] }) {
  return (
    <div className="stats">
      {items.map(([label, value, Icon, click]) => (
        <button onClick={click} key={label} className="metric">
          <span className="tile">
            <Icon />
          </span>
          <span>
            <strong>{value}</strong>
            <small>{label}</small>
          </span>
          <ChevronRight />
        </button>
      ))}
    </div>
  );
}
function Tabs({
  items,
  tab,
  set,
}: {
  items: [string, LucideIcon][];
  tab: number;
  set: (i: number) => void;
}) {
  return (
    <div className="tabs home-tabs">
      {items.map(([name, Icon], i) => (
        <button aria-pressed={tab === i} key={name} onClick={() => set(i)}>
          <Icon />
          {name}
        </button>
      ))}
    </div>
  );
}
function Queue({ rows }: { rows: Visit[] }) {
  const { me, open, go, config } = useClinic();
  const patient = me.role === 'patient';
  const [order, setOrder] = useState(patient ? 'first' : 'ready');
  const search = useQueueSearch(rows);
  const [filter, setFilter] = useState('All');
  const t = useLanguage();
  const presence = useData<string[]>(
    '/video/presence',
    3500,
    rows.some((v) => v.status !== 'reserved'),
  );
  const inRoom = (v: Visit) => !presence.error && !!presence.data?.includes(v.id);
  const filters: Record<string, (v: Visit) => boolean> = {
    All: () => true,
    'In room': inRoom,
    'Checked in': (v) => v.status === 'confirmed' && !!v.checkedInAt,
    'In progress': (v) => v.status === 'in-progress',
  };
  const rank = (v: Visit) =>
    v.status === 'in-progress' ? 0 : inRoom(v) ? 1 : v.checkedInAt ? 2 : v.status === 'confirmed' ? 3 : 4;
  const visible = search.results.filter(filters[filter]).sort((a, b) => {
    if (order === 'ready')
      return rank(a) - rank(b) || (a.checkedInAt || a.start).localeCompare(b.checkedInAt || b.start);
    return a.start.localeCompare(b.start) * (order === 'last' ? -1 : 1);
  });
  return (
    <>
      <div className="toolbar queue-head">
        <h2>
          {patient ? t('Your appointments', 'आपके अपॉइंटमेंट') : t('Patient queue', 'मरीज़ों की कतार')}
        </h2>
        {rows.length > 1 && (
          <select aria-label="Date order" value={order} onChange={(e) => setOrder(e.target.value)}>
            {!patient && <option value="ready">Ready first</option>}
            <option value="first">Earliest first</option>
            <option value="last">Latest first</option>
          </select>
        )}
      </div>
      {!patient && rows.length > 0 && (
        <div className="queue-filters">
          {Object.entries(filters).map(([name, include]) => (
            <button key={name} aria-pressed={filter === name} onClick={() => setFilter(name)}>
              {name}{' '}
              <b>{name === 'In room' && presence.error ? '—' : search.results.filter(include).length}</b>
            </button>
          ))}
        </div>
      )}
      {!patient && (rows.length > 0 || search.active) && search.input}
      {presence.error && <small>Room status is unavailable. Open the appointment to check again.</small>}
      {rows.length === 0 ? (
        <div className="calendar-empty">
          <img src={calendar} alt="" />
          <div>
            <h3>
              {patient
                ? t('Ready to book a visit?', 'अपॉइंटमेंट बुक करें')
                : t('Your queue is clear', 'कतार खाली है')}
            </h3>
            <p>
              {patient
                ? t('Choose a doctor and a time that works for you.', 'अपनी सुविधा का डॉक्टर और समय चुनें।')
                : t('New bookings will appear here.', 'नए अपॉइंटमेंट यहाँ दिखेंगे।')}
            </p>
            <button className="link" onClick={() => go(patient ? 'book' : 'schedule')}>
              {patient ? t('Find doctors', 'डॉक्टर खोजें') : t('Review availability', 'उपलब्धता देखें')}
              <ArrowRight />
            </button>
          </div>
        </div>
      ) : (
        <div className="queue">
          {!visible.length && (
            <div className="queue-empty">
              <p>No appointments in this group.</p>
              <button
                className="link"
                onClick={() => {
                  setFilter('All');
                  search.clear();
                }}
              >
                Show all appointments
              </button>
            </div>
          )}
          {visible.map((v) => {
            const who = patient ? v.doctor : v.patient;
            const canJoin = roomOpen(v, config);
            return (
              <div className={'queue-row' + (inRoom(v) ? ' present' : '')} key={v.id}>
                <button className="queue-info" onClick={() => open(v)}>
                  <Avatar name={who.name} size={46} />
                  <span className="grow">
                    <b>
                      {patient ? 'Dr. ' : ''}
                      {who.name}
                    </b>
                    {inRoom(v) ? (
                      <small className="room-presence online">{t('In video room', 'वीडियो रूम में')}</small>
                    ) : !patient && v.checkedInAt && v.status === 'confirmed' ? (
                      <small>Arrived {stamp(v.checkedInAt)}</small>
                    ) : (
                      <small>{v.specialty}</small>
                    )}
                  </span>
                  <span className="date-cell">
                    <b>
                      {v.date === today()
                        ? t('Today', 'आज')
                        : when(v.date, { day: 'numeric', month: 'short' })}
                    </b>
                    <small>{v.time} IST</small>
                  </span>
                  <VisitStatus v={v} />
                  <ChevronRight />
                </button>
                {canJoin && (
                  <button className="primary small-action" onClick={() => go('call/' + v.id)}>
                    <Video />
                    {t('Join call', 'कॉल करें')}
                  </button>
                )}
                {v.status === 'reserved' && patient && (
                  <button className="secondary small-action" onClick={() => open(v)}>
                    {v.paymentStatus === 'review'
                      ? t('Review payment', 'भुगतान जाँचें')
                      : t('Checkout', 'भुगतान')}
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}
    </>
  );
}

function PatientSide() {
  const { visits, go } = useClinic();
  const { data } = useData<Doctor[]>('/doctors', 30000);
  const day = today();
  const doses = visits
    .flatMap((v) => v.doses || [])
    .filter((d) => dateInClinic(d.at) === day)
    .sort((a, b) => a.at.localeCompare(b.at));
  const pending = visits
    .filter((v) => v.followUp?.status === 'due')
    .sort((a, b) => a.followUp!.date.localeCompare(b.followUp!.date));
  const t = useLanguage();
  return (
    <div className="stack">
      {pending.length > 0 && (
        <Panel title={t('Follow-ups', 'फ़ॉलो-अप')} action={<More to="follow-ups" />}>
          <div className="list">
            {pending.slice(0, 3).map((v) => {
              const task = v.followUp!;
              const missed = task.kind === 'missed';
              return (
                <button className="item" key={v.id} onClick={() => go('follow/' + v.id)}>
                  <Avatar name={v.doctor.name} />
                  <span className="grow">
                    <b>Dr. {v.doctor.name}</b>
                    <small>
                      {missed ? t('Missed visit', 'छूटी मुलाकात') : t('Recheck due', 'फ़ॉलो-अप की तारीख')} ·{' '}
                      {when(task.date)}
                    </small>
                    <small className="recheck-action">
                      {missed
                        ? t('Rebook visit', 'फिर से बुक करें')
                        : t('Schedule recheck', 'फ़ॉलो-अप बुक करें')}
                    </small>
                  </span>
                  <ChevronRight />
                </button>
              );
            })}
          </div>
        </Panel>
      )}
      {doses.length > 0 && (
        <Panel title={t('Today’s medicines', 'आज की दवाएँ')} action={<More to="medicines" />}>
          <progress
            aria-label="Doses taken"
            value={doses.filter((d) => d.status === 'taken').length}
            max={doses.length}
          />
          {doses.slice(0, 4).map((d) => (
            <button className="item" key={d.id} onClick={() => go('medicines?entry=' + d.id)}>
              <Pill />
              <span className="grow">
                <b>{d.name}</b>
                <small>{time(d.at)} IST</small>
              </span>
              <Status value={d.status} />
              <ChevronRight />
            </button>
          ))}
        </Panel>
      )}
      {data?.length ? (
        <Panel title={t('Clinic doctors', 'डॉक्टर')} action={<More to="book" />}>
          {data.slice(0, 3).map((d) => (
            <button className="item" key={d.id} onClick={() => go('book?doctor=' + d.id)}>
              <Avatar name={d.name} size={43} />
              <span className="grow">
                <b>Dr. {d.name}</b>
                <small>{d.specialty}</small>
              </span>
              <ChevronRight />
            </button>
          ))}
        </Panel>
      ) : null}
    </div>
  );
}

export function PatientHome() {
  const { me, visits, go } = useClinic();
  const pending = visits.filter((v) => needsReply(v, me.role)).length;
  const [tab, setTab] = useState(0);
  const next = upcoming(visits);
  const completed = visits.filter((v) => v.status === 'completed');
  const prescriptions = completed.filter((v) => v.records?.at(-1)?.medicines.length);
  const doses = prescriptions.flatMap((v) => v.doses || []).filter((d) => d.status === 'scheduled');
  const day = today();
  const hour = Number(time(new Date().toISOString()).slice(0, 2));
  const t = useLanguage();
  const greeting =
    hour < 12
      ? t('Good morning', 'सुप्रभात')
      : hour < 17
        ? t('Good afternoon', 'नमस्ते')
        : t('Good evening', 'शुभ संध्या');
  return (
    <>
      <Heading
        title={
          <>
            <span className="greeting">{hour < 6 || hour >= 18 ? <Moon /> : <Sun />}</span>
            {greeting}, {me.name.split(' ')[0]}!
          </>
        }
        sub={
          t('Your health overview', 'आज का स्वास्थ्य अवलोकन') +
          ' · ' +
          when(today(), { day: 'numeric', month: 'long', year: 'numeric' })
        }
      >
        <div className="wrap">
          <SandboxGuide />
          <button className="secondary" onClick={() => go('book')}>
            <CalendarPlus />
            {t('Book appointment', 'अपॉइंटमेंट बुक करें')}
          </button>
        </div>
      </Heading>
      <NextVisit />
      <PatientReminder />
      <Stats
        items={[
          [t('Upcoming visits', 'आने वाली मुलाकातें'), next.length, CalendarDays, () => setTab(0)],
          [t('Completed visits', 'पूरी हुई मुलाकातें'), completed.length, CheckCircle2, () => setTab(1)],
          [
            t('Active prescriptions', 'सक्रिय नुस्खे'),
            prescriptions.filter((v) =>
              v.doses?.some((d) => d.status === 'scheduled' && dateInClinic(d.at) >= day),
            ).length,
            Pill,
            () => setTab(2),
          ],
          [
            t('Doses left today', 'आज शेष खुराक'),
            doses.filter((d) => dateInClinic(d.at) === day).length,
            AlarmClock,
            () => setTab(3),
          ],
        ]}
      />
      <div className="grid patient-grid">
        <div className="stack">
          <Panel className="overview-body">
            <Tabs
              tab={tab}
              set={setTab}
              items={[
                [t('Upcoming', 'आगामी'), CalendarDays],
                [t('Past consultations', 'पिछले परामर्श'), History],
                [t('Prescriptions', 'नुस्खे'), Pill],
                [t('Medication tracker', 'दवाओं का हिसाब'), AlarmClock],
              ]}
            />
            {tab === 0 ? (
              <Queue rows={next} />
            ) : tab === 1 ? (
              <VisitList rows={completed} empty="No completed consultations" />
            ) : tab === 2 ? (
              <VisitList rows={prescriptions} empty="No signed prescriptions yet" />
            ) : (
              <Medicines embedded />
            )}
          </Panel>
          <div className="quick-row">
            <Shortcut
              icon={FileText}
              label={t('My records', 'रिकॉर्ड')}
              detail={t('Notes and PDFs', 'नोट्स और PDF')}
              to="records"
            />
            <Shortcut
              icon={ReceiptText}
              label={t('Payments', 'भुगतान')}
              detail={t('Receipts and refunds', 'रसीद और रिफंड')}
              to="billing"
            />
            <Shortcut
              icon={MessagesSquare}
              label={t('Messages', 'संदेश')}
              detail={
                pending
                  ? pending + t(' awaiting your reply', ' उत्तर बाकी हैं')
                  : t('Visit conversations', 'बातचीत')
              }
              to="messages"
            />
          </div>
        </div>
        <PatientSide />
      </div>
    </>
  );
}

export function DoctorHome() {
  const { me, visits, go } = useClinic();
  const pending = visits.filter((v) => needsReply(v, me.role)).length;
  const [tab, setTab] = useState(0);
  const [date, setDate] = useState(today());
  const t = useLanguage();
  const queue = upcoming(visits);
  const todayRows = queue.filter((v) => v.date === today());
  const follow = visits.filter((v) => v.followUp?.status === 'due');
  const drafts = visits.filter((v) => v.draft);
  const paid = visits.filter(
    (v) =>
      v.paymentStatus === 'paid' &&
      v.receipt &&
      when(v.receipt.paidAt, { year: 'numeric', month: 'numeric' }) ===
        when(today(), { year: 'numeric', month: 'numeric' }),
  );
  const list = visits.filter((v) => v.date === date).sort((a, b) => a.start.localeCompare(b.start));
  return (
    <>
      <Heading
        title={
          <>
            <span className="greeting">
              <Stethoscope />
            </span>
            {t('Doctor dashboard', 'डॉक्टर डैशबोर्ड')}
          </>
        }
        sub={
          'Dr. ' +
          me.name +
          ' · ' +
          me.specialty +
          ' · ' +
          when(today(), { weekday: 'long', day: 'numeric', month: 'long' })
        }
      >
        <div className="wrap">
          <SandboxGuide />
          <button className="primary" onClick={() => go('schedule')}>
            <Clock3 />
            {t('Edit availability', 'उपलब्धता बदलें')}
          </button>
        </div>
      </Heading>
      <Stats
        items={[
          [
            t('Remaining today', 'आज शेष'),
            todayRows.length,
            CalendarDays,
            () => {
              setDate(today());
              setTab(1);
            },
          ],
          [
            t('Completed today', 'आज पूर्ण'),
            visits.filter((v) => v.records?.some((r) => when(r.signedAt) === when(today()))).length,
            CalendarCheck2,
            () => go('records'),
          ],
          [t('Unsigned drafts', 'मसौदे'), drafts.length, NotebookPen, () => setTab(2)],
          [
            t('Paid this month', 'इस महीने भुगतान'),
            money(paid.reduce((sum, v) => sum + v.amount, 0)),
            IndianRupee,
            () => go('billing'),
          ],
        ]}
      />
      <div className="grid">
        <Panel className="overview-body">
          <Tabs
            tab={tab}
            set={setTab}
            items={[
              [t('Patient queue', 'कतार'), Users],
              [t('Schedule', 'समय-सारणी'), CalendarDays],
              [t('Drafts', 'ड्राफ़्ट'), FileText],
              [t('Availability', 'उपलब्धता'), Clock3],
            ]}
          />
          {tab === 0 ? (
            <Queue rows={queue} />
          ) : tab === 1 ? (
            <>
              <div className="toolbar">
                <h2>{t('Appointments', 'अपॉइंटमेंट')}</h2>
                <input
                  type="date"
                  aria-label="Schedule date"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                />
              </div>
              <VisitList rows={list} empty="No visits for this date" />
            </>
          ) : tab === 2 ? (
            <VisitList rows={drafts} empty="No unsigned drafts" />
          ) : (
            <Schedule doctor={me} />
          )}
        </Panel>
        <div className="stack">
          <Panel title={t('Practice overview', 'क्लिनिक अवलोकन')}>
            <Shortcut
              icon={ChartNoAxesColumn}
              label={t('Practice reports', 'रिपोर्ट')}
              detail="Attendance, waits and payments"
              to="reports"
            />
            <Shortcut
              label={t('Follow-ups', 'फ़ॉलो-अप')}
              icon={RefreshCcw}
              detail={follow.length + ' awaiting a booking'}
              to="follow-ups"
            />
            <Shortcut
              label={t('Messages', 'संदेश')}
              icon={MessagesSquare}
              detail={pending ? pending + ' awaiting your reply' : 'Patient conversations'}
              to="messages"
            />
            <Shortcut
              label={t('Shift briefing', 'शिफ्ट का सारांश')}
              icon={Sparkles}
              detail="Find visits and open work"
              to="assistant"
            />
          </Panel>
          <ClinicalLinks />
          <Panel title={t('Practice hours', 'उपलब्धता')} action={<More to="schedule">Edit</More>}>
            <div className="summary-line">
              <Clock3 />
              {me.hours?.opens} – {me.hours?.closes} IST
            </div>
            <p>{money((me.consultationFee || 0) * 100)} per video consultation</p>
          </Panel>
        </div>
      </div>
    </>
  );
}

export function AdminHome() {
  const { visits, go } = useClinic();
  const t = useLanguage();
  const { data } = useData<AdminData>('/admin');
  const review = visits.filter((v) => v.paymentStatus === 'review' || v.refundRequested);
  const follow = visits.filter((v) => v.followUp?.status === 'due');
  const appointments = upcoming(visits);
  const total = visits.filter((v) => v.paymentStatus === 'paid').reduce((sum, v) => sum + v.amount, 0);
  return (
    <>
      <Heading
        title={
          <>
            <span className="greeting">
              <ShieldCheck />
            </span>
            {t('Clinic operations', 'क्लिनिक प्रबंधन')}
          </>
        }
        sub="Scheduling, payment exceptions and practice activity."
      >
        <div className="wrap">
          <SandboxGuide />
          <button className="secondary" onClick={() => go('users')}>
            <Users />
            Manage people
          </button>
          <button className="primary" onClick={() => go('reception')}>
            <CalendarPlus />
            Reception
          </button>
        </div>
      </Heading>
      <Stats
        items={[
          ['Open visits', appointments.length, CalendarDays, () => go('appointments')],
          [
            'Active doctors',
            data?.users.filter((u) => u.role === 'doctor' && u.enabled && u.isVerified).length ?? '—',
            Stethoscope,
            () => go('users'),
          ],
          ['Payment review', review.length, ReceiptText, () => go('billing?view=review')],
          ['Net receipts', money(total), Layers3, () => go('billing?view=receipts')],
        ]}
      />
      <div className="grid">
        <div className="stack">
          <FrontDeskQueue visits={appointments} />
          {review.length > 0 && (
            <Panel title="Payment review">
              <VisitList rows={review} />
            </Panel>
          )}
          <Panel title="Upcoming visits" action={<More to="appointments" />}>
            <VisitList
              rows={appointments
                .filter((v) => v.paymentStatus !== 'review' && !v.checkedInAt && v.status !== 'in-progress')
                .slice(0, 8)}
              empty="No other upcoming visits"
            />
          </Panel>
          <Panel title="Activity by doctor">
            {data?.users
              .filter((u) => u.role === 'doctor')
              .map((d) => {
                const n = visits.filter((v) => v.doctor.id === d.id).length;
                return (
                  <div className="item" key={d.id}>
                    <Avatar name={d.name} />
                    <div className="grow">
                      <b>Dr. {d.name}</b>
                      <progress
                        aria-label={d.name + ' appointments'}
                        value={n}
                        max={Math.max(1, visits.length)}
                      />
                    </div>
                    <small>
                      {n} {n === 1 ? 'visit' : 'visits'}
                    </small>
                  </div>
                );
              })}
          </Panel>
        </div>
        <div className="stack">
          <Panel>
            <Shortcut
              label="What needs attention?"
              detail="Check follow-ups, delivery issues and payments"
              to="assistant?focus=outstanding"
              icon={Sparkles}
            />
            <Shortcut
              label="Follow-up queue"
              icon={CalendarCheck2}
              detail={
                follow.length +
                ' open · ' +
                follow.filter((v) => v.followUp?.outreach.state === 'requested').length +
                ' requests for help'
              }
              to="follow-ups"
            />
            <Shortcut
              label="Clinic reports"
              icon={ChartNoAxesColumn}
              detail="Visits, check-in waits and cash flow"
              to="reports"
            />
          </Panel>
          <ClinicalLinks />
          <Panel title="Latest activity" action={<More to="audit" />}>
            <div className="timeline">
              {visits
                .flatMap((v) => v.events.map((e) => ({ ...e, visit: v })))
                .sort((a, b) => b.at.localeCompare(a.at))
                .slice(0, 8)
                .map((e, i) => (
                  <div key={i}>
                    <b>{e.action}</b>
                    <small>
                      {e.by.name} · {stamp(e.at)}
                    </small>
                  </div>
                ))}
              {!visits.length && <Empty title="No visits recorded yet" />}
            </div>
          </Panel>
        </div>
      </div>
    </>
  );
}
export function VisitHeader({ v }: { v: Visit }) {
  const { me, go, open, visits } = useClinic();
  const { state } = useLocation();
  const from =
    me.role === 'doctor' && state?.returnVisit
      ? visits.find(
          (row) =>
            row.id === state.returnVisit &&
            row.patient.id === v.patient.id &&
            row.doctor.id === v.doctor.id,
        )
      : undefined;
  const who = me.role === 'patient' ? v.doctor : v.patient;
  return (
    <div className="page-heading">
      <div>
        <button className="link" onClick={() => (from ? open(from) : go('appointments'))}>
          {from ? '← Back to current visit' : '← Appointments'}
        </button>
        <div className="person">
          <Avatar name={who.name} size={52} />
          <div>
            <h1>
              {me.role === 'patient' ? 'Dr. ' : ''}
              {who.name}
            </h1>
            <p>
              {me.role !== 'patient' ? 'Dr. ' + v.doctor.name + ' · ' : ''}
              {v.specialty} · {when(v.date)} · {v.time} IST
              {v.sample && ' · Fictional example'}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
