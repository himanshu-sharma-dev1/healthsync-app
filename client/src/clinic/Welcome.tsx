import { useState, type FormEvent } from 'react';
import {
  ArrowRight,
  Check,
  HeartPulse,
  ShieldCheck,
  Stethoscope,
  LockKeyhole,
  FlaskConical,
  Pill,
} from 'lucide-react';
import { api, saveSession, useAction } from './api';
import { Link, useNavigate } from 'react-router-dom';
import { Avatar, Problem } from './ui';
import { useLanguage } from './Preferences';
import illustration from '../assets/images/hero_illustration_1768411058198.png';
import type { Config, Listing, Role, User } from './types';

function roleChoices(t: (en: string, hi: string) => string) {
  return [
    [
      'patient',
      t('Patient', 'मरीज़'),
      HeartPulse,
      t('Book visits and manage your care', 'अपॉइंटमेंट और देखभाल'),
    ],
    [
      'doctor',
      t('Doctor', 'डॉक्टर'),
      Stethoscope,
      t('Consult patients and sign records', 'परामर्श और हस्ताक्षर'),
    ],
    [
      'admin',
      t('Admin', 'प्रशासक'),
      ShieldCheck,
      t('Manage the clinic and payments', 'क्लिनिक और भुगतान का प्रबंधन'),
    ],
    [
      'lab',
      t('Laboratory', 'प्रयोगशाला'),
      FlaskConical,
      t('Collect samples and verify reports', 'नमूने और रिपोर्ट'),
    ],
    ['pharmacy', t('Pharmacy', 'फार्मेसी'), Pill, t('Track prescription pickup', 'दवाएँ दें')],
  ] as const;
}
export function Welcome({
  config,
  register,
  initialRole,
  explore,
  selected,
  onLogin,
}: {
  config: Config;
  register: boolean;
  initialRole: Role;
  explore?: boolean;
  selected?: Listing;
  onLogin: (u: User) => void;
}) {
  const t = useLanguage();
  const roles = roleChoices(t);
  const navigate = useNavigate();
  const [recover, setRecover] = useState(false);
  const [role, setRole] = useState<Role>(initialRole);
  const [tab, setTab] = useState(
    register ? 'Register' : config.sandbox || (config.hasDemo && explore) ? 'Sandbox' : 'Sign in',
  );
  const { run, busy, error, clear } = useAction();
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fields = Object.fromEntries(new FormData(e.currentTarget));
    const path = tab === 'Sandbox' ? 'demo' : tab === 'Sign in' ? 'login' : 'register';
    const access = String(fields.access || '').trim();
    delete fields.access;
    run(async () => {
      const demo = path === 'demo' && Boolean(config.hasDemo);
      const root = demo ? '/demo' : '';
      const list =
        demo && selected ? await api<Listing[]>('/directory', undefined, 'GET', undefined, root) : [];
      const { token, user } = await api<{ user: User; token: string }>(
        '/auth/' + path,
        path === 'demo' ? { role, index: Number(fields.index || 0) } : fields,
        'POST',
        access,
        root,
      );
      saveSession(token, demo);
      if (demo && selected) {
        const match = list.find((d) => d.name === selected.name && d.specialty === selected.specialty);
        navigate(match ? '/login?doctor=' + match.id : '/login', { replace: true });
      }
      onLogin(user);
    });
  }
  const labels: Record<string, string> = {
    Sandbox: t('Explore clinic', 'डेमो'),
    'Sign in': t('Sign in', 'लॉग इन'),
    Register: t('Register', 'पंजीकरण'),
  };
  return (
    <main className="shell welcome">
      <section className="cover">
        <img alt="" src={illustration} />
        <h1>{t('Healthcare at Your Fingertips', 'स्वास्थ्य सेवाएँ आपकी उंगलियों पर')}</h1>
        <p>
          {t(
            'Video visits, prescriptions and reminders, all in one place.',
            'वीडियो परामर्श, नुस्खे और रिमाइंडर एक ही जगह।',
          )}
        </p>
      </section>
      <section className="panel welcome-card">
        <img src="/clinic.svg" width="46" height="46" className="auth-mark" alt="" />
        {recover ? (
          <Reset done={() => setRecover(false)} />
        ) : (
          <>
            <h2>
              {tab === 'Sandbox'
                ? t('Choose a workspace', 'अपनी भूमिका चुनें')
                : tab === 'Register'
                  ? t('Create a patient account', 'मरीज़ खाता बनाएँ')
                  : t('Welcome back', 'फिर से स्वागत है')}
            </h2>
            <p>
              {tab === 'Sandbox'
                ? t(
                    'Explore fictional cases. Open each role in a separate tab.',
                    'निजी डेमो · केवल काल्पनिक जानकारी का उपयोग करें।',
                  )
                : t(
                    'Use your clinic account or explore a fictional case.',
                    'अपने क्लिनिक खाते से लॉग इन करें।',
                  )}
            </p>
            <div className="tabs">
              {[
                ...(config.sandbox ? ['Sandbox'] : []),
                'Sign in',
                ...(config.hasDemo ? ['Sandbox'] : []),
                'Register',
              ].map((key) => (
                <button
                  key={key}
                  aria-pressed={key === tab}
                  onClick={() => {
                    clear();
                    setTab(key);
                    setRecover(false);
                  }}
                >
                  {labels[key]}
                </button>
              ))}
            </div>
            {selected && (
              <Link to="/doctors" className="selection">
                <Avatar name={selected.name} />
                <span className="grow">
                  <b>Dr. {selected.name}</b>
                  <small>
                    {selected.specialty} · {t('Sign in as a patient to book', 'बुकिंग के लिए मरीज़ चुनें')}
                  </small>
                </span>
              </Link>
            )}
            <form className="stack" onSubmit={submit} key={tab}>
              {tab === 'Sandbox' ? (
                <>
                  <div className="role-list">
                    {roles.map(([key, label, Icon, help]) => (
                      <button
                        key={key}
                        className={'role-card ' + key}
                        type="button"
                        aria-label={label + ' portal'}
                        aria-pressed={role === key}
                        onClick={() => {
                          clear();
                          setRole(key);
                        }}
                      >
                        <span className="tile">
                          <Icon />
                        </span>
                        <span className="grow">
                          <b>{key === 'lab' ? t('Lab', 'जाँच') : label}</b>
                          <small>{help}</small>
                        </span>
                        <span className="radio">{role === key && <Check size={14} />}</span>
                      </button>
                    ))}
                  </div>
                  {(role === 'doctor' || role === 'patient') && (
                    <label>
                      {role === 'doctor'
                        ? t('Demo clinician', 'डेमो डॉक्टर')
                        : t('Demo patient', 'डेमो मरीज़')}
                      <select name="index" key={role}>
                        {config.profiles
                          ?.filter((p) => p.role === role)
                          .map((p, i) => (
                            <option value={i} key={p.name}>
                              {role === 'doctor' ? 'Dr. ' : ''}
                              {p.name}
                              {p.specialty ? ' · ' + p.specialty : ''}
                            </option>
                          ))}
                      </select>
                    </label>
                  )}
                </>
              ) : (
                <>
                  {tab === 'Register' && (
                    <div className="form-row">
                      <label>
                        {t('First name', 'नाम')}
                        <input name="firstName" required maxLength={80} />
                      </label>
                      <label>
                        {t('Last name', 'उपनाम')}
                        <input name="lastName" required maxLength={80} />
                      </label>
                    </div>
                  )}
                  <label>
                    {t('Email address', 'ईमेल')}
                    <input required type="email" autoComplete="email" name="email" />
                  </label>
                  <label>
                    {t('Password', 'पासवर्ड')}
                    <input
                      required
                      type="password"
                      minLength={8}
                      maxLength={72}
                      autoComplete={tab === 'Register' ? 'new-password' : 'current-password'}
                      name="password"
                    />
                  </label>
                </>
              )}
              {tab !== 'Sign in' && config.requiresAccess && (
                <label>
                  {t('Clinic access code', 'क्लिनिक एक्सेस कोड')}
                  <input
                    type="password"
                    name="access"
                    required
                    autoComplete="off"
                    placeholder={t('Enter your private access code', 'अपना निजी कोड डालें')}
                  />
                </label>
              )}
              <Problem error={error} />
              <button className="primary wide" disabled={busy}>
                {busy
                  ? 'Opening…'
                  : tab === 'Sandbox'
                    ? config.hasDemo
                      ? t('Open workspace', 'कार्यस्थान खोलें')
                      : t('Open sandbox', 'डेमो खोलें')
                    : tab === 'Register'
                      ? t('Create account', 'खाता बनाएँ')
                      : t('Sign in', 'लॉग इन')}
                <ArrowRight />
              </button>
            </form>
            {tab === 'Sign in' && (
              <button className="link spaced" onClick={() => setRecover(true)}>
                {t('Forgot password?', 'पासवर्ड भूल गए?')}
              </button>
            )}
            <small className="footnote">
              <LockKeyhole size={14} />
              {tab === 'Sandbox'
                ? t('Use fictional information only.', 'हर भूमिका अलग टैब में खोलें।')
                : 'Individual accounts keep separate records from the example clinic.'}
            </small>
          </>
        )}
      </section>
    </main>
  );
}

