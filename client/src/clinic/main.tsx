import { useEffect, useState, lazy, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  Activity,
  ChartNoAxesColumn,
  Bell,
  Bot,
  ChevronDown,
  CalendarDays,
  CalendarPlus,
  ClipboardList,
  Clock3,
  FileText,
  House,
  LogOut,
  Menu,
  MessagesSquare,
  Pill,
  ReceiptText,
  Sparkles,
  UserRound,
  Users,
  X,
  type LucideIcon,
} from 'lucide-react';
import { api, Clinic, endSession, title, token, useClinic, useData } from './api';
import { Avatar, Empty, Heading, Logo, Panel, Problem } from './ui';
import type { Role, Config, User, Alert, Visit, Draft } from './types';
import { FrontDesk } from './FrontDesk';
import { DisplayControls, LanguageControl, Preferences, useLanguage } from './Preferences';
import { AdminHome, DoctorHome, PatientHome } from './portals/Home';
import { Booking } from './features/Booking';
import { Reception } from './portals/Reception';
import { Reports } from './portals/Reports';
import { FollowUps } from './features/FollowUps';
import { Alerts, Appointments, Assistant } from './features/Lists';
import { Messages } from './features/Messages';
import { Records } from './features/History';
import { Billing } from './features/Billing';
import { Medicines } from './features/Medicines';
import { VisitPage } from './features/Visit';
import { Audit, Deliveries, People, Profile, Schedule, PasswordPanel } from './portals/Management';
import '@fontsource-variable/inter';
import './style.css';

