import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  ChartNoAxesColumn,
  Bell,
  Bot,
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
  Stethoscope,
  FlaskConical,
  HeartPulse,
  ChevronRight,
  KeyRound,
  type LucideIcon,
} from 'lucide-react';
import { api, title, useClinic } from './api';
import { Avatar, Logo } from './ui';
import { DisplayControls, LanguageControl, useLanguage } from './Preferences';
import type { Role } from './types';

type Node = [string, string, string, LucideIcon];
type Group = [string, string, Node[]];
const appointments: Node = ['appointments', 'Appointments', 'अपॉइंटमेंट', CalendarDays];
const follow: Node = ['follow-ups', 'Follow-ups', 'फ़ॉलो-अप', CalendarPlus];
const messages: Node = ['messages', 'Messages', 'संदेश', MessagesSquare];
const billing: Node = ['billing', 'Payments', 'भुगतान', ReceiptText];
const password: Node = ['account', 'My account', 'मेरी प्रोफ़ाइल', KeyRound];
const profile: Node = ['profile', 'My profile', 'प्रोफ़ाइल', UserRound];
const access: Record<Role, Group[]> = {
  patient: [
    ['Home', 'होम', [['home', 'Home', 'होम', House]]],
    [
      'Find care',
      'इलाज खोजें',
      [
        ['start', 'Start a visit', 'परामर्श शुरू करें', HeartPulse],
        ['book', 'Find doctors', 'डॉक्टर खोजें', Stethoscope],
      ],
    ],
    ['My visits', 'मुलाकातें', [appointments, messages]],
    [
      'My health',
      'स्वास्थ्य',
      [
        ['records', 'My records', 'रिकॉर्ड', FileText],
        ['medicines', 'Medicines', 'दवाएँ', Pill],
        ['care', 'Tests & pickup', 'जाँच और दवा', FlaskConical],
        follow,
      ],
    ],
    ['Payments', 'भुगतान', [billing]],
  ],
  doctor: [
    ['Today', 'आज', [['home', 'Today', 'आज', House]]],
    [
      'Patients',
      'मरीज़',
      [
        ['patients', 'Patients', 'मरीज़', Users],
        ['records', 'Clinical records', 'रिकॉर्ड', ClipboardList],
      ],
    ],
    ['Consultations', 'परामर्श', [appointments, messages]],
    [
      'Reviews',
      'समीक्षा',
      [
        ['care', 'Orders & results', 'जाँच और रिपोर्ट', FlaskConical],
        follow,
        ['reports', 'Practice reports', 'रिपोर्ट', ChartNoAxesColumn],
      ],
    ],
    [
      'Schedule',
      'समय',
      [
        ['schedule', 'Practice hours', 'उपलब्धता', Clock3],
        ['billing', 'Earnings', 'भुगतान', ReceiptText],
      ],
    ],
  ],
  admin: [
    ['Overview', 'डैशबोर्ड', [['home', 'Overview', 'डैशबोर्ड', House]]],
    [
      'Front desk',
      'स्वागत',
      [['reception', 'Reception', 'स्वागत कक्ष', CalendarPlus], appointments, follow],
    ],
    ['People', 'लोग', [['users', 'People', 'लोग', Users]]],
    ['Billing', 'बिलिंग', [billing]],
    [
      'Operations',
      'संचालन',
      [
        ['care', 'Care handoffs', 'जाँच और दवा', FlaskConical],
        ['deliveries', 'Notification center', 'सूचनाएँ', Bell],
        ['reports', 'Clinic reports', 'रिपोर्ट', ChartNoAxesColumn],
        ['audit', 'Operations log', 'ऑडिट लॉग', Activity],
      ],
    ],
  ],
  lab: [['Laboratory', 'प्रयोगशाला', [['home', 'Lab worklist', 'जाँच सूची', FlaskConical], password]]],
  pharmacy: [['Pharmacy', 'फार्मेसी', [['home', 'Prescription queue', 'पर्चे', Pill], password]]],
};
const assistantNames: Record<Role, string> = {
  patient: 'Care assistant',
  doctor: 'Clinical assistant',
  admin: 'Clinic assistant',
  lab: 'Lab assistant',
  pharmacy: 'Pharmacy assistant',
};
export const hasSection = (role: Role, section: string) =>
  section === 'assistant' ||
  (role === 'patient' && section === 'profile') ||
  access[role].some((g) => g[2].some((l) => l[0] === section));