function Reset({ done }: { done: () => void }) {
  const [step, setStep] = useState(0);
  const { run, busy, error } = useAction();
  return (
    <>
      <h2>Reset password</h2>
      <p>
        Registered accounts only. Reset codes go to the clinic’s private test mailbox and expire in 15
        minutes. Contact the clinic operator for your code.
      </p>
      {step === 2 ? (
        <p role="status">Password updated. You can now sign in.</p>
      ) : (
        <form
          className="stack"
          key={step}
          onSubmit={(e) => {
            e.preventDefault();
            const fields = Object.fromEntries(new FormData(e.currentTarget));
            run(async () => {
              await api(step === 0 ? '/password-reset/request' : '/password-reset/reset', fields);
              setStep(step + 1);
            });
          }}
        >
          {step === 0 ? (
            <label>
              Account email
              <input name="email" required type="email" />
            </label>
          ) : (
            <>
              <label>
                One-time code
                <input name="token" autoComplete="one-time-code" required />
              </label>
              <label>
                New password
                <input
                  type="password"
                  name="newPassword"
                  minLength={8}
                  maxLength={72}
                  autoComplete="new-password"
                  required
                />
              </label>
            </>
          )}
          <Problem error={error} />
          <button disabled={busy} className="primary">
            {step === 0 ? 'Request a code' : 'Update password'}
          </button>
        </form>
      )}
      <button className="link spaced" onClick={done}>
        Back to sign in
      </button>
    </>
  );
}
