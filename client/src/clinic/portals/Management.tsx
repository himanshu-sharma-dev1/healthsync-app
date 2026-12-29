import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Activity, AlarmClock, Plus, UserRound, Stethoscope } from 'lucide-react';
import { api, dateInClinic, stamp, title, today, useAction, useClinic, useData } from '../api';
import type { Account, AdminData, AIStatus, User } from '../types';
import { Avatar, Dialog, Empty, Heading, Panel, Problem, Status } from '../ui';

export function PasswordPanel() {
  const { me } = useClinic();
  const [message, setMessage] = useState('');
  const { busy, error, run, clear } = useAction();
  if (me.demo) return null;
  return (
    <Panel className="spaced" title="Account password">
      <form
        className="stack"
        onChange={() => {
          clear();
          setMessage('');
        }}
        onSubmit={(e) => {
          e.preventDefault();
          const form = e.currentTarget;
          const values = new FormData(form);
          run(async () => {
            if (values.get('newPassword') !== values.get('confirm'))
              throw new Error('New passwords don’t match.');
            const response = await api<{ message: string }>(
              '/auth/password',
              { currentPassword: values.get('currentPassword'), newPassword: values.get('newPassword') },
              'PUT',
            );
            form.reset();
            setMessage(response.message);
          });
        }}
      >
        <p>Replace your initial password here. Other sessions will be signed out.</p>
        <input type="hidden" name="username" autoComplete="username" value={me.email} />
        <label>
          Current password
          <input
            type="password"
            name="currentPassword"
            autoComplete="current-password"
            maxLength={72}
            required
          />
        </label>
        <div className="form-row">
          <label>
            New password
            <input
              type="password"
              name="newPassword"
              autoComplete="new-password"
              minLength={10}
              maxLength={72}
              placeholder="10 characters or more"
              required
            />
          </label>
          <label>
            Confirm new password
            <input
              type="password"
              name="confirm"
              autoComplete="new-password"
              minLength={10}
              maxLength={72}
              required
            />
          </label>
        </div>
        <Problem error={error} />
        <div className="wrap">
          <button type="submit" className="secondary" disabled={busy}>
            Change password
          </button>
          {message && <b role="status">{message}</b>}
        </div>
      </form>
    </Panel>
  );
}

