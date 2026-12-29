import {
  ArrowRight,
  ArrowUpRight,
  CalendarClock,
  Check,
  FlaskConical,
  HeartPulse,
  PackageCheck,
  Sparkles,
  Video,
} from 'lucide-react';
import { roomOpen, stamp, today, upcoming, useClinic, useData } from '../api';
import { useLanguage } from '../Preferences';
import type { Worklist } from './Care';
import consult from '../../assets/images/video_call_feature_1768411109016.png';

export function NextVisit() {
  const { visits, go, open, config } = useClinic();
  const t = useLanguage();
  const queue = upcoming(visits);
  const next =
    queue.find((v) => v.status === 'in-progress' || v.checkedInAt) ||
    queue.find((v) => v.status === 'reserved') ||
    queue.find((v) => v.date >= today()) ||
    queue[0];
  const latest =
    !next &&
    visits
      .filter((v) => v.records?.length)
      .sort((a, b) => b.records!.at(-1)!.signedAt.localeCompare(a.records!.at(-1)!.signedAt))[0];
  const current = next || latest || undefined;
  const due = current?.status === 'reserved';
  const dueAtDesk = current?.paymentMethod === 'desk' && current.paymentStatus === 'pending';
  const inRoom =
    current && roomOpen(current, config) && (current.status === 'in-progress' || current.checkedInAt);
  const stage = !current ? 0 : latest ? 4 : due ? 2 : 3;
  const title = !current
    ? t('How can we help today?', 'आज हम आपकी कैसे मदद करें?')
    : latest
      ? t('Your latest care plan', 'आपकी पिछली मुलाकात')
      : due
        ? t('Finish your booking', 'बुकिंग पूरी करें')
        : inRoom
          ? t('Your consultation', 'आपका परामर्श')
          : t('Your next visit', 'अगली मुलाकात');
  return (
    <section className="next-visit">
      <div className="next-main">
        <div className="next-kicker">
          {current ? <CalendarClock /> : <HeartPulse />}
          {title}
        </div>
        <h2>
          {current
            ? 'Dr. ' + current.doctor.name
            : t('Tell your doctor how you feel', 'डॉक्टर को अपनी तकलीफ़ बताएँ')}
        </h2>
        <p>
          {current
            ? current.specialty + ' · ' + stamp(current.start) + ' IST'
            : t(
                'Start with your symptoms, choose a doctor and meet over video.',
                'लक्षण बताएँ, डॉक्टर चुनें और वीडियो पर मिलें।',
              )}
        </p>
        <div className="wrap">
          {current && (
            <button className="primary" onClick={() => open(current)}>
              {latest
                ? 'Review care plan'
                : due
                  ? current.paymentStatus === 'review'
                    ? 'Review payment'
                    : 'Complete booking'
                  : inRoom
                    ? 'Open consultation'
                    : 'Prepare for visit'}{' '}
              <ArrowRight />
            </button>
          )}
          {inRoom ? (
            <button className="secondary" onClick={() => go('call/' + current.id)}>
              <Video />
              Join video
            </button>
          ) : (
            <button className={current ? 'secondary' : 'primary'} onClick={() => go('start')}>
              <HeartPulse />
              {t('Start a visit', 'परामर्श शुरू करें')}
            </button>
          )}
        </div>
      </div>
      <div className="next-picture">
        <img src={consult} alt="" />
      </div>
      <div className="care-map" aria-label="Care journey">
        {[
          'Symptoms',
          'Doctor & time',
          dueAtDesk ? 'Due at desk' : 'Checkout',
          'Video & chat',
          'Care plan',
        ].map((label, i) => {
          const done = i < stage && !(i === 2 && dueAtDesk);
          return (
            <div
              key={label}
              className={done ? 'past' : i === stage ? 'now' : ''}
              aria-current={i === stage ? 'step' : undefined}
            >
              <span>{done ? <Check /> : i + 1}</span>
              {label}
            </div>
          );
        })}
      </div>
    </section>
  );
}

export function ClinicalLinks() {
  const { me, go } = useClinic();
  const { data } = useData<Worklist>('/care', 15000);
  const orders = data?.orders.filter((o) => ['verified', 'rejected'].includes(o.status));
  const pickups = data?.medicines.filter((o) => o.status !== 'fulfilled');
  const admin = me.role === 'admin';
  return (
    <div className="clinical-links">
      <button onClick={() => go('care?view=labs' + (orders?.length ? '&item=' + orders[0].id : ''))}>
        <FlaskConical />
        <span>
          <b>
            {orders?.length ?? '…'} {admin ? 'lab exceptions' : 'results to review'}
          </b>
          <small>Verified or returned</small>
        </span>
        <ArrowUpRight />
      </button>
      <button
        onClick={() =>
          go(
            'care?view=pharmacy' +
              (pickups?.length ? '&item=' + pickups[0].visitId + '-' + pickups[0].index : ''),
          )
        }
      >
        <PackageCheck />
        <span>
          <b>{pickups?.length ?? '…'} open pickups</b>
          <small>Prescription handoffs</small>
        </span>
        <ArrowUpRight />
      </button>
      <button onClick={() => go('assistant')}>
        <Sparkles />
        <span>
          <b>Shift briefing</b>
          <small>Check open work</small>
        </span>
        <ArrowRight />
      </button>
    </div>
  );
}
