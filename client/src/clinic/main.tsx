import { useEffect, useState, lazy, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query';
import { Navigation, hasSection } from './Navigation';
import { CareBoard } from './features/Care';
import { StartVisit } from './features/StartVisit';
import { api, apiRoot, roomOpen, Clinic, endSession, title, token, useClinic, useData } from './api';
import { Empty, Heading, Logo, Panel, Problem } from './ui';
import type { Config, User, Alert, Visit, Draft } from './types';
import { FrontDesk } from './FrontDesk';
import { Preferences } from './Preferences';
import { AdminHome, DoctorHome, PatientHome } from './portals/Home';
import { Booking } from './features/Booking';
import { Reception } from './portals/Reception';
import { FollowUps } from './features/FollowUps';
import { Patients } from './features/Patients';
import { Assistant } from './features/Assistant';
import { Alerts, Appointments } from './features/Lists';
import { Messages } from './features/Messages';
import { Records } from './features/History';
import { Billing } from './features/Billing';
import { Medicines } from './features/Medicines';
import { VisitPage } from './features/Visit';
import { Audit, Deliveries, People, Profile, Schedule, PasswordPanel } from './portals/Management';
import '@fontsource-variable/inter';
import './style.css';
import './workspace.css';

const Call = lazy(() => import('./features/Call').then((m) => ({ default: m.Call })));
const Reports = lazy(() => import('./portals/Reports').then((m) => ({ default: m.Reports })));
const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
function Content({ section, id }: { section: string; id?: string }) {
  const { me, visits, config } = useClinic();
  const v = visits.find((row) => row.id === id);
  const staff = ['lab', 'pharmacy'].includes(me.role);
  if (section === 'notifications' && !staff) return <Alerts />;
  if (!staff && ['visit', 'move', 'follow', 'call'].includes(section)) {
    if (!v)
      return (
        <Panel>
          <Empty title="Visit unavailable" />
        </Panel>
      );
    if (section === 'move') return <Booking reschedule={v} />;
    if (section === 'follow' && me.role !== 'doctor' && v.followUp?.status === 'due')
      return <Booking follow={v} />;
    if (section === 'call' && me.role !== 'admin' && roomOpen(v, config))
      return (
        <Suspense fallback={<p>Loading room…</p>}>
          <Call v={v} />
        </Suspense>
      );
    return <VisitPage v={v} />;
  }
  if (!hasSection(me.role, section)) return <Navigate replace to={'/' + me.role + '/home'} />;
  switch (section) {
    case 'care':
      return <CareBoard />;
    case 'account':
      return (
        <>
          <Heading title="My account" sub={me.name} />
          {me.demo ? (
            <Panel>Use the shared clinic code to sign into this example profile.</Panel>
          ) : (
            <PasswordPanel />
          )}
        </>
      );
    case 'start':
      return <StartVisit />;
    case 'home':
      if (staff) return <CareBoard />;
      return me.role === 'patient' ? (
        <PatientHome />
      ) : me.role === 'doctor' ? (
        <DoctorHome />
      ) : (
        <AdminHome />
      );
    case 'book':
      return <Booking />;
    case 'reception':
      return <Reception />;
    case 'reports':
      return (
        <Suspense fallback={<p>Loading reports…</p>}>
          <Reports />
        </Suspense>
      );
    case 'patients':
      return <Patients />;
    case 'appointments':
      return <Appointments />;
    case 'billing':
      return <Billing />;
    case 'records':
      return <Records />;
    case 'medicines':
      return <Medicines />;
    case 'messages':
      return <Messages />;
    case 'assistant':
      return <Assistant />;
    case 'profile':
      return <Profile />;
    case 'schedule':
      return (
        <>
          <Heading title="Practice hours" sub={'Availability for Dr. ' + me.name} />
          <Panel>
            <Schedule doctor={me} />
          </Panel>
          <PasswordPanel />
        </>
      );
    case 'follow-ups':
      return <FollowUps />;
    case 'users':
      return <People />;
    case 'deliveries':
      return <Deliveries />;
    case 'audit':
      return <Audit />;
  }
}
function Workspace({ me, config, leave }: { me: User; config: Config; leave: () => void }) {
  const { pathname, search } = useLocation();
  const [, portal, section, id] = pathname.split('/');
  const staff = ['lab', 'pharmacy'].includes(me.role);
  // Tab memory only. Switching between the room and the visit must not erase work.
  const [edits] = useState(() => new Map<string, Draft>());
  const [messageDrafts] = useState(() => new Map<string, string>());
  const [visitNote, setVisitNote] = useState('');
  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => {
      if (edits.size || visitNote.trim()) {
        event.preventDefault();
        event.returnValue = true;
      }
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [edits, visitNote]);
  const navigate = useNavigate();
  const go = (path: string) => navigate('/' + me.role + '/' + path);
  const inConversation = ['call', 'messages', 'visit'].includes(section);
  const visits = useData<Visit[]>('/appointments', inConversation ? 2500 : 6500, !staff);
  const alerts = useData<Alert[]>(
    '/notifications',
    inConversation
      ? 3500
      : (me.role === 'patient' && section === 'home') || section === 'notifications'
        ? 6500
        : 15000,
    !staff,
  );
  useEffect(() => {
    window.scrollTo(0, 0);
    document.title = title(section || 'Home') + ' · HealthSync';
  }, [pathname, section]);
  if (me.role !== portal || !section) {
    const doctorId = new URLSearchParams(search).get('doctor');
    const booking =
      me.role === 'patient' && pathname === '/login' && doctorId && /^[a-f0-9]{24}$/.test(doctorId);
    return <Navigate replace to={booking ? '/patient/book?doctor=' + doctorId : '/' + me.role + '/home'} />;
  }
  return (
    <Clinic.Provider
      value={{
        me,
        edits,
        messageDrafts,
        visitNote,
        setVisitNote,
        visits: visits.data || [],
        retryVisits: visits.isRefetchError
          ? () => void visits.refetch({ cancelRefetch: false })
          : undefined,
        config,
        alerts: alerts.data || [],
        go,
        open: (v) => go('visit/' + v.id),
      }}
    >
      <div className={'workspace ' + me.role}>
        <Navigation section={section} leave={leave} />
        <main className="shell">
          {visits.error && <Problem error="Visit list unavailable. Reconnecting…" />}
          {visits.data || staff ? (
            <Content key={pathname} section={section} id={id} />
          ) : (
            !visits.error && <p>Loading visits…</p>
          )}
        </main>
      </div>
    </Clinic.Provider>
  );
}
function App() {
  const [signed, setSigned] = useState(!!token());
  const root = apiRoot();
  const config = useQuery({
    queryKey: ['/config', root],
    queryFn: () => api<Config>('/config', undefined, 'GET', undefined, root),
  });
  const user = useData<User>('/auth/me', 30000, signed);
  const navigate = useNavigate();
  function leave() {
    endSession();
    setSigned(false);
    queryClient.clear();
    navigate('/login', { replace: true });
  }
  useEffect(() => {
    const expired = () => leave();
    window.addEventListener('clinic-expired', expired);
    return () => window.removeEventListener('clinic-expired', expired);
  });
  if (!config.data || (signed && !user.data))
    return (
      <div className="loading">
        <Logo />
        {config.error || user.error ? (
          <>
            <Problem error="Clinic unavailable" />
            <button className="secondary" onClick={() => location.reload()}>
              Retry
            </button>
          </>
        ) : (
          <p>Opening your clinic…</p>
        )}
      </div>
    );
  if (!signed || !user.data)
    return (
      <FrontDesk
        config={config.data}
        onLogin={(me) => {
          queryClient.setQueryData(['/auth/me'], me);
          setSigned(true);
        }}
      />
    );
  return <Workspace me={user.data} config={config.data} leave={leave} />;
}
createRoot(document.getElementById('root')!).render(
  <QueryClientProvider client={queryClient}>
    <BrowserRouter>
      <Preferences>
        <App />
      </Preferences>
    </BrowserRouter>
  </QueryClientProvider>,
);