const Call = lazy(() => import('./features/Call').then((m) => ({ default: m.Call })));
const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
const links: Record<Role, [string, string, LucideIcon][]> = {
  patient: [
    ['home', 'Dashboard', House],
    ['book', 'Find doctors', CalendarPlus],
    ['appointments', 'Appointments', CalendarDays],
    ['medicines', 'Medicines', Pill],
    ['messages', 'Messages', MessagesSquare],
    ['records', 'My records', FileText],
    ['follow-ups', 'Follow-ups', CalendarPlus],
    ['billing', 'Payments', ReceiptText],
    ['assistant', 'Care assistant', Sparkles],
    ['profile', 'My profile', UserRound],
  ],
  doctor: [
    ['home', 'Dashboard', House],
    ['appointments', 'Appointments', CalendarDays],
    ['schedule', 'Practice hours', Clock3],
    ['records', 'Clinical records', ClipboardList],
    ['follow-ups', 'Follow-ups', CalendarPlus],
    ['messages', 'Messages', MessagesSquare],
    ['billing', 'Earnings', ReceiptText],
    ['reports', 'Practice reports', ChartNoAxesColumn],
    ['assistant', 'Clinical assistant', Sparkles],
  ],
  admin: [
    ['home', 'Overview', House],
    ['users', 'People', Users],
    ['appointments', 'Appointments', CalendarDays],
    ['billing', 'Payments', ReceiptText],
    ['reception', 'Reception', CalendarPlus],
    ['follow-ups', 'Follow-ups', ClipboardList],
    ['deliveries', 'Notification center', Bell],
    ['reports', 'Clinic reports', ChartNoAxesColumn],
    ['audit', 'Operations log', Activity],
    ['assistant', 'Clinic assistant', Sparkles],
  ],
};
const translations: Record<string, string> = {
  home: 'डैशबोर्ड',
  book: 'डॉक्टर खोजें',
  appointments: 'अपॉइंटमेंट',
  medicines: 'दवाएँ',
  messages: 'संदेश',
  records: 'रिकॉर्ड',
  billing: 'भुगतान',
  assistant: 'सहायक',
  profile: 'प्रोफ़ाइल',
  schedule: 'उपलब्धता',
  'follow-ups': 'फ़ॉलो-अप',
  users: 'लोग',
  reception: 'स्वागत कक्ष',
  deliveries: 'सूचनाएँ',
  audit: 'ऑडिट लॉग',
  reports: 'रिपोर्ट',
};
function Content({ section, id }: { section: string; id?: string }) {
  const { me, visits } = useClinic();
  const v = visits.find((row) => row.id === id);
  if (section === 'notifications') return <Alerts />;
  if (['visit', 'move', 'follow', 'call'].includes(section)) {
    if (!v)
      return (
        <Panel>
          <Empty title="Visit unavailable" />
        </Panel>
      );
    if (section === 'move') return <Booking reschedule={v} />;
    if (section === 'follow' && me.role !== 'doctor' && v.followUp?.status === 'due')
      return <Booking follow={v} />;
    if (section === 'call' && me.role !== 'admin' && ['confirmed', 'in-progress'].includes(v.status))
      return (
        <Suspense fallback={<p>Loading room…</p>}>
          <Call v={v} />
        </Suspense>
      );
    return <VisitPage v={v} />;
  }
  if (!links[me.role].some(([key]) => key === section))
    return <Navigate replace to={'/' + me.role + '/home'} />;
  switch (section) {
    case 'home':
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
      return <Reports />;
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
  const [menu, setMenu] = useState(false);
  // Tab memory only. Switching between the room and the visit must not erase work.
  const [edits] = useState(() => new Map<string, Draft>());
  const [messageDrafts] = useState(() => new Map<string, string>());
  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => {
      if (edits.size) {
        event.preventDefault();
        event.returnValue = true;
      }
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [edits]);
  const navigate = useNavigate();
  const go = (path: string) => navigate('/' + me.role + '/' + path);
  const inConversation = ['call', 'messages', 'visit'].includes(section);
  const visits = useData<Visit[]>('/appointments', inConversation ? 2500 : 6500);
  const alerts = useData<Alert[]>(
    '/notifications',
    inConversation
      ? 3500
      : (me.role === 'patient' && section === 'home') || section === 'notifications'
        ? 6500
        : 15000,
  );
  const unread = alerts.data?.filter((a) => !a.read).length;
  const t = useLanguage();
  const navigation = links[me.role];
  const assistantLink = (className: string) =>
    !['assistant', 'call'].includes(section) && (
      <Link
        className={className}
        to={'/' + me.role + '/assistant'}
        aria-label={navigation.find(([k]) => k === 'assistant')?.[1]}
        title="Ask the assistant"
      >
        <Bot />
      </Link>
    );
  const extra = navigation.slice(4);
  const main = navigation.slice(0, 4);
  const home = '/' + me.role + '/home';
  const link = ([key, label, Icon]: [string, string, LucideIcon]) => (
    <Link
      key={key}
      to={'/' + me.role + '/' + key}
      onClick={() => setMenu(false)}
      aria-current={
        key === section || (key === 'appointments' && ['visit', 'call', 'move', 'follow'].includes(section))
          ? 'page'
          : undefined
      }
    >
      <Icon />
      {t(label, translations[key])}
    </Link>
  );
  useEffect(() => {
    if (!menu) return;
    const close = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMenu(false);
    };
    document.addEventListener('keydown', close);
    return () => document.removeEventListener('keydown', close);
  }, [menu]);
  useEffect(() => {
    setMenu(false);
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
        visits: visits.data || [],
        config,
        alerts: alerts.data || [],
        go,
        open: (v) => go('visit/' + v.id),
      }}
    >
      <div className={'workspace ' + me.role + (menu ? ' menu-open' : '')}>
        {menu && (
          <button className="scrim" onClick={() => setMenu(false)} aria-label="Dismiss navigation" />
        )}
        <header className="top">
          <div className="shell">
            <Logo to={home} />
            <nav aria-label="Main" className="major">
              {main.map(link)}
              <button
                className="more"
                aria-expanded={menu}
                aria-controls="other-pages"
                onClick={() => setMenu(!menu)}
                data-current={extra.some(([key]) => key === section)}
              >
                {t('More', 'और')}
                <ChevronDown />
              </button>
            </nav>
            <div className="tools">
              <DisplayControls />
              {assistantLink('icon mobile quick-assistant')}
              <button
                className="icon"
                onClick={() => go('notifications')}
                aria-label="Notifications"
                title="Notifications"
              >
                <Bell />
                {!!unread && <i className="dot" />}
              </button>
              <button
                className="account"
                onClick={() => setMenu(!menu)}
                aria-label="Account and navigation"
                aria-expanded={menu}
              >
                <Avatar name={me.name} size={34} />
                <span>
                  <b>{title(me.role)}</b>
                  <small>{config.sandbox ? 'Sandbox' : me.name}</small>
                </span>
              </button>
              <button
                className="icon sign-out"
                title="Sign out"
                aria-label="Sign out"
                onClick={() => {
                  if (!edits.size || window.confirm('Sign out and discard unsaved note changes?'))
                    api('/auth/logout', {})
                      .catch(() => {})
                      .finally(leave);
                }}
              >
                <LogOut />
              </button>
              <button
                className="icon mobile"
                aria-label={menu ? 'Close menu' : 'Open menu'}
                aria-expanded={menu}
                aria-controls="other-pages"
                onClick={() => setMenu(!menu)}
              >
                {menu ? <X /> : <Menu />}
              </button>
            </div>
            <div id="other-pages" hidden={!menu} className="other-pages">
              <div className="person">
                <Avatar name={me.name} />
                <div>
                  <b>{me.name}</b>
                  <small>
                    {title(me.role)} · {config.sandbox ? 'Fictional records only' : 'Clinic'}
                  </small>
                </div>
              </div>
              <LanguageControl />
              <nav aria-label="Mobile navigation" className="mobile-links">
                {main.map(link)}
              </nav>
              <nav aria-label="Additional pages">{extra.map(link)}</nav>
            </div>
          </div>
        </header>
        <main className="shell">
          {visits.error && <Problem error="Visit list unavailable. Reconnecting…" />}
          {visits.data ? (
            <Content key={pathname} section={section} id={id} />
          ) : (
            !visits.error && <p>Loading visits…</p>
          )}
        </main>
        {assistantLink('bot')}
      </div>
    </Clinic.Provider>
  );
}
function App() {
  const [signed, setSigned] = useState(!!token());
  const config = useData<Config>('/config', 0);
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