export function Profile() {
  const { me } = useClinic();
  const { busy, run, error } = useAction();
  const [saved, setSaved] = useState(false);
  return (
    <>
      <Heading title="My profile" sub={me.name + ' · ' + me.email} />
      <Panel title="Visit preparation">
        <form
          className="stack"
          onChange={() => setSaved(false)}
          onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            const list = (key: string) =>
              String(f.get(key))
                .split(',')
                .map((s) => s.trim())
                .filter(Boolean);
            run(async () => {
              const start = f.get('quietStart'),
                end = f.get('quietEnd');
              if (!!start !== !!end || (start && start === end))
                throw new Error(
                  'Choose distinct start and end times, or clear both to disable quiet hours.',
                );
              await api(
                '/auth/profile',
                {
                  ...Object.fromEntries(f),
                  conditions: list('conditions'),
                  allergies: list('allergies'),
                  reminderOptIn: f.has('reminderOptIn'),
                },
                'PUT',
              );
              setSaved(true);
            });
          }}
        >
          <p>
            Your assigned doctor can review your background during a visit. Only use fictional information.
          </p>
          <div className="form-row">
            <label>
              Phone
              <input name="phone" defaultValue={me.phone || ''} />
            </label>
            <label>
              Emergency contact
              <input name="emergencyContact" defaultValue={me.emergencyContact || ''} />
            </label>
          </div>
          <label>
            Allergies, separated by commas
            <input name="allergies" defaultValue={me.allergies?.join(', ')} />
          </label>
          <label>
            Conditions, separated by commas
            <input name="conditions" defaultValue={me.conditions?.join(', ')} />
          </label>
          <label>
            Background
            <textarea rows={4} name="medicalHistory" defaultValue={me.medicalHistory || ''} />
          </label>
          <div className="rule" />
          <h2 className="wrap">
            <AlarmClock />
            Reminders
          </h2>
          <label className="checkbox">
            <input type="checkbox" name="reminderOptIn" defaultChecked={me.reminderOptIn} />
            Appointment, medicine and follow-up reminders
          </label>
          <div className="form-row">
            <label>
              Reminder channel
              <select name="reminderChannel" defaultValue={me.reminderChannel || 'both'}>
                <option value="in-app">HealthSync inbox only</option>
                <option value="both">Inbox and test email</option>
                <option value="mail">Test email only</option>
              </select>
            </label>
            <label>
              Reminder language
              <select name="reminderLanguage" defaultValue={me.reminderLanguage || 'en'}>
                <option value="en">English</option>
                <option value="hi">हिन्दी · Hindi</option>
              </select>
            </label>
          </div>
          <div className="form-row">
            <label>
              Quiet hours start
              <input type="time" name="quietStart" defaultValue={me.quietStart || ''} />
            </label>
            <label>
              Quiet hours end
              <input type="time" name="quietEnd" defaultValue={me.quietEnd || ''} />
            </label>
          </div>
          <small>
            Use IST. Leave both times blank to receive alerts at any hour. Quiet hours delay reminders only.
            Visit and medicine times stay the same.
          </small>
          <small>
            Booking updates, receipts and team messages remain available. Test emails stay in the private
            test mailbox.
          </small>
          <Problem error={error} />
          <div className="wrap">
            <button className="primary" disabled={busy}>
              Save profile
            </button>
            {saved && <b role="status">Profile saved</b>}
          </div>
        </form>
      </Panel>
      <PasswordPanel />
    </>
  );
}
export function Schedule({ doctor }: { doctor: User }) {
  const { busy, run, error } = useAction();
  const [saved, setSaved] = useState(false);
  const plan = doctor.hours!;
  const [leave, setLeave] = useState(plan.leave);
  return (
    <form
      className="stack"
      onChange={() => setSaved(false)}
      onSubmit={(e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        run(async () => {
          await api(
            '/doctors/' + doctor.id + '/hours',
            {
              opens: data.get('opens'),
              closes: data.get('closes'),
              days: data.getAll('days').map(Number),
              leave,
            },
            'PUT',
          );
          setSaved(true);
        });
      }}
    >
      <p>Appointments are 30 minutes long. All hours are in IST.</p>
      <div className="form-row">
        <label>
          Start time
          <input type="time" step={1800} name="opens" required defaultValue={plan.opens} />
        </label>
        <label>
          End time
          <input type="time" step={1800} name="closes" required defaultValue={plan.closes} />
        </label>
      </div>
      <div className="wrap">
        {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d, i) => (
          <label key={d} className="checkbox">
            <input type="checkbox" name="days" value={i} defaultChecked={plan.days.includes(i)} />
            {d}
          </label>
        ))}
      </div>
      <label>
        Add a day off
        <input
          type="date"
          min={today()}
          value=""
          onChange={(e) => {
            if (e.target.value) setLeave([...new Set([...leave, e.target.value])].sort());
          }}
        />
      </label>
      <div className="wrap">
        {leave.map((d) => (
          <button
            type="button"
            className="secondary"
            key={d}
            onClick={() => {
              setSaved(false);
              setLeave(leave.filter((t) => t !== d));
            }}
          >
            {d} ×
          </button>
        ))}
      </div>
      <Problem error={error} />
      <div className="wrap">
        <button className="primary" disabled={busy}>
          Save hours
        </button>
        {saved && <span role="status">Hours saved</span>}
      </div>
    </form>
  );
}
function DoctorForm({ doctor, close }: { doctor?: Account; close: () => void }) {
  const { busy, run, error } = useAction();
  return (
    <form
      className="stack"
      onSubmit={(e) => {
        e.preventDefault();
        const fields = Object.fromEntries(new FormData(e.currentTarget));
        run(async () => {
          await api(
            '/admin/doctors' + (doctor ? '/' + doctor.id : ''),
            {
              ...fields,
              experience: Number(fields.experience),
              consultationFee: Number(fields.consultationFee),
            },
            doctor ? 'PUT' : 'POST',
          );
          close();
        });
      }}
    >
      {!doctor && (
        <>
          <div className="form-row">
            <label>
              First name
              <input name="firstName" required />
            </label>
            <label>
              Last name
              <input name="lastName" required />
            </label>
          </div>
          <label>
            Email
            <input type="email" name="email" required />
          </label>
          <label>
            Initial password
            <input type="password" autoComplete="new-password" name="password" minLength={10} required />
          </label>
        </>
      )}
      <label>
        Specialty
        <input name="specialty" required defaultValue={doctor?.specialty} />
      </label>
      <label>
        Languages
        <input name="language" required defaultValue={doctor?.language} />
      </label>
      <div className="form-row">
        <label>
          Experience in years
          <input
            type="number"
            min={0}
            max={80}
            name="experience"
            defaultValue={doctor?.experience}
            required
          />
        </label>
        <label>
          Fee in INR
          <input
            type="number"
            min={1}
            max={100000}
            name="consultationFee"
            defaultValue={doctor?.consultationFee}
            required
          />
        </label>
      </div>
      <Problem error={error} />
      <button disabled={busy} className="primary">
        {doctor ? 'Save details' : 'Add for review'}
      </button>
    </form>
  );
}
export function People() {
  const { go } = useClinic();
  const { data, error: failure } = useData<AdminData>('/admin');
  const [query, setQuery] = useState('');
  const [dialog, setDialog] = useState<{ mode: string; user?: Account }>();
  const { busy, run, error, clear } = useAction();
  const [filter, setFilter] = useState('All');
  const [suspend, setSuspend] = useState<Account>();
  const groups: Record<string, (u: Account) => boolean> = {
    All: () => true,
    Doctors: (u) => u.role === 'doctor',
    Patients: (u) => u.role === 'patient',
    Laboratory: (u) => u.role === 'lab',
    Pharmacy: (u) => u.role === 'pharmacy',
    'Awaiting approval': (u) => u.role === 'doctor' && !u.isVerified && u.enabled,
    Suspended: (u) => !u.enabled,
  };
  const people = data?.users.filter(
    (u) =>
      groups[filter](u) &&
      [u.name, u.email, u.role, u.specialty].join(' ').toLowerCase().includes(query.toLowerCase().trim()),
  );
  const closeSuspend = () => {
    setSuspend(undefined);
    clear();
  };
  const update = (u: Account, updates: object) => run(() => api('/admin/users/' + u.id, updates, 'PATCH'));
  return (
    <>
      <Heading title="People" sub="Review doctor profiles and manage clinic access.">
        <button className="primary" onClick={() => setDialog({ mode: 'Add doctor' })}>
          <Plus />
          Add doctor
        </button>
      </Heading>
      <Panel>
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search by name, email, role or specialty"
          aria-label="Search people"
        />
        <div className="tabs account-filters spaced">
          {Object.keys(groups).map((name) => (
            <button key={name} aria-pressed={filter === name} onClick={() => setFilter(name)}>
              {name}
            </button>
          ))}
        </div>
        {!suspend && <Problem error={error || failure?.message} />}
        {people?.length === 0 && (
          <Empty title="No matching accounts">
            <button
              className="link"
              onClick={() => {
                setFilter('All');
                setQuery('');
              }}
            >
              Clear filters
            </button>
          </Empty>
        )}
        {people?.map((u) => (
          <div className="item person-row" key={u.id}>
            <Avatar name={u.name} />
            <div className="grow">
              <b>{u.name}</b>
              <small>
                {title(u.role)}
                {u.specialty ? ' · ' + u.specialty : ''} · {u.email}
              </small>
            </div>
            <Status
              value={!u.enabled ? 'suspended' : u.role === 'doctor' && !u.isVerified ? 'review' : 'active'}
            />
            <div className="wrap">
              {u.role === 'patient' && u.enabled && (
                <button className="link" onClick={() => go('reception?patient=' + u.id)}>
                  Book visit
                </button>
              )}
              {u.role === 'doctor' && (
                <>
                  <button className="link" onClick={() => setDialog({ mode: 'Practice hours', user: u })}>
                    Hours
                  </button>
                  <button className="link" onClick={() => setDialog({ mode: 'Doctor details', user: u })}>
                    Details
                  </button>
                  {!u.isVerified && u.enabled && (
                    <button
                      disabled={busy}
                      className="secondary"
                      onClick={() => update(u, { isVerified: true })}
                    >
                      Approve
                    </button>
                  )}
                </>
              )}
              {u.role !== 'admin' && (
                <button
                  disabled={busy}
                  className="secondary"
                  onClick={() => {
                    if (u.enabled) {
                      clear();
                      setSuspend(u);
                    } else update(u, { enabled: true });
                  }}
                >
                  {u.enabled ? 'Suspend' : 'Restore'}
                </button>
              )}
            </div>
          </div>
        ))}
      </Panel>
      {suspend && (
        <Dialog title={'Suspend ' + suspend.name + '?'} close={closeSuspend}>
          <div className="stack">
            <p>{suspend.email}</p>
            <p>
              This signs the user out and blocks further sign-ins. Appointments and records stay in the
              clinic. You can restore access from People.
            </p>
            <Problem error={error} />
            <div className="wrap">
              <button className="secondary" disabled={busy} onClick={closeSuspend}>
                Keep active
              </button>
              <button
                className="primary destructive"
                disabled={busy}
                onClick={() =>
                  run(async () => {
                    await api('/admin/users/' + suspend.id, { enabled: false }, 'PATCH');
                    setSuspend(undefined);
                  })
                }
              >
                Confirm suspension
              </button>
            </div>
          </div>
        </Dialog>
      )}
      {dialog && (
        <Dialog title={dialog.mode} close={() => setDialog(undefined)}>
          {dialog.mode === 'Practice hours' ? (
            <Schedule doctor={dialog.user!} />
          ) : (
            <DoctorForm doctor={dialog.user} close={() => setDialog(undefined)} />
          )}
        </Dialog>
      )}
    </>
  );
}
export function Audit() {
  const { visits, open } = useClinic();
  const { data, error } = useData<AdminData>('/admin');
  const [query, setQuery] = useState('');
  const [where, choose] = useState('All');
  const [date, setDate] = useState('');
  const [limit, setLimit] = useState(30);
  const ai = useData<AIStatus>('/ai/status');
  const name = (id: string) => data?.users.find((u) => u.id === id)?.name || 'Clinic';
  const changes = [
    ...visits.flatMap((v) =>
      v.events.map((e) => ({
        actor: e.by.name,
        at: e.at,
        action: e.action,
        subject: v.patient.name,
        visit: v,
      })),
    ),
    ...(data?.changes.map((c) => ({
      actor: name(c.who),
      subject: name(c.subject),
      action: c.action,
      at: c.at,
      visit: undefined,
    })) || []),
  ].sort((a, b) => b.at.localeCompare(a.at));
  const visible = changes.filter(
    (c) =>
      (where === 'All' || (where === 'Visits' ? !!c.visit : !c.visit)) &&
      (!date || dateInClinic(c.at) === date) &&
      [c.action, c.actor, c.subject, c.visit?.doctor.name, c.visit?.id]
        .join(' ')
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
  );
  const clearFilters = () => {
    setQuery('');
    setDate('');
    choose('All');
    setLimit(30);
  };
  return (
    <>
      <Heading title="Operations log" sub="Service health and recorded changes" />
      <div className="grid">
        <Panel title="Audit history" action={<small>{visible.length} entries</small>}>
          <div className="stack audit-filters">
            <input
              type="search"
              aria-label="Search operations"
              placeholder="Find a person, action or visit number"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setLimit(30);
              }}
            />
            <div className="wrap">
              <div className="tabs">
                {['All', 'Visits', 'Accounts'].map((name) => (
                  <button
                    key={name}
                    aria-pressed={where === name}
                    onClick={() => {
                      choose(name);
                      setLimit(30);
                    }}
                  >
                    {name}
                  </button>
                ))}
              </div>
              <input
                type="date"
                aria-label="Action date in IST"
                value={date}
                onChange={(e) => {
                  setDate(e.target.value);
                  setLimit(30);
                }}
              />
              {(date || query || where !== 'All') && (
                <button className="link" onClick={clearFilters}>
                  Clear filters
                </button>
              )}
            </div>
          </div>
          <Problem error={error?.message} />
          {!visible.length && (
            <Empty title={changes.length ? 'No matching changes' : 'No changes recorded'} />
          )}
          <div className="timeline audit-events">
            {visible.slice(0, limit).map((c, i) => (
              <div key={i}>
                <b>
                  {c.action} · {c.subject}
                </b>
                <small>
                  {c.actor} · {stamp(c.at)} IST {c.visit ? ' · #' + c.visit.id.slice(-8).toUpperCase() : ''}
                </small>
                {c.visit && (
                  <button className="link" onClick={() => open(c.visit!)}>
                    Open visit
                  </button>
                )}
              </div>
            ))}
          </div>
          {visible.length > limit && (
            <button className="secondary spaced" onClick={() => setLimit(limit + 30)}>
              Show more changes
            </button>
          )}
        </Panel>
        <Panel title="Services">
          <div className="item">
            <Activity />
            Database <Status value={data?.database ? 'active' : 'unknown'} />
          </div>
          <div className="item">
            <Stethoscope />
            Assistant <Status value={ai.data?.available ? 'active' : 'unavailable'} />
          </div>
          <div className="item">
            <UserRound />
            Users <b>{data?.users.length ?? '—'}</b>
          </div>
          <p>Assistant requests since restart</p>
          <div className="summary-line">
            {ai.data?.requests ?? '—'} requests · {ai.data?.failures ?? '—'} failed
          </div>
          <small>Last response {ai.data?.lastMs == null ? 'unavailable' : ai.data.lastMs + ' ms'}</small>
        </Panel>
      </div>
    </>
  );
}

