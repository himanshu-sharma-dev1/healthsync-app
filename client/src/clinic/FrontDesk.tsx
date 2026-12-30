import { useEffect } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  BadgeCheck,
  CalendarCheck,
  CalendarDays,
  CirclePlay,
  Clock3,
  FileHeart,
  LockKeyhole,
  ShieldCheck,
  Stethoscope,
  Video,
} from 'lucide-react';
import { useData } from './api';
import { Avatar, Logo, Problem } from './ui';
import { DisplayControls, useLanguage } from './Preferences';
import { Directory } from './features/Directory';
import { Welcome } from './Welcome';
import type { Config, Listing, User } from './types';
import consult from '../assets/images/hero_illustration_1768411058198.png';
import agenda from '../assets/images/appointment_calendar_1768411210779.png';
import video from '../assets/images/video_call_feature_1768411109016.png';
import chat from '../assets/images/chat_feature_1768411194744.png';

export function FrontDesk({ config, onLogin }: { config: Config; onLogin: (user: User) => void }) {
  const { pathname, search } = useLocation();
  const navigate = useNavigate();
  const t = useLanguage();
  const hasDirectory = !!(config.sandbox || config.hasDemo);
  const { data: doctors, error } = useData<Listing[]>('/directory', 0, hasDirectory);
  const directory = pathname === '/doctors' && hasDirectory;
  const home = pathname === '/';
  const target = new URLSearchParams(search).get('doctor');
  const portal = new URLSearchParams(search).get('portal');
  const selected = doctors?.find((d) => d.id === target);
  const find = hasDirectory ? '/doctors' : '/login';
  useEffect(() => {
    window.scrollTo(0, 0);
    document.title = home
      ? 'HealthSync · Video consultations'
      : directory
        ? 'Find doctors · HealthSync'
        : 'Login · HealthSync';
  }, [pathname, home, directory]);
  return (
    <div className="front-desk">
      <header className="top">
        <div className="shell">
          <Logo />
          <nav aria-label="Main">
            <Link to={find} aria-current={directory ? 'page' : undefined}>
              <Stethoscope />
              {t('Find doctors', 'डॉक्टर खोजें')}
            </Link>
            {home ? (
              <a href="#features">{t('How it works', 'कैसे काम करता है')}</a>
            ) : (
              <Link to="/">{t('Home', 'होम')}</Link>
            )}
          </nav>
          <div className="tools">
            <DisplayControls />
            <Link to="/login" className="secondary login-action">
              <LockKeyhole />
              {t('Login', 'लॉग इन')}
            </Link>
          </div>
        </div>
      </header>
      {home ? (
        <Landing find={find} doctor={doctors?.[0]} sandbox={config.sandbox} />
      ) : directory ? (
        <main className="shell directory">
          <Directory doctors={doctors} onSelect={(id) => navigate('/login?doctor=' + id)} />
          <Problem error={error?.message} />
        </main>
      ) : (
        <Welcome
          key={pathname + search}
          register={pathname === '/register'}
          initialRole={
            !target &&
            (portal === 'admin' || portal === 'doctor' || portal === 'lab' || portal === 'pharmacy')
              ? portal
              : 'patient'
          }
          config={config}
          explore={!!portal}
          selected={selected}
          onLogin={onLogin}
        />
      )}
      <footer className="shell">
        <span>HealthSync · {t('Digital clinic', 'डिजिटल क्लिनिक')}</span>
        <span>
          {t('Fictional records only', 'केवल काल्पनिक रिकॉर्ड')} ·{' '}
          {t('All times in IST', 'सभी समय IST में')}
        </span>
      </footer>
    </div>
  );
}

