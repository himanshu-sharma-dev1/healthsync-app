import { Link } from 'react-router-dom';
import clinician3 from '../assets/images/hero_illustration_1768411058198.png';
import clinician from '../assets/images/doctor_avatar_female_1768411074828.png';
import clinician2 from '../assets/images/doctor_avatar_male_1768411093398.png';
import patient from '../assets/images/patient_avatar_1768411180394.png';
import { useEffect, useRef, type ReactNode } from 'react';
import {
  ArrowRight,
  ArrowUpRight,
  CalendarDays,
  ChevronRight,
  CircleAlert,
  Inbox,
  X,
  type LucideIcon,
} from 'lucide-react';
import { noCharge, stamp, title, useClinic, when } from './api';
import type { Visit } from './types';

export function Logo({ to = '/' }: { to?: string }) {
  return (
    <Link className="logo" to={to}>
      <img src="/clinic.svg" width="37" height="37" alt="" />
      <span>HealthSync</span>
    </Link>
  );
}
const portraits: Record<string, [string, number]> = {
  'Aditi Rao': [clinician, 1.44],
  'Ishaan Mehta': [clinician2, 1.28],
  'Leela Nair': [clinician3, 3.35],
  'Maya Shah': [patient, 1.02],
};
export function Avatar({ name, size = 40 }: { name: string; size?: number }) {
  const pic = Object.hasOwn(portraits, name) ? portraits[name] : null;
  if (pic)
    return (
      <span aria-hidden className="avatar portrait" style={{ width: size, height: size }}>
        <img src={pic[0]} alt="" style={{ transform: 'scale(' + pic[1] + ')' }} />
      </span>
    );
  const initials = name
    .split(' ')
    .slice(0, 2)
    .map((s) => s.charAt(0))
    .join('');
  return (
    <span
      aria-hidden
      className={'avatar tone' + (name.charCodeAt(0) % 5)}
      style={{ width: size, height: size, fontSize: size * 0.345 }}
    >
      {initials}
    </span>
  );
}
export function Status({ value }: { value: string }) {
  return <span className={'status s-' + value.replaceAll(' ', '-')}>{title(value)}</span>;
}
export function VisitStatus({ v }: { v: Visit }) {
  return <Status value={v.status === 'confirmed' && v.checkedInAt ? 'checked in' : v.status} />;
}
export function PaymentStatus({ v }: { v: Visit }) {
  if (noCharge(v)) return <Status value="no charge" />;
  if (v.paymentMethod === 'desk' && v.paymentStatus === 'pending') return <Status value="due at desk" />;
  return <Status value={v.paymentStatus} />;
}
export function Problem({ error }: { error?: string }) {
  return error ? (
    <div role="alert" className="problem">
      <CircleAlert size={17} />
      {error}
    </div>
  ) : null;
}
export function Empty({
  title,
  children,
  icon: Icon = Inbox,
}: {
  title: string;
  children?: ReactNode;
  icon?: LucideIcon;
}) {
  return (
    <div className="empty">
      <span className="tile">
        <Icon size={22} />
      </span>
      <strong>{title}</strong>
      {children}
    </div>
  );
}
export function Heading({
  title,
  sub,
  children,
}: {
  title: ReactNode;
  sub?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div className="page-heading">
      <div>
        <h1>{title}</h1>
        {sub && <p>{sub}</p>}
      </div>
      {children}
    </div>
  );
}
export function Panel({
  title,
  action,
  children,
  className = '',
}: {
  title?: string;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={'panel ' + className}>
      {title && (
        <div className="panel-head">
          <h2>{title}</h2>
          {action}
        </div>
      )}
      {children}
    </section>
  );
}
export function More({ to, children = 'View all' }: { to: string; children?: ReactNode }) {
  const { go } = useClinic();
  return (
    <button className="link" onClick={() => go(to)}>
      {children}
      <ArrowUpRight size={15} />
    </button>
  );
}
export function Dialog({
  title,
  close,
  children,
}: {
  title: string;
  close: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const modal = ref.current!;
    modal.showModal();
    return () => modal.close();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
    >
      <div className="panel-head">
        <h2>{title}</h2>
        <button aria-label="Close" className="icon" onClick={close}>
          <X />
        </button>
      </div>
      {children}
    </dialog>
  );
}
function VisitLine({ v }: { v: Visit }) {
  const { me, open } = useClinic();
  const patient = me.role === 'patient';
  const who = patient ? v.doctor : v.patient;
  return (
    <button className="item visit-line" onClick={() => open(v)}>
      <Avatar name={who.name} />
      <div className="grow">
        <b>
          {patient ? 'Dr. ' : ''}
          {who.name}
        </b>
        <small>{me.role === 'admin' ? 'Dr. ' + v.doctor.name : v.specialty}</small>
      </div>
      <div className="date-cell">
        <b>{when(v.date, { day: 'numeric', month: 'short' })}</b>
        <small>{v.time} IST</small>
      </div>
      <VisitStatus v={v} />
      <ChevronRight size={17} />
    </button>
  );
}
export function VisitList({ rows, empty = 'No visits here yet' }: { rows: Visit[]; empty?: string }) {
  return rows.length ? (
    <div className="list">
      {rows.map((v) => (
        <VisitLine key={v.id} v={v} />
      ))}
    </div>
  ) : (
    <Empty title={empty} icon={CalendarDays} />
  );
}
export function Timeline({ v }: { v: Visit }) {
  return (
    <div className="timeline">
      {[...v.events].reverse().map((e, i) => (
        <div key={i}>
          <b>{e.action}</b>
          <small>
            {e.by.name} · {stamp(e.at)}
          </small>
          {e.detail && <small>{e.detail}</small>}
        </div>
      ))}
    </div>
  );
}
export function Shortcut({
  icon: Icon,
  label,
  detail,
  to,
}: {
  icon: LucideIcon;
  label: string;
  detail: string;
  to: string;
}) {
  const { go } = useClinic();
  return (
    <button className="item shortcut" onClick={() => go(to)}>
      <span className="tile">
        <Icon />
      </span>
      <div className="grow">
        <b>{label}</b>
        <small>{detail}</small>
      </div>
      <ArrowRight size={18} />
    </button>
  );
}