type Delivery = {
  id: string;
  kind: string;
  status: string;
  visitId: string;
  tries: number;
  createdAt: string;
  due: string;
  acceptedAt?: string;
};
export function Deliveries() {
  const [params, show] = useSearchParams();
  const item = params.get('item');
  const { data, error: failure } = useData<Delivery[]>(
    '/admin/deliveries' + (item ? '?item=' + encodeURIComponent(item) : ''),
    5000,
  );
  const { go } = useClinic();
  const [filter, setFilter] = useState('All');
  const { run, error, busy } = useAction();
  const items = data?.filter(
    (d) =>
      filter === 'All' ||
      (filter === 'Review'
        ? ['review', 'unavailable'].includes(d.status)
        : d.status === filter.toLowerCase()),
  );
  return (
    <>
      <Heading
        title="Notification center"
        sub="Test email · The private mailbox accepts test mail. Nothing is delivered externally."
      />
      <Panel>
        <div className="tabs">
          {item ? (
            <button
              onClick={() => {
                show({});
                setFilter('All');
              }}
            >
              View all notifications
            </button>
          ) : (
            ['All', 'Queued', 'Accepted', 'Review'].map((t) => (
              <button key={t} aria-pressed={filter === t} onClick={() => setFilter(t)}>
                {t}
              </button>
            ))
          )}
        </div>
        <p className="spaced">
          Review uncertain deliveries before retrying. Mailbox acceptance does not confirm that a patient
          read the message.
        </p>
        <Problem error={error || failure?.message} />
        {items?.map((d) => (
          <div key={d.id} className="item">
            <div className="grow">
              <b>{d.kind}</b>
              <small>
                {d.acceptedAt ? 'Accepted ' + stamp(d.acceptedAt) : 'Due ' + stamp(d.due)} · Attempts{' '}
                {d.tries}
              </small>
            </div>
            <Status value={d.status} />
            <button className="link" onClick={() => go('visit/' + d.visitId)}>
              Visit
            </button>
            {['unavailable', 'review'].includes(d.status) && (
              <button
                className="secondary"
                disabled={busy}
                onClick={() => run(() => api('/admin/deliveries/' + d.id + '/retry', {}))}
              >
                Retry
              </button>
            )}
          </div>
        ))}
        {items?.length === 0 && <Empty title="No matching notifications" />}
      </Panel>
    </>
  );
}