function Landing({ doctor, find, sandbox }: { doctor?: Listing; find: string; sandbox: boolean }) {
  const t = useLanguage();
  const features = [
    [
      agenda,
      t('Book a visit', 'अपॉइंटमेंट बुक करें'),
      t(
        'Compare specialties, fees and open times. Reserve your slot and keep your receipt.',
        'विशेषता, शुल्क और उपलब्ध समय देखें। समय चुनें और रसीद सहेजें।',
      ),
      find,
    ],
    [
      video,
      t('Meet over video', 'वीडियो पर मिलें'),
      t(
        'Test your camera and microphone, join the call and message your doctor.',
        'कैमरा और माइक जाँचें, कॉल में शामिल हों और डॉक्टर को संदेश भेजें।',
      ),
      '/login',
    ],
    [
      chat,
      t('Stay on track', 'देखभाल जारी रखें'),
      t(
        'Read signed notes, track medicines and schedule the next check-in.',
        'हस्ताक्षरित नोट्स देखें, दवाओं का ध्यान रखें और अगली मुलाकात तय करें।',
      ),
      '/login',
    ],
  ];
  return (
    <main className="landing">
      <section className="shell hero">
        <div className="hero-copy">
          <span className="badge">
            <span className="dot" />
            {sandbox
              ? t('Virtual clinic · Sandbox', 'वर्चुअल क्लिनिक · डेमो')
              : t('Virtual clinic', 'वर्चुअल क्लिनिक')}
          </span>
          <h1>
            {t('Healthcare at', 'स्वास्थ्य सेवाएँ')} <br />
            {t('Your', 'आपकी')} <span className="gradient-text">{t('Fingertips', 'उंगलियों पर')}</span>
          </h1>
          <p>
            {t(
              'Find a doctor, meet over video and manage your prescriptions and follow-ups in one place.',
              'डॉक्टर खोजें, वीडियो पर मिलें और अपने नुस्खे व अगली मुलाकात एक ही जगह संभालें।',
            )}
          </p>
          <div className="wrap hero-actions">
            <Link className="primary" to={find}>
              <Stethoscope />
              {t('Find doctors', 'डॉक्टर खोजें')}
            </Link>
            <Link className="secondary" to="/login">
              {t('Get started', 'शुरू करें')}
              <ArrowRight />
            </Link>
            <a className="link watch-tour" href="/watch/">
              <CirclePlay />
              {t('Watch demo', 'डेमो देखें')}
            </a>
          </div>
          <div className="wrap benefits">
            <span>
              <CalendarCheck />
              {t('Online booking', 'ऑनलाइन बुकिंग')}
            </span>
            <span>
              <Video />
              {t('Video visits', 'वीडियो कॉल')}
            </span>
            <span>
              <FileHeart />
              {t('Digital records', 'डिजिटल रिकॉर्ड')}
            </span>
          </div>
        </div>
        <div className="hero-visual">
          <div className="hero-orbit" aria-hidden="true"></div>
          <div className="preview">
            <div className="preview-image">
              <img
                src={consult}
                alt={t(
                  'Illustration of a doctor and patient on a video call',
                  'वीडियो पर डॉक्टर और मरीज का चित्र',
                )}
              />
              <span className="preview-label">
                <Video />
                {t('Video consultation', 'वीडियो परामर्श')}
              </span>
            </div>
            <div className="preview-meta">
              {doctor ? (
                <>
                  <Avatar name={doctor.name} size={50} />
                  <div className="grow">
                    <b>
                      Dr. {doctor.name} <BadgeCheck />
                    </b>
                    <small>{doctor.specialty}</small>
                  </div>
                </>
              ) : (
                <div className="grow">
                  <b>{t('Meet your doctor', 'अपने डॉक्टर से मिलें')}</b>
                  <small>HealthSync</small>
                </div>
              )}
              <Link className="primary" to={doctor ? '/login?doctor=' + doctor.id : find}>
                {t('Book visit', 'बुक करें')}
                <ArrowRight />
              </Link>
            </div>
          </div>
          <span className="floating duration">
            <span className="tile">
              <Clock3 />
            </span>
            <span>
              <b>{t('30 minutes', '30 मिनट')}</b>
              <small>{t('Per visit', 'प्रति मुलाकात')}</small>
            </span>
          </span>
          <span className="floating calendar">
            <span className="tile">
              <CalendarDays />
            </span>
            <span>
              <b>{t('Choose a time', 'समय चुनें')}</b>
              <small>{t('Check availability', 'समय देखें')}</small>
            </span>
          </span>
        </div>
      </section>
      <section id="features" className="how">
        <div className="shell">
          <div className="section-label">{t('How it works', 'कैसे काम करता है')}</div>
          <h2>{t('From booking to follow-up', 'बुकिंग से अगली मुलाकात तक')}</h2>
          <div className="feature-row">
            {features.map(([src, title, text, to], i) => (
              <Link className={'feature feature-' + i} key={src} to={to}>
                <div className="feature-art">
                  <img loading="lazy" alt="" src={src} />
                </div>
                <div>
                  <h3>
                    {title}
                    <ArrowRight />
                  </h3>
                  <p>{text}</p>
                </div>
              </Link>
            ))}
          </div>
          {sandbox && (
            <p className="disclosure">
              <ShieldCheck />
              {t(
                'This is a private demo. Use fictional information only. No real payments or medical care.',
                'यह एक निजी डेमो है। केवल काल्पनिक जानकारी का उपयोग करें। कोई वास्तविक भुगतान या चिकित्सा सेवा नहीं।',
              )}
            </p>
          )}
        </div>
      </section>
    </main>
  );
}
