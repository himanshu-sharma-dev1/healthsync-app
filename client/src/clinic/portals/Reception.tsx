import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ArrowRight, CalendarDays, ChevronLeft, ChevronRight, Search, UserPlus } from 'lucide-react';
import { api, today, useAction, useClinic, useData, when } from '../api';
import type { Account, AdminData } from '../types';
import { Avatar, Dialog, Empty, Heading, Panel, Problem, VisitList } from '../ui';
import { Booking } from '../features/Booking';

function Registration({ done, close }: { done: (p: Account) => void; close: () => void }) {
  const { run, busy, error } = useAction();
  return (
    <Dialog title="Register patient" close={close}>
      <form
        className="stack"
        onSubmit={(e) => {
          e.preventDefault();
          const payload = Object.fromEntries(new FormData(e.currentTarget));
          run(async () => done(await api<Account>('/admin/patients', payload)));
        }}
      >
        <p>
          Use fictional details. The patient can sign in with the email and initial password you enter here.
        </p>
        <div className="form-row">
          <label>
            First name
            <input name="firstName" autoComplete="off" required maxLength={80} />
          </label>
          <label>
            Last name
            <input name="lastName" autoComplete="off" required maxLength={80} />
          </label>
        </div>
        <label>
          Email
          <input name="email" type="email" autoComplete="off" required maxLength={200} />
        </label>
        <label>
          Initial password
          <input
            name="password"
            type="password"
            autoComplete="new-password"
            required
            minLength={10}
            maxLength={72}
            placeholder="10 characters or more"
          />
        </label>
        <Problem error={error} />
        <button className="primary" disabled={busy}>
          <UserPlus />
          Register and book
        </button>
      </form>
    </Dialog>
  );
}
export function Reception() {
  const { data, error } = useData<AdminData>('/admin');
  const [params, setParams] = useSearchParams();
  const { visits } = useClinic();
  const [newPatient, creating] = useState(false);
  const [query, search] = useState('');
  const [date, setDate] = useState(today);
  const [doctor, setDoctor] = useState('');
  const id = params.get('patient');
  const patients = data?.users.filter((u) => u.role === 'patient' && u.enabled);
  const chosen = patients?.find((p) => p.id === id);
  const options = patients?.filter((p) =>
    (p.name + ' ' + p.email).toLowerCase().includes(query.toLowerCase().trim()),
  );
  const shift = (delta: number) =>
    setDate(new Date(Date.parse(date) + delta * 86400000).toISOString().slice(0, 10));
  const queue = visits
    .filter(
      (v) =>
        v.date === date &&
        (!doctor || v.doctor.id === doctor) &&
        !['expired', 'cancelled'].includes(v.status),
    )
    .sort((a, b) => a.start.localeCompare(b.start));
  const next =
    !queue.length &&
    visits
      .filter(
        (v) =>
          v.date > date &&
          (!doctor || v.doctor.id === doctor) &&
          ['reserved', 'confirmed', 'in-progress'].includes(v.status),
      )
      .sort((a, b) => a.start.localeCompare(b.start))[0];
  if (chosen)
    return (
      <>
        <div className="panel toolbar desk-choice">
          <div className="wrap">
            <Avatar name={chosen.name} />
            <div className="grow">
              <small>Booking on behalf of</small>
              <h2>{chosen.name}</h2>
              <small>{chosen.email}</small>
            </div>
          </div>
          <button className="secondary" onClick={() => setParams({})}>
            Change patient
          </button>
        </div>
        <Booking forPatient={chosen} key={chosen.id} />
      </>
    );
  return (
    <>
      <Heading title="Reception" sub="Select a patient to book a time or open a visit to check them in.">
        <button className="primary" onClick={() => creating(true)}>
          <UserPlus /> Register patient
        </button>
      </Heading>
      <Problem error={error?.message} />
      {data && id && !chosen && (
        <Problem error="This account cannot be booked. Choose an active patient." />
      )}
      <div className="grid reception-grid">
        <Panel
          title="Daily schedule"
          action={
            <button className="link" onClick={() => setDate(today())}>
              Today
            </button>
          }
        >
          <div className="toolbar day-controls">
            <div className="wrap">
              <button className="icon" aria-label="Previous day" onClick={() => shift(-1)}>
                <ChevronLeft />
              </button>
              <input
                aria-label="Schedule date"
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value || today())}
              />
              <button className="icon" aria-label="Next day" onClick={() => shift(1)}>
                <ChevronRight />
              </button>
            </div>
            <select
              aria-label="Filter schedule by doctor"
              value={doctor}
              onChange={(e) => setDoctor(e.target.value)}
            >
              <option value="">All doctors</option>
              {data?.users
                .filter((p) => p.role === 'doctor')
                .map((d) => (
                  <option key={d.id} value={d.id}>
                    Dr. {d.name}
                  </option>
                ))}
            </select>
          </div>
          <div className="day-heading">
            <CalendarDays />
            <b>{when(date, { weekday: 'long', month: 'long', day: 'numeric' })}</b>
            <small>
              {queue.length} {queue.length === 1 ? 'visit' : 'visits'} · IST
            </small>
          </div>
          <VisitList rows={queue} empty="No visits on this day" />
          {next && (
            <button className="secondary wide" onClick={() => setDate(next.date)}>
              Next visit · {when(next.date)} at {next.time}
              <ArrowRight />
            </button>
          )}
        </Panel>
        <Panel title="Book for a patient">
          <div className="search">
            <Search />
            <input
              aria-label="Find patient"
              type="search"
              placeholder="Name or email"
              value={query}
              onChange={(e) => search(e.target.value)}
            />
          </div>
          <div className="list spaced">
            {options?.map((p) => (
              <button className="item" key={p.id} onClick={() => setParams({ patient: p.id })}>
                <Avatar name={p.name} />
                <div className="grow">
                  <b>{p.name}</b>
                  <small>{p.email}</small>
                </div>
                <ArrowRight />
              </button>
            ))}
            {options?.length === 0 && (
              <Empty title="No matching patients">
                <button className="link" onClick={() => creating(true)}>
                  Add a new patient
                </button>
              </Empty>
            )}
          </div>
        </Panel>
      </div>
      {newPatient && (
        <Registration
          close={() => creating(false)}
          done={(p) => {
            creating(false);
            setParams({ patient: p.id });
          }}
        />
      )}
    </>
  );
}