export function Navigation({ section, leave }: { section: string; leave: () => void }) {
  const { me, config, edits, alerts, go } = useClinic();
  const t = useLanguage();
  const [menu, setMenu] = useState(false);
  const toggle = useRef<HTMLButtonElement>(null);
  const drawer = useRef<HTMLElement>(null);
  const home = '/' + me.role + '/';
  const current = ['visit', 'move', 'follow', 'call'].includes(section) ? 'appointments' : section;
  const groups = access[me.role];
  const area = groups.find((g) => g[2].some((node) => node[0] === current));
  const assistant = t(assistantNames[me.role], 'सहायक');
  const label = area?.[2].find((l) => l[0] === current) ?? (section === 'profile' ? profile : undefined);
  const staff = ['lab', 'pharmacy'].includes(me.role);
  const close = () => {
    setMenu(false);
    toggle.current?.focus();
  };
  useEffect(() => {
    if (!menu) return;
    drawer.current?.querySelector('a')?.focus();
    const escape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close();
    };
    document.addEventListener('keydown', escape);
    return () => document.removeEventListener('keydown', escape);
  }, [menu]);
  useEffect(() => {
    setMenu(false);
  }, [section]);
  const signOut = () => {
    if (!edits.size || window.confirm('Sign out and discard unsaved note changes?'))
      api('/auth/logout', {})
        .catch(() => {})
        .finally(leave);
  };
  const link = ([path, en, hi, Icon]: Node) => (
    <Link
      key={path}
      to={home + path}
      data-section={path}
      aria-current={current === path ? 'page' : undefined}
      onClick={() => setMenu(false)}
    >
      <Icon />
      <span>{t(en, hi)}</span>
    </Link>
  );
  return (
    <>
      <header className="top clinic-top">
        <div className="shell">
          <Logo to={home + 'home'} />
          <div className="crumb">
            <strong>
              {
                {
                  lab: 'Laboratory',
                  admin: 'Reception',
                  doctor: 'Doctor',
                  patient: 'Patient',
                  pharmacy: 'Pharmacy',
                }[me.role]
              }
            </strong>
            <ChevronRight />
            {me.role === 'patient' && section !== 'home' && (
              <>
                <Link to={home + 'home'}>{t('Dashboard', 'डैशबोर्ड')}</Link>
                <ChevronRight />
              </>
            )}
            {section === 'assistant' ? assistant : label ? t(label[1], label[2]) : title(section || 'Home')}
          </div>
          <div className="tools">
            <DisplayControls />
            {!['assistant', 'call'].includes(section) && (
              <Link className="icon mobile quick-assistant" to={home + 'assistant'} aria-label={assistant}>
                <Bot />
              </Link>
            )}
            {!staff && (
              <button
                className="icon"
                onClick={() => go('notifications')}
                aria-label="Notifications"
                title="Notifications"
              >
                <Bell />
                {alerts.some((a) => !a.read) && <i className="dot" />}
              </button>
            )}
            <Link
              className="signed-person"
              to={
                home +
                (me.role === 'patient'
                  ? 'profile'
                  : me.role === 'doctor'
                    ? 'schedule'
                    : me.role === 'admin'
                      ? 'users'
                      : 'account')
              }
              aria-label={me.role === 'patient' ? t(profile[1], profile[2]) : 'Account settings'}
            >
              <Avatar name={me.name} size={35} />
              <span>
                <b>
                  {me.role === 'doctor' ? 'Dr. ' : ''}
                  {me.name}
                </b>
                <small>
                  {title(me.role)} · {config.sandbox ? 'Example clinic' : 'Personal clinic'}
                </small>
              </span>
            </Link>
            <button className="icon sign-out" title="Sign out" aria-label="Sign out" onClick={signOut}>
              <LogOut />
            </button>
            <button
              className="icon mobile"
              ref={toggle}
              aria-label={menu ? 'Close menu' : 'Open menu'}
              aria-expanded={menu}
              aria-controls="workspaces"
              onClick={() => setMenu(!menu)}
            >
              {menu ? <X /> : <Menu />}
            </button>
          </div>
        </div>
      </header>
      {menu && <button className="menu-backdrop" onClick={close} aria-label="Dismiss navigation" />}
      <aside ref={drawer} className={'rail' + (menu ? ' reveal' : '')} id="workspaces">
        <div className="rail-account">
          <Avatar name={me.name} />
          <div className="grow">
            <b>{me.name}</b>
            {me.role === 'patient' ? (
              <Link className="mobile-profile" onClick={() => setMenu(false)} to={home + profile[0]}>
                {t(profile[1], profile[2])}
              </Link>
            ) : (
              <small>{title(me.role)}</small>
            )}
          </div>
          <LanguageControl />
        </div>
        <nav aria-label="Main">
          {groups.map((group) => {
            const [en, hi, pages] = group;
            const [first, ...rest] = pages;
            const Icon = first[3];
            if (staff)
              return (
                <div className="rail-group" key={en}>
                  <p>{t(en, hi)}</p>
                  {pages.map(link)}
                </div>
              );
            const children = en === first[1] ? rest : pages;
            return (
              <div key={en} className={'rail-group clinic-area' + (group === area ? ' active-area' : '')}>
                {en === first[1] ? (
                  link(first)
                ) : (
                  <Link to={home + first[0]} className="area-title" onClick={() => setMenu(false)}>
                    <Icon />
                    <span>{t(en, hi)}</span>
                  </Link>
                )}
                {!!children.length && <div className="area-pages">{children.map(link)}</div>}
              </div>
            );
          })}
          <Link
            className="agent-shortcut"
            to={home + 'assistant'}
            aria-current={section === 'assistant' ? 'page' : undefined}
            onClick={() => setMenu(false)}
          >
            <Sparkles />
            <span>{assistant}</span>
            <ChevronRight />
          </Link>
        </nav>
        <small className="rail-note">
          {config.sandbox ? 'Fictional records' : 'Personal project'} · IST
        </small>
      </aside>
      {!staff && !menu && section !== 'call' && (
        <>
          {area && area[2].length > 1 && section === current && (
            <nav aria-label={t(area[0], area[1])} className="area-strip">
              {area[2].map(link)}
            </nav>
          )}
          <nav className="mobile-dock" aria-label="Quick navigation">
            {groups.map((group) => {
              const [en, hi, items] = group;
              const [path, , , Icon] = items[0];
              return (
                <Link key={path} to={home + path} aria-current={group === area ? 'page' : undefined}>
                  <Icon />
                  <span>{t(en === 'Consultations' ? 'Visits' : en, hi)}</span>
                </Link>
              );
            })}
          </nav>
        </>
      )}
    </>
  );
}
